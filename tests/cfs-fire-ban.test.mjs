import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed, readFeed } from "../server/feed.mjs";
import { snapshot } from "../server/forecast.mjs";
import { collect,poll } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import { sourceState } from "../src/source-clarity.ts";
import {cfsPage,cfsFeed,cfsTitle} from "../server/cfs-fire-ban.mjs";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};
const feed=feeds.find(x=>x.id==="AU:sa-cfs-service"),place=places.find(x=>x.id==="AU:sa-cfs");
const now=Date.parse("2026-12-22T12:31:57Z");
const districts=["Adelaide Metropolitan","Mount Lofty Ranges","Kangaroo Island","Mid North","Yorke Peninsula","Murraylands","Riverland","Upper South East","Lower South East","Flinders","North East Pastoral","Eastern Eyre Peninsula","North West Pastoral","Lower Eyre Peninsula","West Coast"];
const period=(index=1,start="2026-12-22T00:00:00+10:30",end="2026-12-23T00:00:00+10:30",rating="Moderate",ban="false")=>{
 const utc=s=>new Date(s).toISOString().replace(".000","");
 return `<forecast-period index="${index}" start-time-local="${start}" end-time-local="${end}" start-time-utc="${utc(start)}" end-time-utc="${utc(end)}"><text type="fire_danger">${rating}</text><text type="fire_ban">${ban}</text><text type="fbi">99999</text><text type="address">PRIVATE_ADDRESS</text><point>PRECISE_COORDINATE</point></forecast-period>`;
};
const area=(d,i,options={})=>`<area description="${d}" type="fire-district" districtID="${i+1}"><guid>districtID${i+1}</guid>${options.current??period(1,undefined,undefined,[4,11,13].includes(i)?"Catastrophic":i===1?"Extreme":"Moderate",i===0?"false":"true")}${period(2,"2026-12-23T00:00:00+10:30","2026-12-24T00:00:00+10:30","Catastrophic","true")}</area>`;
const doc=(areas=districts.map((d,i)=>area(d,i)),issueLocal="2026-12-22T16:05:11+10:30",issueUtc="2026-12-22T05:35:11Z")=>`<?xml version="1.0" encoding="UTF-8"?><product version="1.7"><updated>2026-12-22T16:29:07+09:30</updated><ID>https://www.cfs.sa.gov.au</ID><Title>${cfsTitle}</Title><header><feedAvailable>true</feedAvailable><forecastActive>true</forecastActive></header><forecast><area aac="SA_FA001" description="South Australia" type="region" districtID="0"><forecast-period start-time-local="${issueLocal}" end-time-local="${issueLocal}" start-time-utc="${issueUtc}" end-time-utc="${issueUtc}"/></area>${areas.join("")}</forecast></product>`;
test("CFS current day only: exact named district rating and positive declared ban, no raw FBI/location/preliminary future facts",()=>{
 const data=parseFeed(feed,doc(),now);
 assert.equal(data.indicator,"advisory");assert.equal(data.bulletins.length,14);assert.equal(data.validUntil,"2026-12-22T12:51:57.000Z");
 const yorke=data.bulletins.find(b=>b.label.startsWith("Yorke Peninsula"));
 assert.match(yorke.label,/Catastrophic fire danger.*Total Fire Ban/);
 assert.match(yorke.detail,/2026-12-22.*local midnight 2026-12-23.*2026-12-22T13:30:00.000Z.*not an active bushfire warning/);
 assert.equal(yorke.url,cfsPage);
 assert.match(data.advisory,/15 South Australian fire-ban districts.*14 districts with declared Total Fire Bans.*not live emergency warnings or a safety clearance/);
 for(const s of ["99999","PRIVATE_ADDRESS","PRECISE_COORDINATE","Adelaide Metropolitan"])assert.ok(!JSON.stringify(data).includes(s));
 assert.ok(!data.bulletins.some(b=>b.label.includes("false")));
 const row=snapshot({now,places:[place],checks:[{source:feed,data,success:now,attempted:now,ok:true}]}).rows[0];
 assert.equal(row.level,-3);assert.equal(row.use,"unknown");
 assert.deepEqual(row.sources[0].bulletins,data.bulletins);assert.deepEqual(row.sources[0].cfsSchedule,data.cfsSchedule);assert.equal(row.sources[0].cfsSchedule.districts.length,14);assert.equal(row.sources[0].feedUrl,cfsFeed);
 assert.match(row.sources[0].attribution,/The Government of South Australia, SA Country Fire Service Fire Danger and Total Fire Ban Information, sourced on 22 December 2026, https:\/\/data.eso.sa.gov.au\/.*CC BY 4.0/);
});
test("all district moderate/no ban stays a neutral dated schedule, never all-clear",()=>{
 const parsed=parseFeed(feed,doc(districts.map((d,i)=>area(d,i,{current:period()}))),now);
 assert.equal(parsed.indicator,"advisory");assert.equal(parsed.bulletins.length,0);assert.match(parsed.advisory,/0 districts with declared Total Fire Bans.*not live emergency warnings or a safety clearance/);
 const row=snapshot({now,places:[place],checks:[{source:feed,data:parsed,success:now,ok:true}]}).rows[0];assert.equal(row.level,-3);assert.equal(row.use,"unknown");
});
test("wrong source, disabled, partial, unknown, stale, invalid date/offset, contradictory and expired/current index 2 fail closed",()=>{
 const raw=doc();
 const malformed=[
 raw.replace("https://www.cfs.sa.gov.au","https://example.invalid"),
 raw.replace("feedAvailable>true","feedAvailable>false"),raw.replace("forecastActive>true","forecastActive>false"),
 doc(districts.slice(1).map((d,i)=>area(d,i))),
 doc([...districts.map((d,i)=>area(d,i)),area(districts[0],0)]),
 raw.replace('type="fire_danger">Moderate','type="fire_danger">Unknown'),raw.replace('type="fire_ban">false','type="fire_ban">pending'),
 raw.replace("2026-12-22T00:00:00+10:30","2026-12-22T00:00:00+09:30"),
 raw.replace("2026-12-21T13:30:00Z","2026-12-21T13:35:00Z"),
 raw.replace("index=\"1\"","index=\"2\""),
 raw.replace("<updated>","<!DOCTYPE product><updated>"),
 doc(undefined,"2026-12-21T11:05:11+10:30","2026-12-21T00:35:11Z"),
 doc(undefined,"2026-12-23T16:05:11+10:30","2026-12-23T05:35:11Z"),
 "<product/>",
 ];
 for(const [i,data] of malformed.entries()) assert.throws(()=>parseFeed(feed,data,now),undefined,"invalid fixture "+i);
 // After local midnight, yesterday's index 2 (preliminary forecast) is not
 // authoritative current day data until publisher advances its final schedule.
 assert.throws(()=>parseFeed(feed,raw,Date.parse("2026-12-22T13:30:00Z")));
});
test("validity is bounded by local midnight; failures, expiry, source state and no raw/old record",async()=>{
 const nearMidnight=Date.parse("2026-12-22T13:29:00Z");
 const data=parseFeed(feed,doc(),nearMidnight);
 assert.equal(data.validUntil,"2026-12-22T13:30:00.000Z");
 const db=localDB(":memory:");
 try{
  const first=await collect(db,{}, {now:nearMidnight,places:[place],feeds:[feed],read:async()=>data});
  assert.equal(first.rows[0].level,-3);assert.equal(sourceState(first.rows[0].sources[0],nearMidnight),"read");
  assert.equal(sourceState(first.rows[0].sources[0],Date.parse(data.validUntil)),"stale");
  const [stale]=await poll(db,[feed],Date.parse(data.validUntil),async()=>{throw Error("not due");},0);assert.equal(stale.ok,false);
  const after=await collect(db,{}, {now:nearMidnight+30*60000,places:[place],feeds:[feed],read:async()=>{throw Error("unavailable");}});
  assert.notEqual(after.rows[0].level,0);assert.equal(after.rows[0].sources[0].ok,false);assert.ok(!after.rows[0].sources[0].bulletins?.length);assert.equal(after.rows[0].sources[0].cfsSchedule,undefined);
 }finally{db.close();}
 await assert.rejects(()=>readFeed(feed,async()=>new Response("not available",{status:503})),/503/);
});
test("paired Adelaide local/UTC validation accepts genuine standard-time day with matching region stamp",()=>{
 const winter="2026-07-22T";
 const today="2026-07-22",tomorrow="2026-07-23",dayAfter="2026-07-24";
 const d=districts.map((name,i)=>area(name,i,{current:period(1,today+"T00:00:00+09:30",tomorrow+"T00:00:00+09:30","High","false")}).replace(/<forecast-period index="2"[\s\S]*?<\/forecast-period>/,period(2,tomorrow+"T00:00:00+09:30",dayAfter+"T00:00:00+09:30")));
 const result=parseFeed(feed,doc(d,winter+"16:05:11+09:30",winter+"06:35:11Z"),Date.parse("2026-07-22T12:00:00Z"));
 assert.equal(result.bulletins.length,15);assert.match(result.advisory,/15 districts with High.*0 districts with declared Total Fire Bans/);
});
