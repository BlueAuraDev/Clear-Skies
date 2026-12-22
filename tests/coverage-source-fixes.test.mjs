import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../server/feed.mjs";
import { collect, poll } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};
const now=Date.parse("2026-12-22T10:50:00Z");
const src=id=>feeds.find(s=>s.id===id);
const place=id=>places.find(p=>p.id===id);
const act=src("AU:act-esa-service"),fsa=src("fsa-publisher"),afri=src("ZA:afrihost-service");
const entry=(type="GRASS FIRE",area="EXAMPLE",date="2026-12-22 21:47 AEDT")=>`<item><title>${type} - ${area}</title><type>${type}</type><pubDate>${date}</pubDate><point>-35 149</point><description>Private medical notes must never be copied</description></item>`;
const xml=(items=[],date="2026-12-22 21:47 AEST")=>`<rss><channel><title>Incidents in ACT GeoRSS Feed</title><link>https://esa.act.gov.au/feeds/currentincidents.xml</link><pubDate>${date}</pubDate>${items.join("")}</channel></rss>`;
test("ACT current response record has narrow geography/date scope, deduplicates, omits routine medical and precise address, never a warning/all-clear",()=>{
 const data=parseFeed(act,xml([entry(),entry(),entry("AMBULANCE RESPONSE","PRIVATE SUBURB"),entry("GRASS FIRE","12 SOME STREET")]),now);
 assert.equal(data.indicator,"advisory");assert.match(data.advisory,/not a public warning feed or an all-clear/);
 assert.equal(data.validUntil,"2026-12-22T11:02:00.000Z");
 assert.equal(data.bulletins.length,1);assert.match(data.bulletins[0].detail,/EXAMPLE.*2026-12-22T10:47:00.*not a public warning/);
 assert.ok(!JSON.stringify(data).includes("PRIVATE SUBURB"));
 assert.ok(!JSON.stringify(data).includes("-35 149"));
 assert.ok(!JSON.stringify(data).includes("Private medical notes"));
});
test("ACT stale, invalid DST/empty timestamps, future/malformed and wrong issuer fail closed",()=>{
 for(const raw of [xml([entry("GRASS FIRE","A","2026-12-22 21:10 AEDT")]),
   xml(),xml([entry("GRASS FIRE","A","2026-12-22 21:47 AEST")]),
   xml([entry("GRASS FIRE","A","2026-12-23 21:47 AEDT")]),"<rss/>","<broken>"])
  assert.throws(()=>parseFeed(act,raw,now));
 const empty=parseFeed(act,xml([],"2026-12-22 21:47 AEDT"),now);
 assert.equal(empty.indicator,"advisory");assert.equal(empty.bulletins.length,0);
 assert.match(empty.advisory,/not a public warning feed or an all-clear/);
});
test("ACT response data expires while cached and is not offered as current notice",async()=>{
 const db=localDB(":memory:");
 try{
  const p=place("AU:act-esa"),data=parseFeed(act,xml([entry()]),now);
  const first=await collect(db,{}, {now,places:[p],feeds:[act],read:async()=>data});
  assert.equal(first.rows[0].level,-3);
  assert.equal(first.rows[0].sources[0].bulletins.length,1);
  const [cached]=await poll(db,[act],now+13*60000,async()=>{throw Error("must not be due");},0);
  assert.equal(cached.ok,false);
 }finally{db.close()}
});
const doc={meta:{publisher:"Food Standards Agency",license:"http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"},items:[
 {title:"Published product recall",status:{label:"Published"},modified:"2026-12-18T18:55:00Z",alertURL:"https://alerts.food.gov.uk/news-alerts/alert/fsa-test"},
 {title:"Withdrawn alert",status:{label:"Withdrawn"},modified:"2026-12-18T18:55:00Z",alertURL:"https://alerts.food.gov.uk/news-alerts/alert/fsa-withdrawn"},
 {title:"Unverified site",status:{label:"Published"},modified:"2026-12-18T18:55:00Z",alertURL:"https://example.com"},
]};
test("FSA actual OGL API keeps dated official published notices separate from news/outage classification",async()=>{
 const d=parseFeed(fsa,JSON.stringify(doc),now);
 assert.equal(d.items.length,1);
 assert.equal(d.indicator,"advisory");
 assert.equal(fsa.kind,"company");assert.equal(fsa.announcementsOnly,true);assert.equal(fsa.keepAnnouncements,true);
 assert.match(fsa.scope,/Scotland.*separate authority/);
 assert.throws(()=>parseFeed(fsa,JSON.stringify({...doc,meta:{publisher:"wrong"}}),now));
 const db=localDB(":memory:");
 try{
  const p=place("GB:fsa");
  const v=await collect(db,{}, {now,places:[p],feeds:[fsa],read:async()=>d,classify:async()=>{throw Error("should not classify official food notices")}});
  assert.equal(v.rows[0].level,-3);
  assert.equal(v.rows[0].sources[0].announcements[0].date,doc.items[0].modified);
  assert.equal(v.rows[0].news.length,0);
 }finally{db.close()}
});
test("Afrihost's already-connected list now exposes publisher-listed locality facts, not nationwide status",()=>{
 const card=x=>`<div class="card-notice --outage"><div class="card-header"><dl><dt>${x}</dt><dd>Medium Impact</dd></dl></div></div>`;
 const d=parseFeed(afri,`<section><div class="status-header"><h2>outages <span>•</span> Fibre</h2></div>${card("Kaalfontein")}${card("Houghton")}${card("Houghton")}${card("12 Example Street")}</section>`,now);
 assert.equal(d.indicator,undefined);
 assert.match(d.bulletins[0].detail,/4 outage notices.*local impact only/);
 assert.equal(d.bulletins.length,3);
 assert.match(d.bulletins[1].label,/Kaalfontein/);
 assert.match(d.bulletins[2].label,/Houghton/);
 assert.ok(!JSON.stringify(d).includes("12 Example Street"));
 assert.match(afri.scope,/not nationwide/);
 assert.throws(()=>parseFeed(afri,"<html>Network is working</html>",now));
});
test("SA validated manual references never become automated service status or alter current fallback coverage",()=>{
 for(const id of ["ZA:gautrain","ZA:cape-town-electricity","ZA:webafrica"]){
  const p=place(id);assert.ok(p.status.startsWith("https://"));
  assert.equal(p.coverage,"Official page and news");
  assert.equal(p.status_page.machine_readable,false);assert.equal(p.status_page.verified,false);
  assert.ok(feeds.some(f=>f.owners.includes(id)&&f.role==="fallback"));
  assert.ok(!feeds.some(f=>f.owners.includes(id)&&f.role==="service"));
 }
});
