import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed, readFeed } from "../server/feed.mjs";
import { govukCacheValidity } from "../server/govuk-alerts.mjs";
import { collect, poll } from "../server/collect.mjs";
import { snapshot } from "../server/forecast.mjs";
import { localDB } from "../server/local-db.mjs";
import { sourceState } from "../src/source-clarity.ts";
import feeds from "../shared/feeds.json" with { type:"json" };
import places from "../shared/places.json" with { type:"json" };
const now=Date.parse("2026-12-22T12:00:00Z");
const feed=feeds.find(s=>s.id==="emergency-alerts-service");
const place=places.find(p=>p.id==="GB:emergency-alerts");
const url="https://www.gov.uk/alerts/current-alerts";
const wrap=(content,heading="Current alerts",canonical=url)=>`<!doctype html><html><head><meta property="og:url" content="${canonical}"></head><body><main id="main-content"><div class="govuk-grid-row"><div class="govuk-grid-column-two-thirds"><h1>${heading}</h1><div class="govuk-inset-text">Emergency Alerts can be written in English or Welsh</div></div></div><div class="govuk-grid-row"><div class="govuk-grid-column-two-thirds">${content}</div><div class="govuk-grid-column-one-third">Related content</div></div></main><footer><a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a></footer></body></html>`;
const card=(content)=>`<div class="govuk-grid-row"><div class="govuk-grid-column-full"><div class="alerts-icon__container">${content}</div></div></div>`;
const noAlerts=wrap('<p class="govuk-body">There are no current alerts.</p>');
const single=(area="Example Borough",stamp="2026-12-22T08:15:00+00:00")=>card(`<h2 class="alerts-alert__title">Emergency Alert</h2><p class="govuk-body">Synthetic warning. Do not use as actual advice.</p><p class="govuk-body">Sent by the UK government <time datetime="${stamp}">08:15</time></p><p class="govuk-body">This alert was sent to ${area}.</p><p class="govuk-body">Surrounding areas might also have received the alert.</p>`);
const multiple=(area,slug)=>card(`<h2 class="alerts-alert__title"><span class="govuk-visually-hidden">Emergency alert sent to </span>${area}</h2><p class="govuk-body truncated-text">Synthetic text</p><a href="/alerts/${slug}">More information about this alert <span class="govuk-visually-hidden">to ${area}</span></a>`);
const hr='<hr class="govuk-section-break">';
const active=wrap(hr+single()+hr);
const two=wrap(hr+multiple("Example East","22-dec-2026")+hr+multiple("Example West","21-dec-2026-2")+hr);
test("GOV.UK publisher current list explicit empty is scoped neutral advisory, not all-clear",async()=>{
 const parsed=parseFeed(feed,noAlerts,now);
 assert.equal(parsed.indicator,"advisory");assert.equal(parsed.bulletins.length,0);
 assert.match(parsed.advisory,/no current emergency phone alerts.*not all hazards or local emergencies/i);
 assert.equal(parsed.validUntil,"2026-12-22T12:20:00.000Z");
 assert.equal(feed.kind,"company");assert.equal(feed.role,"service");assert.deepEqual(feed.countries,["GB"]);
 assert.match(feed.licence,/Open Government Licence v3.0/);assert.equal(place.status,url);
 const row=snapshot({places:[place],checks:[{source:feed,data:parsed,ok:true,success:now,attempted:now}],now}).rows[0];
 assert.equal(row.level,-3);assert.equal(row.use,"unknown");assert.equal(row.source,feed.name);
 assert.match(row.sources[0].attribution,/GOV.UK Emergency Alerts Service.*Open Government Licence v3.0/);
 assert.match(row.sources[0].scope,/other hazards/);assert.equal(row.sources[0].feedUrl,url);
});
test("one extended alert preserves exact publisher area and sent clock; multiple cards preserve exact scoped canonical start day and link",()=>{
 const one=parseFeed(feed,active,now);
 assert.equal(one.bulletins.length,1);assert.match(one.bulletins[0].detail,/Example Borough.*Sent 2026-12-22 08:15 UTC/);
 assert.equal(one.bulletins[0].url,url);
 const many=parseFeed(feed,two,now);
 assert.equal(many.bulletins.length,2);
 assert.match(many.bulletins[0].detail,/Example East.*22 December 2026/);
 assert.match(many.bulletins[1].detail,/Example West.*21 December 2026/);
 assert.equal(many.bulletins[1].url,"https://www.gov.uk/alerts/21-dec-2026-2");
 assert.match(many.advisory,/does not establish whether your area is affected or rule out other hazards/);
 const row=snapshot({places:[place],checks:[{source:feed,data:many,ok:true,success:now,attempted:now}],now}).rows[0];
 assert.equal(row.level,-3);assert.equal(row.use,"unknown");assert.deepEqual(row.sources[0].bulletins,many.bulletins);assert.equal(row.news.length,0);
});
test("past alerts, invalid, contradictory and changed page structure all fail closed",()=>{
 for(const raw of [wrap("", "Past alerts", "https://www.gov.uk/alerts/past-alerts"),wrap(""),"<html>Oops</html>",wrap("<p>Sorry, temporarily unavailable</p>"),wrap(hr+single("", "2026-12-23T08:15:00Z")+hr),wrap(hr+multiple("Example","32-dec-2026")+hr),wrap(hr+multiple("Example","23-dec-2026")+hr),wrap(hr+multiple("Example","operator-testing")+hr),wrap(hr+multiple("Example","22-dec-2026")+hr+"<p>There are no current alerts.</p>"),noAlerts.replace("Open Government Licence v3.0","other"),wrap(active,"Current alerts","https://other.invalid/")]) assert.throws(()=>parseFeed(feed,raw,now));
});
test("official failed or expired read never persists active alert as current; publisher value survives actual collector",async()=>{
 const db=localDB(":memory:");
 const parsed=parseFeed(feed,active,now);
 try {
  const first=await collect(db,{}, {now,places:[place],feeds:[feed],read:async()=>parsed});
  assert.equal(first.rows[0].level,-3);assert.equal(first.rows[0].sources[0].bulletins.length,1);
  assert.equal(sourceState(first.rows[0].sources[0],now),"read");
  assert.equal(sourceState(first.rows[0].sources[0],now+20*60000),"stale");
  const [stale]=await poll(db,[feed],now+21*60000,async()=>{throw Error("not due");},0);
  assert.equal(stale.ok,false);
  const later=await collect(db,{}, {now:now+30*60000,places:[place],feeds:[feed],read:async()=>{throw Error("unavailable");}});
  assert.equal(later.rows[0].sources[0].ok,false);
  assert.ok(!later.rows[0].sources[0].bulletins?.length);assert.notEqual(later.rows[0].level,0);
 } finally {db.close();}
 await assert.rejects(()=>readFeed(feed,async()=>new Response("error",{status:503})),/503/);
});
test("independent current news remains attributed, while official alert evidence remains separate",()=>{
 const news=feeds.find(s=>s.id==="bbc");
 const item={title:"Synthetic independent alert-service report",date:new Date(now-60000).toISOString(),url:"https://example.invalid/independent"};
 const data=parseFeed(feed,active,now);
 const row=snapshot({
  now,places:[place],
  checks:[{source:feed,data,ok:true,attempted:now,success:now},{source:news,data:{items:[item]},ok:true,attempted:now,success:now}],
  signals:[{source:news,item,success:now,report:{organisation:place.id,kind:"outage"},independentNews:true}]
 }).rows[0];
 assert.equal(row.level,1);assert.equal(row.currentIndependentOutageReport,true);assert.equal(row.source,news.name);
 assert.equal(row.news[0].url,item.url);
 const official=row.sources.find(s=>s.name===feed.name);
 assert.equal(official.indicator,"advisory");
 assert.deepEqual(official.bulletins,data.bulletins);assert.match(official.advisoryText,/current public emergency phone alert/);
});

test("current list honours real publisher shared-cache lifetime instead of stale-if-error",()=>{
 const headers=(age,extra={})=>new Headers({"cache-control":"max-age=1, s-maxage=1800, stale-while-revalidate=60, stale-if-error=1800","age":String(age),date:new Date(now).toUTCString(),...extra});
 assert.equal(govukCacheValidity(headers(1305),now),"2026-12-22T12:08:15.000Z");
 assert.equal(govukCacheValidity(headers(0),now),"2026-12-22T12:20:00.000Z");
 const uncached=headers(0);uncached.delete("age");
 assert.equal(govukCacheValidity(uncached,now),"2026-12-22T12:20:00.000Z");
 uncached.delete("date");assert.throws(()=>govukCacheValidity(uncached,now));
 for(const h of [headers(1800),headers(1900),headers("bad"),headers(0,{warning:"110 - Response is stale"}),headers(0,{date:new Date(now-1800001).toUTCString()})])assert.throws(()=>govukCacheValidity(h,now));
});
test("explicit publisher public test wording is carried separately from emergency advice",()=>{
 const parsed=parseFeed(feed,active.replace("Synthetic warning. Do not use as actual advice.","This is a test of Emergency Alerts. You do not need to take any action."),now);
 assert.equal(parsed.bulletins[0].emergencyAlert.testNotice,true);
 const row=snapshot({places:[place],checks:[{source:feed,data:parsed,ok:true,success:now}],now}).rows[0];
 assert.equal(row.sources[0].bulletins[0].emergencyAlert.testNotice,true);
 assert.equal(parseFeed(feed,active.replace("Synthetic warning. Do not use as actual advice.","This is not a test."),now).bulletins[0].emergencyAlert.testNotice,false);
});
