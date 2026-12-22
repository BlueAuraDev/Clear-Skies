import test from "node:test";
import assert from "node:assert/strict";
import { collect } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import { snapshot } from "../server/forecast.mjs";
import { sourceConflict, sourceResult, sourceSummary } from "../src/source-clarity.ts";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};

const now = Date.parse("2026-12-22T10:00:00Z");
const id = "GB:apple-services";
const place = places.find(p => p.id === id);
const status = feeds.find(f => f.owners.includes(id) && f.role === "service");
const news = feeds.find(f => f.owners.includes(id) && f.role === "fallback");
const item = { title:"Apple outage reports in UK", excerpt:"Unverified article", url:"https://example.com/unverified", date:new Date(now-60000).toISOString() };
const checked = (source, data, ok=true) => ({source,data,ok,success:now,attempted:now,lastAttemptOk:ok});
const active = {source:news,success:now,item,report:{organisation:id,kind:"outage",can_use:"unknown"}};
const view = options => snapshot({places:[place],checks:[checked(status,{items:[],indicator:"none"}),checked(news,{items:[item]})],now,...options}).rows[0];

test("collector exposes an independent matching source awaiting review, not the raw article, and keeps official reading",async()=>{
  const db=localDB(":memory:");
  try {
    const result=await collect(db,{},{
      now,places:[place],feeds:[status,news],
      read: async s => s.id===news.id ? {items:[item]} : {items:[],indicator:"none"}
    });
    const row=result.rows[0];
    assert.equal(row.level,-1);
    assert.equal(row.reviewPending,true);
    assert.equal(row.sources.find(s=>s.kind==="news").matchingNewsPending,true);
    assert.match(sourceResult(row.sources.find(s=>s.kind==="news"),row,now),/awaiting verification/);
    assert.match(sourceResult(row.sources.find(s=>s.kind==="status"),row,now),/no current problems/);
    assert.equal(row.news.length,0);
    assert.equal(sourceConflict(row,now),undefined);
    assert.ok(!JSON.stringify(row).includes(item.url));
    assert.ok(!JSON.stringify(row).includes(item.title));
    assert.ok(!JSON.stringify(row).includes(item.excerpt));
  } finally {db.close()}
});

test("old, future, invalid-date and irrelevant headlines do not create pending evidence",async()=>{
  const db=localDB(":memory:");
  try {
    const items=[
      {...item,date:new Date(now-4*86400000).toISOString()},
      {...item,date:new Date(now+86400000).toISOString()},
      {...item,date:"invalid"},
      {...item,title:"Unrelated sports result",excerpt:""},
    ];
    const result=await collect(db,{},{
      now,places:[place],feeds:[status,news],
      read:async s=>s.id===news.id?{items}:{items:[],indicator:"none"},
    });
    const row=result.rows[0];
    assert.equal(row.reviewPending,undefined);
    assert.equal(row.sources.find(s=>s.kind==="news").matchingNewsPending,undefined);
    assert.equal(sourceConflict(row,now),undefined);
  }finally{db.close()}
});

test("active independent classified outage is not hidden by official advisory",()=>{
  const row=view({signals:[active],checks:[
    checked(status,{items:[],indicator:"advisory",advisory:"Local notices are available."}),
    checked(news,{items:[item]}),
  ]});
  assert.equal(row.level,1);
  assert.equal(row.currentIndependentOutageReport,true);
  assert.match(sourceResult(row.sources.find(s=>s.kind==="status"),row,now),/Local notices are available/);
  assert.equal(sourceConflict(row,now),undefined);
});

test("a disagreement is attributed to current classified outage reports, never stale or security-only reports",()=>{
  const row=view({signals:[active]});
  assert.match(sourceConflict(row,now),/overlap and local impact are unconfirmed/);
  assert.equal(sourceConflict(row,now+24*3600000),undefined);
  assert.equal(sourceConflict(view({signals:[{...active,report:{...active.report,kind:"possible_security"}}]}),now),undefined);
  assert.equal(sourceConflict(view({signals:[{...active,independentNews:false}]}),now),undefined);
});

test("previous classified signal retained on failed checks is not a current disagreement; current pending flags stay truthful",()=>{
  const prior=view({signals:[active]});
  const next=view({
    checks:[checked(status,{items:[],indicator:"none"}),checked(news,{items:[]},false)],
    prior:{rows:[prior]},
    pending:new Set([id]),
  });
  assert.equal(next.currentIndependentOutageReport,false);
  assert.equal(next.reviewPending,true);
  assert.equal(sourceConflict(next,now),undefined);
  assert.match(sourceSummary(next,now),/unavailable/);
});
