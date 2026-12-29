import {XMLParser,XMLValidator} from "fast-xml-parser";

export const cfsFeed = "https://data.eso.sa.gov.au/prod/cfs/criimson/fireDangerRating.xml";
export const cfsMaxAgeMs = 20 * 60000;
export const cfsPage = "https://cfs.sa.gov.au/warnings-restrictions/restrictions/total-fire-bans-ratings/";
export const cfsTitle = "SA Country Fire Service Fire Danger and Total Fire Ban Information";
const districtNames = [
  "Adelaide Metropolitan","Mount Lofty Ranges","Kangaroo Island","Mid North","Yorke Peninsula",
  "Murraylands","Riverland","Upper South East","Lower South East","Flinders","North East Pastoral",
  "Eastern Eyre Peninsula","North West Pastoral","Lower Eyre Peninsula","West Coast",
];
const ratings = new Set(["No Rating","No rating","Moderate","High","Extreme","Catastrophic"]);
const fail = () => { throw Error("Unverified CFS current-day fire ban schedule"); };
const xml = new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:true,processEntities:false});
const array = v => v == null ? [] : Array.isArray(v) ? v : [v];
const parts = new Intl.DateTimeFormat("en-CA",{
  timeZone:"Australia/Adelaide",year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",
});
const localTime = n => {
  const p=Object.fromEntries(parts.formatToParts(n).map(v=>[v.type,v.value]));
  return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":"+p.second;
};
function paired(period,edge){
  const l=period["@_"+edge+"-time-local"], u=period["@_"+edge+"-time-utc"];
  if(typeof l!=="string"||typeof u!=="string"||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+\d{2}:\d{2}$/.test(l)||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(u)) fail();
  const n=Date.parse(u);
  if(!Number.isFinite(n)||n!==Date.parse(l)||
    new Date(n).toISOString().slice(0,19)!==u.slice(0,19)||
    localTime(n)!==l.slice(0,19)) fail();
  return n;
}
function singleText(period,type){
  const a=array(period.text).filter(x=>x?.["@_type"]===type);
  if(a.length!==1||typeof a[0]["#text"]!=="string")fail();
  return a[0]["#text"];
}
export function cfsCurrentBanSchedule(body,now=Date.now()){
  if(typeof body!=="string"||body.length>1000000||/<!DOCTYPE|<!ENTITY/i.test(body)||XMLValidator.validate(body)!==true)fail();
  const p=xml.parse(body).product;
  if(!p||p["@_version"]!=="1.7"||p.ID!=="https://www.cfs.sa.gov.au"||p.Title!==cfsTitle||
     p.header?.feedAvailable!=="true"||p.header?.forecastActive!=="true")fail();
  const areas=array(p.forecast?.area);
  const headers=areas.filter(a=>a?.["@_type"]==="region"&&a["@_districtID"]==="0"&&a["@_description"]==="South Australia");
  const districts=areas.filter(a=>a?.["@_type"]==="fire-district");
  if(headers.length!==1||districts.length!==15||areas.length!==16)fail();
  // The publisher's generic updated field may use a different numeric offset.
  // Use its region issue clock and the validated explicit local/UTC pairs.
  const issued=array(headers[0]["forecast-period"]);
  if(issued.length!==1)fail();
  const issue=paired(issued[0],"start");
  if(paired(issued[0],"end")!==issue||issue>now+60000||now-issue>=26*3600000)fail();
  const seen=new Set(), bulletins=[], positiveDistricts=[];
  let dayStart,dayEnd,activeCount=0,bans=0;
  for(const d of districts){
    const id=Number(d["@_districtID"]), district=districtNames[id-1];
    if(!Number.isInteger(id)||!district||d["@_description"]!==district||seen.has(id))fail();
    seen.add(id);
    const periods=array(d["forecast-period"]);
    if(!periods.length||periods.length>5)fail();
    const active=[];
    for(const f of periods){
      const start=paired(f,"start"),end=paired(f,"end");
      // Calendar days can be 23/25h at the local DST boundary. Compare local
      // dates, not fixed 24h duration or the source's generic offset.
      const s=localTime(start),e=localTime(end);
      const nextDate=new Date(Date.parse(s.slice(0,10)+"T00:00:00Z")+86400000).toISOString().slice(0,10);
      if(!s.endsWith("T00:00:00")||e!==nextDate+"T00:00:00"||end<=start)fail();
      if(start<=now&&now<end)active.push({f,start,end});
    }
    if(active.length!==1)fail();
    const {f,start,end}=active[0];
    // Only day-one is the final schedule. If the publisher has not rolled
    // over at midnight, yesterday's preliminary index 2 cannot be promoted.
    if(f["@_index"]!=="1")fail();
    if(dayStart===undefined){dayStart=start;dayEnd=end;}
    if(start!==dayStart||end!==dayEnd)fail();
    const rating=singleText(f,"fire_danger"),ban=singleText(f,"fire_ban");
    if(!ratings.has(rating)||!["true","false"].includes(ban))fail();
    // Reproduce only the CFS-published final current-day district rating and
    // declared positive ban flag. Do not ingest future/preliminary flags,
    // model/FBI/BoM data, raw warning text, coordinates or incident addresses.
    if(ban==="true")bans++;
    if(["High","Extreme","Catastrophic"].includes(rating))activeCount++;
    if(ban==="true"||["High","Extreme","Catastrophic"].includes(rating)){
      positiveDistricts.push({name:district,rating,ban:ban==="true"});
      bulletins.push({
        label:district+" · "+rating+" fire danger"+(ban==="true"?" · Total Fire Ban":""),
        detail:"Current-day CFS schedule · "+localTime(start).slice(0,10)+" (South Australia local date) · until local midnight "+localTime(end).slice(0,10)+" ("+new Date(end).toISOString()+"). Follow CFS restrictions and check live CFS warnings. A rating describes potential danger if a fire starts; not an active bushfire warning.",
        url:cfsPage,
      });
    }
  }
  if(!Number.isFinite(dayEnd)||seen.size!==15)fail();
  // An already-expired record must not survive the current collection. Daily
  // issue deadline plus 2h grace prevents old published schedules lingering.
  const validUntil=new Date(Math.min(dayEnd,issue+26*3600000,now+cfsMaxAgeMs)).toISOString();
  if(Date.parse(validUntil)<=now)fail();
  return {items:[],indicator:"advisory",validUntil,bulletins,
    cfsSchedule:{localDate:localTime(dayStart).slice(0,10),localExpiryDate:localTime(dayEnd).slice(0,10),expiresAt:new Date(dayEnd).toISOString(),issuedAt:new Date(issue).toISOString(),districts:positiveDistricts},
    advisory:"CFS published current-day fire danger information for 15 South Australian fire-ban districts ("+localTime(dayStart).slice(0,10)+", South Australia local date). "+activeCount+" districts with High, Extreme or Catastrophic ratings; "+bans+" districts with declared Total Fire Bans. Check your district and live CFS warnings directly. This is a dated preparation schedule, not live emergency warnings or a safety clearance.",
  };
}
