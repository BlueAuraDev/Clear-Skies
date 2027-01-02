import test from "node:test";
import assert from "node:assert/strict";
import * as clarity from "../src/source-clarity.ts";
const {sourceStatusLabel,sourceCheckTimes,primaryEvidenceSources}=clarity;
import * as types from "../src/types.ts";
const {statusName}=types;
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {transformWithEsbuild} from "vite";
import {morningBriefing} from "../src/morning-briefing.ts";
import {currentServiceRow,savedPlacesStatus} from "../shared/incidents.mjs";
import {personalProviderCandidates,recommend,addConfirmedPins} from "../shared/onboarding.mjs";
import places from "../shared/places.json" with {type:"json"};
const now=Date.parse("2026-12-22T10:00:00Z"), at=m=>new Date(now-m*60000).toISOString();
const source=(extra={})=>({name:"Official fixture",kind:"status",role:"service",indicator:"none",ok:true,checkedAt:at(5),attemptedAt:at(5),readState:"read",freshForMinutes:40,url:"https://example.invalid/official",...extra});
const row=(p,s=source(),extra={})=>({id:p.id,level:0,partial:false,source:s.name,evidence:s.url,checkedAt:s.checkedAt,summary:"Synthetic status",action:"Check the provider",use:"yes",confidence:"Stated by the service",news:[],sources:[s],...extra});
const p=id=>places.find(x=>x.id===id);
test("semantic labels distinguish actual issue, unconfirmed report, security and coverage unknown without colour",()=>{
 const labels=[0,1,2,3,4,-1,-2,-3,-4].map(level=>sourceStatusLabel(row(p("AU:commbank"),source(),{level})));
 assert.equal(new Set(labels).size,labels.length);
 assert.match(labels[0],/no current problems/);assert.match(labels[1],/not confirmed/);assert.match(labels[2],/service change/);
 assert.match(labels[3],/security issue/);assert.match(labels[4],/customer data may be affected/);assert.match(labels[5],/incomplete/);
 assert.match(statusName(4),/Worth checking/);assert.match(statusName(-1),/unconfirmed/);
 assert.match(sourceStatusLabel(row(p("AU:commbank"),source({indicator:"maintenance"}),{level:2})),/lists maintenance/);
 const r=currentServiceRow(row(p("AU:commbank"),source({checkedAt:at(45)})),now,true);
 assert.equal(r.level,-1);assert.equal(savedPlacesStatus([p("AU:commbank")],new Map([[r.id,r]]),[]).tone,"neutral");
});
test("same-source attempt and last success remain separate on failure, and news cannot replace official recency",()=>{
 const failed=source({ok:false,readState:"unavailable",attemptedAt:at(2),checkedAt:at(25)});
 assert.deepEqual(sourceCheckTimes(failed),{latestAttempt:at(2),lastSuccess:at(25),same:false,outcome:"Unsuccessful or unavailable"});
 assert.deepEqual(sourceCheckTimes(source()),{latestAttempt:at(5),lastSuccess:at(5),same:true,outcome:"Succeeded"});
 assert.deepEqual(sourceCheckTimes(source({attemptedAt:null,checkedAt:null})),{latestAttempt:null,lastSuccess:null,same:false,outcome:"Not recorded"});
 assert.deepEqual(sourceCheckTimes(source({attemptedAt:at(2),checkedAt:null,ok:false,readState:"unavailable"})),{latestAttempt:at(2),lastSuccess:null,same:false,outcome:"Unsuccessful or unavailable"});
 const news=source({name:"Independent news",kind:"news",role:"fallback",checkedAt:at(1),attemptedAt:at(1)});
 const selected=primaryEvidenceSources(row(p("AU:commbank"),failed,{sources:[news,failed]}));
 assert.deepEqual(selected.map(s=>s.name),["Official fixture","Independent news"]);assert.equal(sourceCheckTimes(selected[0]).lastSuccess,at(25));
});
test("morning relevant actions outrank national preparation, other region alone cannot trigger personal headline",()=>{
 const national=p("AU:auspost"),local=p("AU:energex"),other=p("AU:ptv");
 const nr=row(national,source({indicator:"maintenance",impactGeography:{country:"AU",nationwide:true}}),{level:2,use:"partly"});
 const lr=row(local,source({indicator:"major"}),{level:2,use:"no"});
 const or=row(other,source({indicator:"major"}),{level:2,use:"partly"});
 const input={country:"AU",selectedRegion:"QLD",region:[national,local,other],saved:[],rows:new Map([nr,lr,or].map(r=>[r.id,r])),now,collectedAt:at(1),online:true};
 const b=morningBriefing(input);
 assert.equal(b.relevantTotal,2);
 assert.equal(b.relevantGroups[0].key,"act");assert.deepEqual(b.relevantGroups[0].items.map(i=>i.providerId),[local.id]);
 assert.deepEqual(b.relevantGroups[1].items.map(i=>i.providerId),[national.id]);
 assert.equal(b.sections.find(s=>s.key==="other").total,1);
 const outside=morningBriefing({...input,region:[other],rows:new Map([[or.id,or]])});
 assert.equal(outside.total,1);assert.equal(outside.relevantTotal,0);
 const old=morningBriefing({...input,saved:[local],collectedAt:at(25)});assert.equal(old.fresh,false);assert.equal(old.incomplete,1);
});
test("personal provider choices are exact-country, visible directory entries and explicit only",()=>{
 const candidates=personalProviderCandidates("AU",places,["AU:nab"]);
 assert(candidates.some(c=>c.id==="AU:commbank"));assert(!candidates.some(c=>c.id==="AU:nab"));
 assert(candidates.every(c=>c.id.startsWith("AU:")));
 const essentials=recommend("AU","QLD",[],places);
 const all=[...essentials,...candidates];
 assert.deepEqual(addConfirmedPins([],[],all,"AU",places),[]);
 assert.deepEqual(addConfirmedPins([],["AU:commbank","GB:tfl","AU:nab"],all,"AU",places),["AU:commbank"]);
 assert.deepEqual(personalProviderCandidates("invalid",places),[]);
});

test("actual provider timestamp component renders failed attempt and previous success together",async()=>{
 const file=new URL("../src/ProviderCheckSummary.tsx",import.meta.url);
 const compiled=await transformWithEsbuild(await readFile(file,"utf8"),file.pathname,{loader:"tsx",format:"cjs",jsx:"automatic"});
 const mod={exports:{}},req=createRequire(import.meta.url);
 new Function("module","exports","require",compiled.code)(mod,mod.exports,id=>id==="./types"?types:id==="./source-clarity"?clarity:req(id));
 const failed=source({ok:false,readState:"unavailable",attemptedAt:at(2),checkedAt:at(25)});
 const html=renderToStaticMarkup(createElement(mod.exports.ProviderCheckSummary,{row:row(p("AU:commbank"),failed),place:p("AU:commbank"),now}));
 assert.match(html,/Latest attempt:/);assert.match(html,/Unsuccessful or unavailable/);assert.match(html,/Last successful check:/);assert.match(html,/Official fixture/);
 const advisory=source({indicator:"advisory",name:"Local official notices"});
 assert.equal(primaryEvidenceSources(row(p("AU:commbank"),advisory,{level:-3}))[0].name,"Local official notices");
 const news=source({name:"Independent fixture news",kind:"news",role:"fallback",indicator:undefined,url:"https://example.invalid/news"});
 const disagreement=row(p("AU:commbank"),news,{level:1,currentIndependentOutageReport:true,news:[{source:news.name,url:news.url}],sources:[news,source()]});
 const conflictHtml=renderToStaticMarkup(createElement(mod.exports.ProviderCheckSummary,{row:disagreement,place:p("AU:commbank"),now}));
 assert.match(conflictHtml,/Sources disagree/);assert.match(conflictHtml,/has not confirmed/);
 const delayedHtml=renderToStaticMarkup(createElement(mod.exports.ProviderCheckSummary,{row:disagreement,place:p("AU:commbank"),now,collectionCurrent:false}));
 assert.match(delayedHtml,/Forecast collection delayed or unavailable/);assert.match(delayedHtml,/Last recorded result/);assert.match(delayedHtml,/Last recorded source difference/);
});
test("actual semantic palette pairs have readable text contrast",async()=>{
 const css=await readFile(new URL("../src/redesign.css",import.meta.url),"utf8");
 function luminance(hex){
  const c=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  return .2126*c[0]+.7152*c[1]+.0722*c[2];
 }
 const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
 const palette=css.slice(css.indexOf("/* Semantic status colours"));
 const pairs=[...palette.matchAll(/background:(#[0-9a-f]{6});color:(#[0-9a-f]{6})/g)].slice(0,7);
 assert.equal(pairs.length,7);
 for(const m of pairs)assert(ratio(m[1],m[2])>=4.5,m[0]);
});
