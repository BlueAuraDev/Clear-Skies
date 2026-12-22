import {test} from "node:test";
import assert from "node:assert/strict";
import {ofgemPortalNotice,ofgemPortalPages} from "../server/ofgem-portal-notices.mjs";
import {parseFeed} from "../server/feed.mjs";
import {snapshot} from "../server/forecast.mjs";
import {poll} from "../server/collect.mjs";
import {localDB} from "../server/local-db.mjs";
import {morningBriefing} from "../src/morning-briefing.ts";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};
const now=Date.parse("2026-12-22T12:30:00Z"),stamp=now-60000;
const sources=feeds.filter(s=>s.format==="ofgem-portal-notice");
const p=places.find(x=>x.id==="GB:ofgem");
const titles=["Feed-in Tariffs (FIT)","Domestic Renewable Heat Incentive (Domestic RHI)","Non-Domestic Renewable Heat Incentive (RHI)"];
function fixture(source,{date="16 December 2026",phrase,duplicate=false,title,heading,wrapped=source.id==="ofgem-nondomestic-rhi-portal",wrongWrapper=false}={}){
 const c=ofgemPortalPages[source.id];
 const h='<h2 id="notice-title">'+(heading??c.heading+" service update - "+date)+'</h2>';
 const body='<p>'+(phrase??"We have taken action; we have temporarily taken the "+c.portal+" offline while we resolve the problem. Please read our update.")+'</p>';
 return '<html><main><h1>'+(title??titles[sources.indexOf(source)])+'</h1>'+
 (wrapped?'<section aria-labelledby="'+(wrongWrapper?"wrong-id":"notice-title")+'"><div>'+h+'</div><div data-js-jumplink-content="">'+body+'</div></section>':h+body)+(duplicate?h+body:"")+'</main></html>';
}
test("three exact source pages produce dated administrative disruption, not operational clear or data exposure",()=>{
 assert.equal(sources.length,3);
 for(const s of sources){
  assert.equal(s.interval,60);assert.equal(s.kind,"company");assert.equal(s.announcementsOnly,true);
  assert.deepEqual(s.owners,["GB:ofgem"]);assert.match(s.licence,/Open Government Licence/);
  const r=parseFeed(s,fixture(s),now);
  assert.ok(r.portalNotice.active);assert.equal(r.portalNotice.date,"2026-12-16T00:00:00.000Z");
  assert.equal(r.indicator,"advisory");assert.equal(Date.parse(r.validUntil)-now,90*60000);
  assert.equal(r.bulletins[0].url,s.url);assert.match(r.bulletins[0].label,/portal disruption notice/);
 }
});
test("wrong owner/page/scheme, outdated/future, unknown/changed, duplicate and absent notice fail closed; explicit dated restoration stays notice only",()=>{
 const s=sources[0],c=ofgemPortalPages[s.id];
 for(const opts of [
  {date:"1 October 2026"},{date:"25 December 2026"},{date:"31 November 2026"},
  {title:"Access denied"},{heading:"Other portal service update - 16 December 2026"},
  {phrase:"We are checking an unrelated product."},{duplicate:true},{wrapped:true,wrongWrapper:true}
 ]) assert.throws(()=>ofgemPortalNotice(s,fixture(s,opts),now));
 assert.throws(()=>ofgemPortalNotice({...s,url:"https://example.org/"},fixture(s),now));
 assert.throws(()=>ofgemPortalNotice({...s,owners:["GB:other"]},fixture(s),now));
 assert.throws(()=>ofgemPortalNotice(s,"<main><h1>"+titles[0]+"</h1></main>",now));
 const ended=ofgemPortalNotice(s,fixture(s,{phrase:"The "+c.portal+" is now back online."}),now);
 assert.equal(ended.portalNotice.active,false);assert.equal(ended.indicator,undefined);
 assert.match(ended.bulletins[0].detail,/not a current availability guarantee/);
 assert.throws(()=>ofgemPortalNotice(s,fixture(s,{phrase:"The "+c.portal+" is now back online. we have temporarily taken the "+c.portal+" offline while we resolve the problem."}),now));
});
const check=(s,ok=true,ended=false)=>({source:s,ok,lastAttemptOk:ok,success:stamp,attempted:now,data:ofgemPortalNotice(s,fixture(s,ended?{phrase:"The "+ofgemPortalPages[s.id].portal+" is now back online."}:{}),now)});
const collectRow=(checks,extra={})=>snapshot({places:[p],checks,now,...extra}).rows[0];
test("multiple specific current portal notices combine but a failed/ended page cannot be declared offline",()=>{
 let r=collectRow(sources.map(s=>check(s)));
 assert.equal(r.level,-3);assert.match(r.summary,/Central FIT Register.*Domestic RHI portal.*Non-Domestic RHI portal/);
 assert.match(r.unknown,/not electricity supply/);assert.ok(r.sources.every(s=>s.attribution.includes("Ofgem")));
 assert.ok(r.sources.every(s=>s.bulletins[0].url===s.url));
 r=collectRow([check(sources[0]),check(sources[1],false),check(sources[2],true,true)]);
 assert.equal(r.level,-3);assert.equal(r.partial,true);assert.match(r.summary,/Central FIT/);
 assert.doesNotMatch(r.summary,/Domestic RHI/);
 r=collectRow(sources.map(s=>check(s,true,true)));
 assert.equal(r.level,-4);assert.notEqual(r.level,0);
 const failed=collectRow(sources.map(s=>check(s,false)));
 assert.equal(failed.level,-1);assert.equal(failed.partial,true);
});
test("selected scheme users see exact administrative notice; failed or unselected scheme not promoted to family-wide outage and independent evidence survives",()=>{
 const checks=sources.map(s=>check(s)),r=collectRow(checks);
 const brief=saved=>morningBriefing({country:"GB",region:[p],saved,rows:new Map([[p.id,r]]),now,collectedAt:new Date(now).toISOString(),online:true});
 assert.equal(brief([]).total,0);assert.equal(brief([p]).total,1);
 assert.match(brief([p]).groups.flatMap(g=>g.items)[0].scope,/not electricity supply/);
 const ns={id:"credible-news",role:"national",kind:"news",name:"Independent example",owners:["GB:other"],countries:["GB"],sectors:[],url:"https://example.org/feed",home:"https://example.org/",interval:30};
 const newsCheck={source:ns,ok:true,success:stamp,attempted:stamp,data:{items:[]}};
 const item={title:"Example dated service issue",date:new Date(stamp).toISOString(),url:"https://example.org/news"};
 const rr=collectRow([...checks,newsCheck],{signals:[{source:ns,success:stamp,item,report:{organisation:p.id,kind:"outage",can_use:"partly",data_at_risk:"no"},independentNews:true}]});
 assert.equal(rr.level,1);assert.equal(rr.currentIndependentOutageReport,true);
 assert.ok(rr.sources.some(s=>s.name===sources[0].name&&s.bulletins.length>0));
});
test("collector expiry and failed refresh keep old source timestamps; no renewed offline claim",async t=>{
 const s=sources[0],db=localDB(":memory:");t.after(()=>db.close());
 const read=async()=>parseFeed(s,fixture(s),now);
 let result=await poll(db,[s],now,read,40);
 assert.equal(result[0].ok,true);
 result=await poll(db,[s],now+91*60000,async()=>{throw Error("unavailable")},40);
 assert.equal(result[0].ok,false);assert.equal(result[0].success,now);assert.equal(result[0].lastAttemptOk,false);
 const expired=snapshot({places:[p],checks:result,now:now+91*60000}).rows[0];
 assert.equal(expired.level,-1);
});
