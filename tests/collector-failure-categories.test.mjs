import {test} from "node:test";
import assert from "node:assert/strict";
import {readFeed, feedFailureCategory, RequestBudgetReached} from "../server/feed.mjs";
import {poll} from "../server/collect.mjs";
import {localDB} from "../server/local-db.mjs";
// Independent hosts keep the 429 fixture from pausing the other categories.
const src=id=>({id,role:"service",kind:"status",format:"statuspage",verified:true,countries:["GB"],owners:[id],interval:10,url:"https://"+id+".example.org/status"});
const fixtures=[
 ["limited","rateLimited",async()=>new Response("private marker",{status:429,headers:{"Retry-After":"1200"}})],
 ["denied","accessDenied",async()=>new Response("private marker",{status:403})],
 ["missing","notFound",async()=>new Response("private marker",{status:404})],
 ["upstream","upstream",async()=>new Response("private marker",{status:503})],
 ["other-http","otherHttp",async()=>new Response("private marker",{status:418})],
 ["timeout","timeout",async()=>{throw new DOMException("private marker","TimeoutError");}],
 ["network","network",async()=>{throw new TypeError("private marker");}],
 ["body","bodyLimit",async()=>new Response("x".repeat(2_000_001))],
 ["shape","parseOrShape",async()=>new Response("private marker")],
];
test("official source failures retain only fixed diagnostic categories and preserve retry semantics",async()=>{
 for(const [id,category,fetcher] of fixtures){
  await assert.rejects(()=>readFeed(src(id),fetcher), e=>{
   assert.equal(feedFailureCategory(e),category);
   if(id==="limited") assert.ok(e.retryAt>=Date.now()+1199000);
   return true;
  });
 }
 assert.equal(feedFailureCategory(new Error("private marker")),"other");
 await assert.rejects(()=>readFeed(src("budget"),async()=>{throw new RequestBudgetReached();}),RequestBudgetReached);
});
test("collector records only aggregate fixed category counts; failed source is still unavailable",async t=>{
 const db=localDB(":memory:");t.after(()=>db.close());
 const stages=[];
 const registry=fixtures.map(([id])=>src(id));
 const result=await poll(db,registry,Date.now(),s=>readFeed(s,fixtures.find(x=>x[0]===s.id)[2]),40,(stage,counts)=>stages.push([stage,counts]));
 assert.equal(result.length,fixtures.length);
 assert.ok(result.every(x=>!x.ok&&x.lastAttemptOk===false&&x.success===null));
 const final=stages.find(x=>x[0]==="poll-finished")[1];
 assert.equal(final.failed,fixtures.length);
 assert.equal(final.settled,fixtures.length);
 for(const [,category] of fixtures)assert.equal(final.failureCounts[category],1);
 const serialized=JSON.stringify(stages);
 assert.doesNotMatch(serialized,/private marker|example\.org|other-http|limited|denied/);
});
