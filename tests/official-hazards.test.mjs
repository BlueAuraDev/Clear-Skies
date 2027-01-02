import test from "node:test";
import assert from "node:assert/strict";
import { parseQldFireCap, readQldFireCap, qldFireSource } from "../server/official-hazards.mjs";

const now = Date.parse("2026-12-22T10:15:00Z");
const sender = "test@fire.qld.gov.au";
const sent = "2026-12-22T19:00:00+10:00";
const expiry = "2026-12-22T22:00:00+10:00";
const time = "2026-12-22T20:11:00+10:00";
const feed = (alerts=[],generated=time) => `<edxl:EDXLDistribution xmlns:edxl="urn:oasis:names:tc:emergency:EDXL:DE:1.0" xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
<edxl:distributionID>Queensland Fire Department CAP-au Feed</edxl:distributionID><edxl:senderID>${sender}</edxl:senderID><edxl:dateTimeSent>${generated}</edxl:dateTimeSent><edxl:distributionStatus>Actual</edxl:distributionStatus><edxl:distributionType>Report</edxl:distributionType>
${alerts.map(a=>`<edxl:contentObject><edxl:xmlContent><edxl:embeddedXMLContent>${a}</edxl:embeddedXMLContent></edxl:xmlContent></edxl:contentObject>`).join("")}</edxl:EDXLDistribution>`;
const tag = (k,v)=>v==null?"":`<cap:${k}>${v}</cap:${k}>`;
const param = (k,v)=>tag("parameter",tag("valueName",k)+tag("value",v));
const alert = ({
  id="notice A",kind="Alert",status="Actual",scope="Public",at=sent,expires=expiry,
  level="Watch and Act",type="FIRE VEGETATION",severity="Severe",
  reference=null, area="Exampleton, Queensland", instruction="Follow the published warning.",
  web="https://www.fire.qld.gov.au/Current-Incidents", response="Prepare", onset=null, effective=null,
}={})=>tag("alert",
  tag("identifier",id)+tag("sender",sender)+tag("sent",at)+tag("status",status)+tag("msgType",kind)+tag("scope",scope)+tag("references",reference)+
  (kind==="Cancel"?"":tag("info",tag("language","en-AU")+tag("event","Fire")+tag("headline","Example fire notice")+tag("severity",severity)+tag("urgency","Expected")+tag("certainty","Observed")+
    tag("responseType",response)+tag("effective",effective)+tag("onset",onset)+tag("expires",expires)+tag("instruction",instruction)+tag("web",web)+
    param("AlertLevel",level)+param("IncidentType",type)+tag("area",tag("areaDesc",area)+tag("polygon","-20,100 -21,101 -20,100")))));

test("public warning has issuer level, date and named local scope, no invented geography or spread",()=>{
  const got=parseQldFireCap(feed([alert()]),now);
  assert.equal(got.state,"read");
  const [r]=got.records;
  assert.equal(r.category,"public-warning");
  assert.equal(r.warningLevel,"Watch and Act");
  assert.equal(r.severity,"Severe");
  assert.equal(r.hazard,"Fire");
  assert.deepEqual(r.areas,["Exampleton, Queensland"]);
  assert.equal(r.region,"Queensland");
  assert.equal(r.country,"AU");
  assert.equal(r.officialAction,"Follow the published warning.");
  assert.equal(r.sentAt,"2026-12-22T09:00:00.000Z");
  assert.equal(r.effectiveAt,r.sentAt);
  assert.equal(r.expiresAt,"2026-12-22T12:00:00.000Z");
  assert.ok(!JSON.stringify(r).includes("-20,100"));
  assert.equal(got.source.enabled,false);
  assert.match(got.source.licence,/CC BY 4.0/);
  assert.match(got.coverage,/does not establish safety/);
});

test("information, permitted burns, notifications and unknown levels are never public warnings",()=>{
  const got=parseQldFireCap(feed([
    alert({id:"a",level:"Information",severity:null}),
    alert({id:"b",level:"Information",type:"FIRE PERMITTED BURN",severity:null}),
    alert({id:"c",level:"Notification",severity:"Minor"}),
    alert({id:"d",level:"New unusual level",severity:"Unknown"}),
    alert({id:"e",level:"Emergency Warning",type:"FIRE PERMITTED BURN"}),
    alert({id:"f",level:"Advice",response:"AllClear"}),
  ]),now);
  assert.deepEqual(got.records.map(x=>x.category),["incident-information","permitted-burn","incident-information","unclassified","unclassified","resolution"]);
  assert.equal(got.records[0].severity,null);
  assert.equal(got.records[3].severity,"Unknown");
  assert.ok(got.records.every(x=>x.warningLevel===null));
});

test("expired, future-effective, missing/invalid dates, test and private messages do not become warnings",()=>{
  const got=parseQldFireCap(feed([
    alert({id:"a",expires:"2026-12-22T20:00:00+10:00"}),
    alert({id:"b",expires:null}),
    alert({id:"c",at:"yesterday"}),
    alert({id:"d",status:"Test"}),
    alert({id:"e",scope:"Private"}),
    alert({id:"f",effective:"2026-12-22T21:00:00+10:00"}),
    alert({id:"g",area:""}),
    alert({id:"h",expires:"2026-12-32T22:00:00+10:00"}),
  ]),now);
  assert.deepEqual(got.records,[]);
  assert.equal(got.counts.skipped,8);
  assert.match(got.coverage,/does not establish safety/);
});

test("effective current advance warning retains future onset without asserting current impact",()=>{
  const got=parseQldFireCap(feed([alert({onset:"2026-12-22T21:00:00+10:00"})]),now);
  assert.equal(got.records[0].onsetAt,"2026-12-22T11:00:00.000Z");
});

test("updates, exact references including space in ID, cancellation, duplicates and expiry",()=>{
  const ref=`${sender},notice A,${sent}`;
  const updatedAt="2026-12-22T20:05:00+10:00";
  const update=alert({id:"notice B",kind:"Update",reference:ref,at:updatedAt,level:"Emergency Warning"});
  const got=parseQldFireCap(feed([alert(),alert(),update]),now);
  assert.deepEqual(got.records.map(x=>x.id),["notice B"]);
  assert.equal(got.records[0].warningLevel,"Emergency Warning");
  assert.equal(got.records[0].references[0].id,"notice A");
  const cancelled=parseQldFireCap(feed([alert(),update,alert({id:"cancel",kind:"Cancel",at:time,reference:`${sender},notice B,${updatedAt}`})]),now);
  assert.deepEqual(cancelled.records,[]);
  assert.equal(cancelled.cancellations[0].references[0].id,"notice B");
  assert.throws(()=>parseQldFireCap(feed([alert(),alert({kind:"Update",reference:"bad"})]),now),/reference/);
  assert.throws(()=>parseQldFireCap(feed([alert(),alert({kind:"Cancel",at:"invalid",reference:ref})]),now),/cancellation/);
});

test("empty and stale distributions stay explicitly limited; malformed and oversized fail closed",()=>{
  const empty=parseQldFireCap(feed(),now);
  assert.equal(empty.state,"read");
  assert.equal(empty.records.length,0);
  assert.match(empty.coverage,/does not establish safety/);
  const stale=parseQldFireCap(feed([alert()],"2026-12-22T17:00:00+10:00"),now);
  assert.equal(stale.state,"stale");
  assert.deepEqual(stale.records,[]);
  for(const bad of ["<html/>","<broken>",'<!DOCTYPE xxx><EDXLDistribution/>',"x".repeat(513000)])assert.throws(()=>parseQldFireCap(bad,now));
});

test("bounded endpoint fetch keeps unavailable/invalid separate and never trusts a foreign action link",async()=>{
  const got=await readQldFireCap({now,fetcher:async(u,opts)=>{
    assert.equal(u,qldFireSource.url);
    assert.equal(opts.redirect,"error");
    return new Response(feed([alert({web:"https://example.com/fake"})]));
  }});
  assert.equal(got.records[0].sourceUrl,qldFireSource.home);
  for(const response of [new Response("oops",{status:503}),new Response("<html/>")])
    assert.equal((await readQldFireCap({now,fetcher:async()=>response})).state,"unavailable");
});
