import test from "node:test";
import assert from "node:assert/strict";
import { parseFsa,parseFsanz,parseNesoResource,parseNesoCsv,makeUsefulTodayReader } from "../server/useful-today.mjs";
import { api } from "../server/api.mjs";
const now=Date.parse("2026-12-22T10:15:00Z");
const status="http://data.food.gov.uk/codes/alerts/def/status/published";
const r=(id="FSA-AA-62-2026",modified="2026-12-17T19:26:36.667Z")=>({
 notation:id,created:"2026-12-17",modified,status:{"@id":status},title:"Sample product recall",
 alertURL:"https://alerts.food.gov.uk/news-alerts/alert/"+id,country:[{"@id":"http://example/GB-ENG"}]
});
const fsa=(...items)=>({meta:{publisher:"Food Standards Agency",license:"http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"},items});
test("FSA retains dated specific distribution, source and action, never declares stock or all-clear",()=>{
 const cards=parseFsa(fsa(r(),{...r("FSA-AA-61-2026"),country:undefined}),now);
 assert.equal(cards.length,2);assert.equal(cards[0].scope,"England");
 assert.match(cards[1].scope,/not specified/);assert.match(cards[0].action,/official notice/);
 assert.equal(cards[0].updated,"2026-12-17T19:26:36.667Z");
});
test("FSA rejects invalid licence, future date and untrusted links; skips old cards and superseded or unpublished notices",()=>{
 assert.throws(()=>parseFsa({...fsa(r()),meta:{publisher:"Food Standards Agency"}},now));
 assert.throws(()=>parseFsa(fsa(r("FSA-AA-62-2026","2026-12-23T00:00:00Z")),now));
 assert.throws(()=>parseFsa(fsa({...r(),alertURL:"https://example.com/"}),now));
 assert.deepEqual(parseFsa(fsa({...r(),created:"2026-12-01",modified:"2026-12-03T00:00:00Z"}),now),[]);
 const update=r("FSA-AA-62-2026-update-1","2026-12-18T10:00:00Z");
 assert.equal(parseFsa(fsa(r(),update),now)[0].id,update.notation);
 assert.deepEqual(parseFsa(fsa(r(),{...update,status:{"@id":"archived"}}),now),[]);
});
const au=(date="19 December 2026", location="NSW",title="Sample product")=>`<article class="recall-card"><h3 class="recall-card__title"><a href="/food-recalls/recall-alert/sample-product">${title}</a></h3><span class="recall-card__date">${date}</span><span class="recall-card__location-pill">${location}</span><span class="recall-card__type-label">Labelling</span><p>Manufacturer narrative not ingested</p></article>`;
const auList=(card=au(),count=1)=>`<div class="view-food-recall"><div class="view-header">Showing 1–${count} of 226</div>${card}</div>`;
test("FSANZ is dated and location specific, Australian calendar, selected publisher facts only",()=>{
 const a=parseFsanz(auList(),now)[0];
 assert.equal(a.scope,"NSW");assert.equal(a.listedDate,"2026-12-19");assert.equal(a.source,"fsanz");
 assert(!JSON.stringify(a).includes("Manufacturer narrative"));
 assert.equal(parseFsanz(auList(au("22 December 2026","National")),Date.parse("2026-12-21T23:00:00Z"))[0].scope,"Australia (national)");
 assert.deepEqual(parseFsanz(auList(au("10 December 2026")),now),[]);
 assert.throws(()=>parseFsanz(auList(au("23 December 2026")),now));
 assert.throws(()=>parseFsanz(auList(au("19 December 2026","Worldwide")),now));
 assert.throws(()=>parseFsanz(auList(au(),2),now));
 assert.throws(()=>parseFsanz(auList(au("31 February 2026")),now));
});
const resource=(date="20261222",clock="0900")=>({success:true,result:{
 id:"aec5601a-7f3e-4c4c-bf56-d8e4184d3c5b",format:"CSV",name:"Day Ahead National Demand Forecast",
 last_modified:date.slice(0,4)+"-"+date.slice(4,6)+"-"+date.slice(6)+"T09:00:03.036182",
 url:"https://api.neso.energy/dataset/8fbc8a09-06af-4c90-886f-d3025d38a349/resource/aec5601a-7f3e-4c4c-bf56-d8e4184d3c5b/download/"+date+clock+"_dayahead_forecast.csv"
}});
const csv=(target="20261223")=>`DAYSAHEAD,TARGETDATE,FORECASTDEMAND,CARDINALPOINT,CP_TYPE,CP_ST_TIME,CP_END_TIME,F_Point
1,${target},26100,4C,F,0,0,
1,${target},21953,1B,T,430,730,Om
1,${target},32770,2A,P,830,1200,DM
1,${target},30605,3B,T,1330,1630,Dm
1,${target},35387,DP,P,1700,1800,EM
`;
test("NESO verified resource, target-date scoped forecast windows in UTC; no retail price inference",()=>{
 const meta=parseNesoResource(resource(),now);
 const card=parseNesoCsv(csv(),meta,now)[0];
 assert.equal(card.targetDate,"2026-12-23");assert.equal(card.peak.mw,35387);
 assert.equal(card.peak.startUtc,"2026-12-23T17:00:00.000Z");assert.equal(card.trough.startUtc,"2026-12-23T04:30:00.000Z");
 assert.match(card.action,/not your price/);
 assert.equal(parseNesoCsv(csv("20261222"),parseNesoResource(resource("20261221"),now),now)[0].targetDate,"2026-12-22");
 const summer=Date.parse("2026-07-01T10:00:00Z");
 assert.equal(parseNesoCsv(csv("20260702"),parseNesoResource(resource("20260701"),summer),summer)[0].peak.startUtc,"2026-07-02T17:00:00.000Z");
});
test("NESO fails closed on stale publication, stale/future targets, missing points and malformed window",()=>{
 assert.throws(()=>parseNesoResource(resource("20261220"),now));
 assert.throws(()=>parseNesoResource(resource("20261222","2300"),now));
 assert.throws(()=>parseNesoResource({...resource(),result:{...resource().result,url:"https://example.com/file.csv"}},now));
 const m=parseNesoResource(resource(),now);
 for(const bad of [csv("20261221"),csv("20261224"),csv().replace(",EM",",XX"),csv().replace(",1700,1800,",",1800,1700,"),csv().replace("FORECASTDEMAND","DEMAND")]) assert.throws(()=>parseNesoCsv(bad,m,now));
});
test("reader caches and deduplicates, bounds GETs, rejects expired data on failure, isolates country coverage",async()=>{
 let time=now,calls=[],failed=false;
 const get=async(url,opts)=>{
  calls.push(url);assert.equal(opts.redirect,url.includes("dayahead_forecast.csv")?"manual":"error");assert(opts.signal);
  if(failed)return new Response("fail",{status:503});
  if(url.includes("food-alerts"))return Response.json(fsa(r()));
  if(url.includes("foodstandards.gov.au"))return new Response(auList());
  if(url.includes("resource_show"))return Response.json(resource());
  if(url.includes("dayahead_forecast.csv"))return new Response(csv());
  assert.fail("Unexpected URL: "+url);
 };
 const read=makeUsefulTodayReader(get,()=>time);
 const [gb1,gb2]=await Promise.all([read("GB"),read("GB")]);
 assert.equal(calls.length,3);assert.equal(gb1.cards.length,2);assert.deepEqual(gb1,gb2);
 const auResult=await read("AU");assert.equal(calls.length,4);
 assert.deepEqual(auResult.cards.map(c=>c.source),["fsanz"]);assert.equal(auResult.sources.length,1);
 const za=await read("ZA");assert.equal(za.cards.length,0);assert.equal(za.sources.length,0);assert.equal(calls.length,4);
 time+=31*60_000;failed=true;
 const stale=await read("GB");assert.equal(stale.cards.length,0);assert(stale.sources.every(s=>s.state==="unavailable"));
 const before=calls.length;await read("GB");assert.equal(calls.length,before);
});
test("oversized and partial publishers fail closed",async()=>{
 const read=makeUsefulTodayReader(async()=>new Response("x".repeat(257_000)),()=>now);
 const a=await read("AU");assert.equal(a.cards.length,0);assert.equal(a.sources[0].state,"unavailable");
});
test("public API route needs no DB/credentials and rejects unrecognised countries",async()=>{
 const a=await api(new Request("https://clear-skies.example/api/useful-today?country=ZA"),null);
 assert.equal(a.status,200);assert.equal(a.headers.get("Cache-Control"),"no-store");
 const data=await a.json();assert.equal(data.country,"ZA");assert.equal(data.cards.length,0);
 assert.equal((await api(new Request("https://clear-skies.example/api/useful-today?country=XX"),null)).status,400);
});

test("NESO accepts only one matching publisher R2 redirect, fails closed otherwise",async()=>{
 const correct="https://83025b28472d6aa2bf5ae59f3724aa78.eu.r2.cloudflarestorage.com/dx-national-grid/national-grid/resources/aec5601a-7f3e-4c4c-bf56-d8e4184d3c5b/202612220900_dayahead_forecast.csv?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=test";
 for (const [redirect,valid,secondRedirect] of [[correct,true,false],["https://example.com/other.csv",false,false],[correct.replace("202612220900","202612210900"),false,false],[correct,false,true]]) {
  let hops=0;
  const read=makeUsefulTodayReader(async(url,opts)=>{
   if(url.includes("food-alerts"))return Response.json(fsa());
   if(url.includes("resource_show"))return Response.json(resource());
   if(url.startsWith("https://api.neso.energy/dataset/")){assert.equal(opts.redirect,"manual");return new Response(null,{status:302,headers:{Location:redirect}});}
   hops++;assert.equal(opts.redirect,"error");assert.equal(url,correct);
   return secondRedirect?new Response(null,{status:302,headers:{Location:"https://example.com/"}}):new Response(csv());
  },()=>now);
  const result=await read("GB");
  assert.equal(result.sources.find(s=>s.id==="neso").state,valid?"checked":"unavailable");
  assert.equal(result.cards.length,valid?1:0);
  assert.equal(hops,redirect===correct?1:0);
  assert(!JSON.stringify(result).includes("Signature"));
 }
});
