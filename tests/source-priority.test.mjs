import test from "node:test";
import assert from "node:assert/strict";
import { sourcePool, selectPrioritySources, failureDelayMs } from "../server/source-priority.mjs";
import { poll } from "../server/collect.mjs";
import { sourceAttribution } from "../server/forecast.mjs";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};
import { cfsMaxAgeMs } from "../server/cfs-fire-ban.mjs";
import { localDB } from "../server/local-db.mjs";
const MIN=60000,now=Date.parse("2026-12-22T10:00:00Z");
const p=(id,sector="emergency",country="GB")=>({id,sector,country});
const s=(id,role="service",country="GB",props={})=>({id,role,countries:[country],owners:[id],verified:true,url:"https://example.org/"+id,interval:10,kind:"status",...props});
test("only a due, successful CFS schedule gets the short renewal window", () => {
  const cfs = feeds.find(f => f.id === "AU:sa-cfs-service");
  const other = s("ordinary");
  const saved = new Map([
    [cfs.id, {ok: 1, success: now-10*MIN, attempted: now-10*MIN, due: now}],
    [other.id, {ok: 1, success: now-25*MIN, attempted: now-25*MIN, due: now}],
  ]);
  const pick = (source = cfs, pauses = new Map()) =>
    selectPrioritySources([other, source], saved, pauses, now, 1, places).selected[0].id;
  assert.equal(pick(), cfs.id);
  assert.equal(pick({...cfs, url: other.url}), other.id);
  assert.equal(pick({...cfs, verified: false}), other.id);
  assert.equal(pick({...cfs, resumeAfter: now+1}), other.id);
  assert.equal(pick(cfs, new Map([[new URL(cfs.url).hostname, now+MIN]])), other.id);
  const last = saved.get(cfs.id);
  last.due = now+1;
  assert.equal(pick(), other.id);
  last.due = now;
  last.ok = 0;
  assert.equal(pick(), other.id);
  last.ok = 1;
  saved.delete(other.id);
  assert.equal(pick(), other.id);
  saved.set(other.id, {ok: 1, success: now-50*MIN, attempted: now-50*MIN, due: now});
  assert.equal(pick(), other.id);
});

for (const cadence of ["primary only", "alternating primary and recovery"]) {
  test("full-registry rotation renews CFS within expiry and retains peers: " + cadence, () => {
    const saved = new Map(), directory = new Map(places.map(place => [place.id, place]));
    const cfs = feeds.find(f => f.id === "AU:sa-cfs-service");
    const gaps = [];
    // A healthy ten-minute slot skips the five-minute recovery. Also stress
    // the selector separately with every recovery lane occupied.
    const step = cadence === "primary only" ? 2 : 1;
    for (let slot = 0; slot < 288; slot += step) {
      const at = now + slot*5*MIN, limit = slot%2 ? 12 : 40;
      const {selected} = selectPrioritySources(feeds, saved, new Map(), at, limit, directory);
      assert.ok(selected.length <= limit);
      for (const source of selected) {
        const previous = saved.get(source.id);
        if (previous) {
          assert.ok(previous.due <= at);
          if (source.id === cfs.id) gaps.push(at - previous.success);
        }
        saved.set(source.id, {ok: 1, success: at, attempted: at, due: at + source.interval*MIN});
      }
    }
    assert.ok(gaps.length > 1);
    assert.ok(Math.max(...gaps) <= cfsMaxAgeMs);
    assert.ok(now + 1440*MIN - saved.get(cfs.id).success <= cfsMaxAgeMs);
    for (const source of feeds.filter(s => s.verified && s.role === "service"))
      assert.ok(saved.has(source.id), source.id);
  });
}

test("hosted 40 and recovery 12 reserve all lanes, favor official sources, never cross cap",()=>{
 const sources=[["service","GB"],["publisher","GB"],["fallback","ZA"],["fallback","WW"]].flatMap(([role,country])=>
  Array.from({length:90},(_,i)=>s(role+country+i,role,country)));
 for(const [limit,expected] of [[40,[20,13,6,1]],[12,[6,4,1,1]]]){
  const v=selectPrioritySources(sources,new Map(),new Map(),now,limit,sources.map(x=>p(x.id)));
  assert.equal(v.selected.length,limit);
  assert.deepEqual(expected,[0,1,2,3].map(i=>v.selected.filter(s=>sourcePool(s)===i).length));
  assert.equal(new Set(v.selected.slice(0,4).map(sourcePool)).size,4,"each lane gets its first chance before redirect budget can exhaust late");
 }
});
test("never-attempted first, critical tie priority bounded by freshness deadline, spare slots reused and paused/resume/unverified excluded",()=>{
 const a=s("fresh"),b=s("environment-agency-service"),c=s("old"),d=s("never"),bad=s("bad","service","GB",{verified:false}),
 paused=s("paused","fallback","ZA",{url:"https://paused.example/feed"}),later=s("later","publisher","GB",{resumeAfter:now+MIN});
 const saved=new Map([[a.id,{attempted:now-10*MIN,success:now-10*MIN,due:now}],[b.id,{attempted:now-45*MIN,success:now-45*MIN,due:now-35*MIN}],[c.id,{attempted:now-90*MIN,success:now-90*MIN,due:now-80*MIN}]]);
 const selected=selectPrioritySources([a,b,c,d,bad,paused,later],saved,new Map([["paused.example",now+MIN]]),now,4,[p("fresh","retail"),p("environment-agency-service"),p("old","retail"),p("never")]).selected;
 assert.deepEqual(selected.map(s=>s.id),["never","old","environment-agency-service","fresh"]);
});
test("repeated source failure backs off within ceiling, honors longer publisher retry and successful refresh restores normal interval",async t=>{
 const source=s("official"), db=localDB(":memory:");t.after(()=>db.close());
 const fail=async()=>{throw Error("offline")};
 await poll(db,[source],now,fail,40);
 let row=db.get("SELECT attempted,due,ok FROM feed_checks");
 assert.equal(row.due-now,10*MIN);assert.equal(row.ok,0);
 await poll(db,[source],now+10*MIN,fail,40);
 row=db.get("SELECT attempted,due,ok FROM feed_checks");assert.equal(row.due-row.attempted,20*MIN);
 await poll(db,[source],now+30*MIN,async()=>{throw Object.assign(Error("busy"),{retryAt:now+180*MIN})},40);
 row=db.get("SELECT attempted,due,ok FROM feed_checks");assert.equal(row.due,now+180*MIN);
 await poll(db,[source],row.due,async()=>({items:[]}),40);
 row=db.get("SELECT attempted,due,ok FROM feed_checks");assert.equal(row.ok,1);assert.equal(row.due-row.attempted,10*MIN);
 assert.equal(failureDelayMs(source,{attempted:1,due:1+999*MIN,ok:0}),120*MIN);
});
test("cold start and rotating healthy sources do not starve lower-priority eligible groups",()=>{
 const all=[["service","GB",30],["publisher","ZA",30],["fallback","AU",24],["fallback","WW",12]].flatMap(([role,country,count])=>Array.from({length:count},(_,i)=>s(role+country+i,role,country)));
 const saved=new Map(), seen=new Set(),dir=all.map(x=>p(x.id));
 for(let slot=0;slot<40;slot++){
  const at=now+slot*10*MIN;
  for(const x of selectPrioritySources(all,saved,new Map(),at,12,dir).selected){
   seen.add(x.id);saved.set(x.id,{attempted:at,success:at,due:at+10*MIN,ok:1});
  }
 }
 assert.equal(seen.size,all.length,"healthy eligible long-tail receives a bounded rotation even with continuous first-party demand");
});

test("only explicitly permit-reviewed eligible source receives bounded uplift; no arbitrary sector, rights or owner expansion",()=>{
 const due=now-20*MIN;
 const candidate=s("environment-agency-service"), arbitrary=s("arbitrary-unreviewed"), older=s("older-unreviewed");
 const old=new Map([[candidate.id,{attempted:due,success:due,due:now}],
 [arbitrary.id,{attempted:due-2*MIN,success:due-2*MIN,due:now}],
 [older.id,{attempted:due-7*MIN,success:due-7*MIN,due:now}]]);
 const dir=[candidate,arbitrary,older].map(x=>p(x.id));
 const chosen=selectPrioritySources([arbitrary,candidate,older],old,new Map(),now,3,dir);
 assert.deepEqual(chosen.selected.map(x=>x.id),[older.id,candidate.id,arbitrary.id]);
 assert.equal(chosen.counts.selectedCriticalRegional,1);
});

test("reviewed existing source credit preserves publisher-specific obligations and no new eligibility",()=>{
 const source=id=>feeds.find(s=>s.id===id);
 assert.match(sourceAttribution(source("environment-agency-service")),/Environment Agency flood and river level data/);
 assert.match(sourceAttribution(source("fsa-publisher")),/Food Standards Agency.*Open Government Licence/);
 assert.match(sourceAttribution(source("AU:act-esa-service")),/ACT Emergency Services Agency.*not public warnings/);
 assert.equal(sourceAttribution(source("tfl-service")),"Powered by TfL Data");
 assert.equal(sourceAttribution(source("ZA:eskom-service")),"");
});
