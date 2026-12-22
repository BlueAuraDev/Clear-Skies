import test from "node:test";
import assert from "node:assert/strict";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};
import { poll } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import { snapshot } from "../server/forecast.mjs";
import { sourceSummary, sourceResult, sourceState, sourceType, sourceStatusLabel, sourceConflict } from "../src/source-clarity.ts";

const now = Date.parse("2026-12-22T09:50:00Z");
const success = Date.parse("2026-12-22T09:30:00Z");
const source = (id, role) => feeds.find(f => f.owners.includes(id) && f.role === role);
const bbc = feeds.find(f => f.name === "BBC Business");
const read = (source, data = {items:[]}) => ({ source, data, success, attempted:success, lastAttemptOk:true, ok:true });
const unavailable = (source, earlier=null) => ({source, data:{items:[]}, success:earlier, attempted:now, lastAttemptOk:false, ok:false});
const notChecked = source => ({source, data:{items:[]}, success:null, attempted:null, ok:false});
function view(id, checks, extra={}) {
  return snapshot({places:[places.find(p=>p.id===id)],checks,now,...extra}).rows[0];
}

test("E.ON Next names BBC general news and failed specific search, never an all-clear", () => {
  const row = view("GB:eon-next", [read(bbc), unavailable(source("GB:eon-next","fallback"))]);
  assert.equal(row.level,-2);
  const summary=sourceSummary(row,now);
  assert.match(summary,/No verified live service-status feed/);
  assert.match(summary,/General news feed: BBC Business \(read; last read 22 Dec, 09:30 UTC\)/);
  assert.match(summary,/News search: Google News search \(fallback\) · E.ON Next \(unavailable; no successful read\)/);
  assert.match(summary,/Not an all-clear/);
  assert.match(sourceStatusLabel(row),/status unconfirmed/);
  assert.equal(row.sources.find(s=>s.name==="BBC Business").sourceUrl,bbc.url);
  assert.equal(row.sources.find(s=>s.role==="fallback").url,source("GB:eon-next","fallback").url);
});

test("Royal Mail names the unavailable company feed separately from general BBC news", () => {
  const row = view("GB:royal-mail",[read(bbc), unavailable(source("GB:royal-mail","publisher"))]);
  assert.equal(row.level,-1);
  const summary=sourceSummary(row,now);
  assert.match(summary,/Official publisher announcements: Royal Mail updates \(unavailable; no successful read\)/);
  assert.match(summary,/BBC Business \(read;/);
  assert.equal(sourceResult(row.sources.find(s=>s.name==="Royal Mail updates"),row,now),"Latest check unavailable");
  assert.equal(row.sources.find(s=>s.name==="Royal Mail updates").attemptedAt,new Date(now).toISOString());
});

test("Apple company listing does not misstate its US status feed as UK service status", () => {
  const row=view("WW:apple-inc",[
    read(source("WW:apple-inc","publisher")),
    unavailable(source("WW:apple-inc","service"),success),
    unavailable(source("WW:apple-inc","fallback")),
  ]);
  assert.equal(row.level,-4);
  assert.match(sourceStatusLabel(row),/Not a live service availability rating/);
  const status=row.sources.find(s=>s.kind==="status");
  assert.match(status.scope,/US edition/);
  assert.match(sourceSummary(row,now),/Apple Inc. service feed \(unavailable; last read 22 Dec, 09:30 UTC\)/);
  assert.match(sourceSummary(row,now),/Apple Inc. updates \(read;/);
  assert.equal(status.indicator,undefined);
  const uk=view("GB:apple-services",[
    read(source("GB:apple-services","service"),{items:[],indicator:"none"}),
    read(source("GB:apple-services","fallback")),
  ]);
  assert.equal(uk.level,0);
  assert.match(uk.sources[0].scope,/UK edition/);
  assert.match(sourceResult(uk.sources[0],uk,now),/no current problems for the services covered/);
});

test("old snapshot and not-yet-checked source distinguish unconfirmed from failed", ()=>{
  const old={name:"Old news",kind:"news",url:"https://example.com",ok:false,checkedAt:null};
  assert.equal(sourceState(old,now),"unconfirmed");
  assert.equal(sourceResult(old,undefined,now),"No current check confirmed");
  const row=view("GB:eon-next",[notChecked(source("GB:eon-next","fallback"))]);
  assert.equal(sourceResult(row.sources[0],row,now),"Not checked yet");
  const stale={...old,checkedAt:new Date(success).toISOString(),ok:true,freshForMinutes:10};
  assert.equal(sourceState(stale,now),"stale");
  assert.match(sourceResult(stale,undefined,now),/no longer current/);
});

test("official notices and announcements are not a blanket service-status feed", ()=>{
  for(const sample of [
    {kind:"company",feedUrl:"https://example.com/status.rss"},
    {kind:"company",pageRead:true,feedUrl:"https://example.com/notices"},
    {kind:"status",indicator:"advisory"},
    {kind:"company",report:true},
  ]) assert.notEqual(sourceType(sample),"Official service-status feed");
});

test("show a conflict only for a classified active news report with a fresh official none result", ()=>{
  const id="GB:apple-services";
  const status=source(id,"service"), news=source(id,"fallback");
  const item={title:"Apple services disruption reports", date:new Date(success).toISOString(), url:"https://example.com/apple"};
  const checks=[read(status,{items:[],indicator:"none"}),read(news,{items:[item]})];
  const raw=view(id,checks,{pending:new Set([id])});
  assert.notEqual(raw.level,1);assert.equal(sourceConflict(raw,now),undefined);
  assert.match(sourceSummary(raw,now),/Matching reports still need review/);
  const conflict=view(id,checks,{signals:[{
    report:{organisation:id,kind:"outage",can_use:"unknown"},
    item,source:news,success,
  }]});
  assert.equal(conflict.level,1);
  assert.match(sourceConflict(conflict,now),/lists no current problems.*reports a possible issue.*has not confirmed it/);
  assert.match(sourceSummary(conflict,now),/Check both sources|check both sources/);
  assert.equal(sourceConflict(conflict,now+3600000),undefined);
});

test("collector distinguishes never-selected, failed and later successful source attempts", async ()=>{
  const db=localDB(":memory:");
  const feed=source("GB:eon-next","fallback");
  try {
    const [initial]=await poll(db,[feed],now,async()=>({items:[]}),0);
    assert.equal(initial.attempted,null);
    const [failed]=await poll(db,[feed],now,async()=>{throw Error("test unavailable")},1);
    assert.equal(failed.attempted,now);
    assert.equal(failed.lastAttemptOk,false);
    assert.equal(failed.success,null);
    const later=now+(feed.interval+1)*60000;
    const [success]=await poll(db,[feed],later,async()=>({items:[]}),1);
    assert.equal(success.attempted,later);
    assert.equal(success.lastAttemptOk,true);
    assert.equal(success.success,later);
    const staleTime=later+(Math.max(3*feed.interval,40)+1)*60000;
    const [stale]=await poll(db,[feed],staleTime,async()=>({items:[]}),0);
    assert.equal(stale.lastAttemptOk,true);
    assert.equal(stale.ok,false);
  } finally { db.close(); }
});
