import { XMLParser, XMLValidator } from "fast-xml-parser";

const FEED = "https://esa.act.gov.au/feeds/currentincidents.xml";
const HOME = "https://esa.act.gov.au/";
const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true });
const list = x => x == null || x === "" ? [] : Array.isArray(x) ? x : [x];
const text = x => typeof x === "string" ? x.trim() : "";
const MIN = 60_000;
// The publisher labels the channel time AEST even during daylight saving,
// while its item timestamps explicitly use AEDT. Do not guess ambiguous times.
function actDate(value) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (AEST|AEDT)$/.exec(text(value));
  if (!m) return null;
  const offset = m[3] === "AEDT" ? "+11:00" : "+10:00";
  const stamp = Date.parse(m[1]+"T"+m[2]+":00"+offset);
  if (!Number.isFinite(stamp)) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone:"Australia/Sydney", year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"longOffset"
  }).formatToParts(stamp);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`===m[1] &&
    `${p.hour}:${p.minute}`===m[2] && p.timeZoneName==="GMT"+offset ? stamp : null;
}
export function actIncidents(body, now = Date.now()) {
  if (typeof body !== "string" || body.length > 600000 ||
      /<!\s*(DOCTYPE|ENTITY)\b/i.test(body) || XMLValidator.validate(body)!==true)
    throw Error("Invalid ACT incident document");
  const c=parser.parse(body)?.rss?.channel;
  if (c?.title !== "Incidents in ACT GeoRSS Feed" || c?.link !== FEED)
    throw Error("Unrecognised ACT incident feed");
  const entries=list(c.item);
  if(entries.length > 250) throw Error("Too many ACT incident records");
  const dates=entries.map(i=>actDate(i.pubDate));
  if(dates.some(d=>d===null || d>now+5*MIN)) throw Error("Invalid ACT incident publication time");
  const newest=dates.length?Math.max(...dates):actDate(c.pubDate);
  if(newest===null || newest>now+5*MIN || now-newest>=15*MIN)
    throw Error("ACT incident list is stale or its date is unconfirmed");
  // This is a list of active response incidents, not public warnings. Routine
  // ambulance calls, alarm notifications, and precise coordinates are not
  // published by Clear Skies. No warning level or impact is inferred.
  const bulletins=[];
  const seen=new Set();
  entries.forEach((i,n)=>{
    const type=text(i.type);
    if(!/^(?:(?:(?:VEGETATION|STRUCTURE|GRASS|BUSH)\s+)?FIRE(?:\s+(?:VEGETATION|STRUCTURE|GRASS|BUSH))?|HAZMAT|FLOOD|STORM)$/i.test(type))return;
    if(now-dates[n]>=15*MIN) return;
    const title=text(i.title),prefix=type+" - ";
    const locality=title.toLowerCase().startsWith(prefix.toLowerCase())
      ? title.slice(prefix.length).trim():"";
    // Only the publisher's broad locality label, not street/address/geometry.
    if(!/^[A-Za-z][A-Za-z .'-]{0,75}$/.test(locality) ||
        /\b(?:street|st|road|rd|avenue|ave|lane|drive|place|crescent)\b/i.test(locality))return;
    const key=type.toLowerCase()+"|"+locality.toLowerCase();
    if(seen.has(key))return;
    seen.add(key);
    bulletins.push({label:"ACT response incident · "+type,
      detail:locality+" · listed "+new Date(dates[n]).toISOString()+" · not a public warning."});
  });
  return {
    indicator:"advisory",
    advisory:"The ACT Emergency Services Agency response incident list was read. It is not a public warning feed or an all-clear; use the official map and alerts for your area.",
    validUntil:new Date(newest+15*MIN).toISOString(),
    items:[],
    bulletins:bulletins.slice(0,15),
    sourceHome:HOME,
  };
}
