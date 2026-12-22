import {test} from "node:test";
import assert from "node:assert/strict";
import {morningBriefing, hasUpcomingNoticeDate, countryRegions} from "../src/morning-briefing.ts";
const now=Date.parse("2026-12-22T23:30:00Z");
const at=new Date(now-60000).toISOString();
const source=(o={})=>({name:"Official test source",kind:"status",ok:true,checkedAt:at,url:"https://example.org/status",indicator:"major",readState:"read",...o});
const place=(id,sector="transport")=>({id,name:id,country:id.split(":")[0],sector,timezone:"Australia/Sydney"});
const row=(p,sourceOverrides={},overrides={})=>({id:p.id,level:2,summary:"Example test disruption",action:"Check publisher before travel.",use:"partly",source:"Official test source",checkedAt:at,sources:[source(sourceOverrides)],partial:false,...overrides});
const run=(ps,rs,opts={})=>morningBriefing({country:"AU",region:ps,saved:[],rows:new Map(rs.map(r=>[r.id,r])),now,collectedAt:at,online:true,selectedRegion:"QLD",...opts});
const get=(b,k)=>b.sections.find(s=>s.key===k).groups.flatMap(g=>g.items);
test("national actual impact and selected state are independent, no inferred nationwide outage",()=>{
 const national=place("AU:national-example"),qld=place("AU:energex","energy"),vic=place("AU:vic-emergency","emergency"),world=place("WW:global"),unknown=place("AU:provider"),uk=place("GB:test");
 const b=run([national,qld,vic,world,unknown,uk],[
 row(national,{impactGeography:{country:"AU",nationwide:true}}),
 row(qld),row(vic),row(world),row(unknown),row(uk)
 ]);
 assert.deepEqual(get(b,"national").map(i=>i.providerId),[national.id]);
 assert.deepEqual(get(b,"local").map(i=>i.providerId),[qld.id]);
 assert.equal(get(b,"local")[0].group,"act");
 assert.deepEqual(new Set(get(b,"other").map(i=>i.providerId)),new Set([vic.id,unknown.id]));
 assert.equal(get(b,"other").find(i=>i.providerId===unknown.id).geography.kind,"unknown");
 assert.equal(Object.keys(countryRegions.AU).length,8);
});
test("saved services from another state remain explicitly scoped; multi-state impact isn't national",()=>{
 const p=place("AU:ptv"),q=place("AU:two-state-provider"),r=place("AU:unknown");
 const b=run([p,q,r],[row(p),row(q,{impactGeography:{country:"AU",regions:["NSW","QLD","INVALID"]}}),row(r)],{saved:[p,r]});
 assert.equal(get(b,"national").length,0);
 assert.equal(get(b,"local").length,3);
 assert.deepEqual(get(b,"local").find(i=>i.providerId===q.id).geography.regions,["NSW","QLD"]);
 assert.deepEqual(get(b,"local").find(i=>i.providerId===p.id).geography.regions,["VIC"]);
 assert.equal(get(b,"local").find(i=>i.providerId===r.id).geography.kind,"unknown");
});
test("planned notice and reported developing news stay distinct from confirmed urgent change",()=>{
 const p=place("AU:ptv"),q=place("AU:nsw-rfs","emergency");
 const b=run([p,q],[row(p,{indicator:"maintenance"}),row(q,{kind:"news",indicator:undefined},{level:1,currentIndependentOutageReport:true,evidence:"https://example.org/report",news:[{source:"Official test source",url:"https://example.org/report"}],sources:[source({kind:"news",indicator:undefined}),source({name:"Other official",indicator:"none"})]})],{selectedRegion:"VIC"});
 assert.equal(get(b,"local")[0].group,"prepare");
 assert.equal(get(b,"other")[0].group,"watch");
 assert.match(get(b,"other")[0].detail,/not confirmed this report/);
 assert.equal(get(b,"other")[0].geography.kind,"unknown");
 assert.equal(get(b,"other")[0].relatedSource.name,"Other official");
});
test("actual local map-only notices remain available outside the actionable briefing",()=>{
 const p=place("AU:nsw-rfs","emergency");
 const advisory=row(p,{kind:"company",indicator:"advisory"},{level:-3,summary:"NSW RFS lists local notices. Check its official map for your area."});
 const brief=run([p],[advisory],{selectedRegion:"NSW"});
 assert.equal(brief.relevantTotal,0);assert.equal(brief.references[0].providerId,p.id);
 assert.equal(brief.references[0].referenceOnly,true);
 assert.match(brief.references[0].action,/cannot tell/);
 assert.equal(run([p],[{...advisory,summary:"NSW RFS lists no current notices."}]).total,0);
 assert.equal(run([p],[{...advisory,level:-1,summary:"Pending classified news."}],{saved:[p]}).total,0);
});
test("stale, unavailable and unconfirmed status do not produce current action or all-clear",()=>{
 const p=place("AU:energex","energy");
 for(const stale of [row(p,{ok:false}),row(p,{readState:"stale"}),row(p,{indicator:"none"}),row(p,{}, {checkedAt:new Date(now-3600001).toISOString()})]){
   const b=run([p],[stale],{saved:[p]});
   assert.equal(b.total,0);
 }
 for(const opts of [{online:false},{collectedAt:new Date(now-1200000).toISOString()}]){
   const b=run([p],[row(p)],opts);assert.equal(b.fresh,false);assert.equal(b.total,0);
 }
 const b=run([p],[row(p,{kind:"news"},{level:-2})],{saved:[p]});
 assert.equal(b.total,0); assert.equal(b.incomplete,1);
});
test("dated first-party UK rail plans only, no unsigned future inference",()=>{
 assert.equal(hasUpcomingNoticeDate("Works on 24 and 27 December 2026",now,"Europe/London"),true);
 assert.equal(hasUpcomingNoticeDate("Works on 1 December 2026",now,"Europe/London"),false);
 const p={...place("GB:national-rail"),timezone:"Europe/London"};
 const r=row(p,{kind:"company",pageRead:true,url:"https://www.nationalrail.co.uk/status",bulletins:[
 {label:"Operator · published notice",detail:"Works on 24 December 2026",url:"https://www.nationalrail.co.uk/disruptions/example"},
 {label:"Operator · published notice",detail:"Works on 1 December 2026",url:"https://www.nationalrail.co.uk/disruptions/old"},
 {label:"Operator · disruption notice",detail:"Untrusted URL",url:"https://example.org/disruptions/false"}]},{level:0});
 const b=run([p],[r],{country:"GB"});
 assert.equal(b.total,1);assert.equal(b.groups[1].items[0].group,"prepare");
});

test("unclassified or retained news is not promoted to Keep watch",()=>{
 const p=place("AU:energex","energy");
 const r=row(p,{kind:"news",indicator:undefined},{level:1,reviewPending:true,currentIndependentOutageReport:false,evidence:"https://example.org/report",news:[{source:"Official test source",url:"https://example.org/report"}]});
 assert.equal(run([p],[r],{saved:[p]}).total,0);
 assert.equal(run([p],[{...r,currentIndependentOutageReport:true,news:[]}],{saved:[p]}).total,0);
});

test("dashboard preserves every actionable report for expansion and counts separate map-only references",()=>{
 const ps=Array.from({length:12},(_,i)=>place("AU:urgent-"+i,"emergency"));
 const rs=ps.map(p=>row(p,{impactGeography:{country:"AU",regions:["QLD"]}}));
 const map=place("AU:nsw-rfs","emergency");
 const b=run([...ps,map],[...rs,row(map,{kind:"company",indicator:"advisory"},{level:-3,summary:"NSW RFS lists local notices."})]);
 assert.equal(b.relevantTotal,12);
 assert.equal(b.relevantGroups[0].items.length,12);
 assert.equal(b.relevantGroups[0].additional,0);
 assert.equal(b.references.length,1);
 assert.deepEqual(new Set(b.relevantGroups[0].items.map(i=>i.providerId)),new Set(ps.map(p=>p.id)));
});

test("London and Cape Town scope uses known publisher remit, never a whole country or affected address",()=>{
 const tfl=place("GB:tfl"),scotrail=place("GB:scotrail"),capetown=place("ZA:cape-town-electricity","energy"),joburg=place("ZA:city-power","energy");
 const gb=run([tfl,scotrail],[row(tfl),row(scotrail)],{country:"GB",selectedRegion:"LON"});
 assert.deepEqual(get(gb,"local").map(i=>i.providerId),[tfl.id]);
 assert.deepEqual(get(gb,"other").map(i=>i.providerId),[scotrail.id]);
 assert.equal(get(gb,"national").length,0);assert.equal(get(gb,"local")[0].geography.basis,"publisher-remit");
 const za=run([capetown,joburg],[row(capetown),row(joburg)],{country:"ZA",selectedRegion:"WCCT"});
 assert.deepEqual(get(za,"local").map(i=>i.providerId),[capetown.id]);assert.deepEqual(get(za,"other").map(i=>i.providerId),[joburg.id]);
 assert.equal(get(za,"national").length,0);assert.equal(get(za,"local")[0].geography.basis,"publisher-remit");
 const wc=run([capetown,joburg],[row(capetown),row(joburg)],{country:"ZA",selectedRegion:"WC"});
 assert.deepEqual(get(wc,"local").map(i=>i.providerId),[capetown.id]);
 const whole=run([capetown,joburg],[row(capetown),row(joburg)],{country:"ZA",selectedRegion:""});
 assert.equal(get(whole,"local").length,2);
});

test("official current emergency phone alerts match only explicit selected regions and never infer national or address impact",()=>{
 const p=place("GB:emergency-alerts","communications");
 const url="https://www.gov.uk/alerts/current-alerts";
 const bulletin=(scope,date="Sent 2026-12-22 22:15 UTC",testNotice=false,link=url)=>({
   label:"Emergency phone alert",detail:scope+" · "+date+". Read the official alert and follow its instructions if relevant to your area.",
   url:link,emergencyAlert:{scope,broadcastDate:date,testNotice}
 });
 const official={kind:"company",role:"service",name:"GOV.UK Emergency Alerts Service",url,feedUrl:url,pageRead:true,report:false,indicator:"advisory",freshForMinutes:20,
   bulletins:[bulletin("London"),bulletin("Wales, Scotland","Alert date (UK): 22 December 2026",false,"https://www.gov.uk/alerts/22-dec-2026"),bulletin("Example Borough"),bulletin("London","Sent 2026-12-22 22:20 UTC",true)]};
 const r=row(p,official,{level:-3,source:official.name,use:"unknown",summary:"GOV.UK lists 4 current public emergency phone alerts."});
 const gb=run([p],[r],{country:"GB",selectedRegion:"LON",saved:[p]});
 assert.equal(get(gb,"national").length,0);assert.equal(get(gb,"local").length,2);assert.equal(get(gb,"local")[0].group,"act");assert.equal(get(gb,"local")[0].priority,500);
 assert.match(get(gb,"local")[0].action,/cannot confirm your address/);
 assert.equal(get(gb,"local")[1].group,"watch");assert.match(get(gb,"local")[1].title,/test/);
 assert.equal(get(gb,"other").length,2);assert.ok(get(gb,"other").every(i=>i.group==="watch"&&i.action.includes("Check whether this alert affects you")));
 assert.deepEqual(get(gb,"other").find(i=>i.emergencyAlertArea==="Wales, Scotland").geography.regions,["WLS","SCT"]);
 const scotland=run([p],[r],{country:"GB",selectedRegion:"SCT"});assert.equal(get(scotland,"local")[0].group,"act");assert.equal(get(scotland,"local")[0].sourceUrl,"https://www.gov.uk/alerts/22-dec-2026");
 const noArea=run([p],[r],{country:"GB",selectedRegion:"",saved:[p]});assert.equal(noArea.relevantTotal,0);assert.equal(get(noArea,"other").length,4);
 assert.equal(run([p],[r],{country:"AU"}).total,0);
 for(const invalid of [
 row(p,{...official,bulletins:[]},{level:-3,source:official.name}),
 row(p,{...official,ok:false},{level:-3,source:official.name}),
 row(p,{...official,readState:"stale"},{level:-3,source:official.name}),
 row(p,{...official,checkedAt:new Date(now-1200001).toISOString()},{level:-3,source:official.name}),
 row(p,{...official,bulletins:[{...bulletin("London"),emergencyAlert:undefined}]},{level:-3,source:official.name}),
 row(p,{...official,bulletins:[bulletin("London","Sent 2026-12-22 22:15 UTC",false,"https://example.invalid/alert")]},{level:-3,source:official.name}),
 ])assert.equal(run([p],[invalid],{country:"GB",selectedRegion:"LON"}).total,0);
 for(const opts of [{online:false},{collectedAt:new Date(now-1200000).toISOString()}])assert.equal(run([p],[r],{country:"GB",selectedRegion:"LON",...opts}).total,0);
});

test("current official CFS fire bans and ratings form one named-district preparation item, not an active warning",()=>{
 const p=place("AU:sa-cfs","emergency"), cfsNow=Date.parse("2026-12-22T12:31:57Z"), cfsAt=new Date(cfsNow-60000).toISOString();
 const page="https://cfs.sa.gov.au/warnings-restrictions/restrictions/total-fire-bans-ratings/";
 const districts=["Mount Lofty Ranges","Kangaroo Island","Mid North","Yorke Peninsula","Murraylands","Riverland","Upper South East","Lower South East","Flinders","North East Pastoral","Eastern Eyre Peninsula","North West Pastoral","Lower Eyre Peninsula","West Coast"].map(name=>({name,rating:["Yorke Peninsula","Eastern Eyre Peninsula","Lower Eyre Peninsula"].includes(name)?"Catastrophic":"Extreme",ban:true}));
 const schedule={localDate:"2026-12-22",localExpiryDate:"2026-12-23",expiresAt:"2026-12-22T13:30:00Z",issuedAt:"2026-12-22T05:35:11Z",districts};
 const official={kind:"company",role:"service",name:"SA CFS fire danger and total fire ban schedule",url:page,feedUrl:"https://data.eso.sa.gov.au/prod/cfs/criimson/fireDangerRating.xml",pageRead:true,report:false,indicator:"advisory",freshForMinutes:20,checkedAt:cfsAt,cfsSchedule:schedule};
 const r=row(p,official,{level:-3,source:official.name,use:"unknown",summary:"CFS published current-day fire danger information",checkedAt:cfsAt});
 const opt={now:cfsNow,collectedAt:cfsAt,selectedRegion:"SA"};
 const b=run([p],[r],opt);
 assert.equal(b.total,1);assert.equal(b.relevantTotal,1);assert.equal(get(b,"national").length,0);assert.equal(get(b,"local")[0].group,"prepare");
 const item=get(b,"local")[0];assert.equal(item.sourceUrl,page);assert.equal(item.checkedAt,cfsAt);
 assert.match(item.detail,/2026-12-22.*3 Catastrophic, 11 Extreme, 0 High.*14 districts.*midnight 2026-12-23.*not a live fire warning/);
 assert.match(item.action,/Only if you are in or travelling through a listed district/);
 assert.equal(item.fireDistricts.length,14);assert.ok(item.fireDistricts.some(x=>x==="Yorke Peninsula · Catastrophic fire danger · Total Fire Ban"));
 const other=run([p],[r],{...opt,selectedRegion:"VIC",saved:[p]});assert.equal(other.relevantTotal,0);assert.equal(get(other,"other").length,1);assert.equal(get(other,"other")[0].group,"watch");
 const noArea=run([p],[r],{...opt,selectedRegion:""});assert.equal(noArea.relevantTotal,0);assert.equal(get(noArea,"other").length,1);
 assert.equal(run([p],[r],{...opt,country:"GB"}).total,0);assert.equal(run([p],[r],{...opt,country:"ZA"}).total,0);
 for(const s of [
  {...official,cfsSchedule:{...schedule,districts:[]}},
  {...official,cfsSchedule:{...schedule,districts:[{name:"PRIVATE_ADDRESS",rating:"Extreme",ban:true}]}},
  {...official,cfsSchedule:{...schedule,expiresAt:new Date(cfsNow-1).toISOString()}},
  {...official,cfsSchedule:{...schedule,localDate:"2026-12-21"}},
  {...official,cfsSchedule:{...schedule,localExpiryDate:"2026-12-24",expiresAt:"2026-12-23T13:30:00Z"}},
  {...official,readState:"stale"},{...official,ok:false},
  {...official,checkedAt:new Date(cfsNow-1200001).toISOString()},
  {...official,url:"https://example.invalid/"},
 ])assert.equal(run([p],[{...r,sources:[source(s)]}],opt).total,0);
 assert.equal(run([p],[r],{...opt,online:false}).total,0);
 assert.equal(run([p],[r],{...opt,collectedAt:new Date(cfsNow-1200000).toISOString()}).total,0);
});
