import test from "node:test";
import assert from "node:assert/strict";
import {countryLevel,currentServiceRow,forecastIsCurrent,savedPlacesStatus,reportEvidenceLabel} from "../shared/incidents.mjs";
const now=Date.parse("2026-12-22T10:00:00Z"), at=mins=>new Date(now-mins*60000).toISOString();
const p={id:"AU:commbank"}, source=(mins=8,extra={})=>({name:"Official bank status",kind:"status",role:"service",indicator:"none",ok:true,readState:"read",checkedAt:at(mins),freshForMinutes:40,url:"https://example.org/status",...extra});
const clear=(s=source(),extra={})=>({id:p.id,level:0,partial:false,reviewPending:false,source:s.name,evidence:s.url,checkedAt:s.checkedAt,summary:"Official feed lists no current problems",action:"Read source",use:"yes",confidence:"Stated by service",news:[],sources:[s],...extra});
const verdict=r=>savedPlacesStatus([p],new Map([[p.id,r]]),[]);
test("information-only timestamps never imply current report evidence",()=>{
 const failed=source(0,{role:"publisher",kind:"news",ok:false,readState:"unavailable",checkedAt:null,attemptedAt:at(0)});
 const info=clear(failed,{level:-4,confidence:"Sector watch",checkedAt:at(14*1440),evidence:undefined,partial:true});
 const cached=currentServiceRow(info,now,true);
 assert.equal(cached.checkedAt,info.checkedAt);
 assert.equal(reportEvidenceLabel(cached),"Last recorded check");
 for(const confidence of ["Information only","Historical report","Official service page"]){
  const page=currentServiceRow(clear(source(5),{level:-4,confidence}),now,true);
  assert.equal(reportEvidenceLabel(page),"Last recorded check");
 }
});
test("current complete verified status may show green; pending matching news must not",()=>{
 const pending=clear(source(),{reviewPending:true,partial:false});
 const r=currentServiceRow(pending,now,forecastIsCurrent(at(8),now));
 assert.equal(r.level,-1);assert.equal(r.partial,true);assert.equal(countryLevel(r),-1);assert.equal(countryLevel(pending),-1);assert.equal(verdict(r).tone,"neutral");assert.equal(verdict(pending).tone,"neutral");
 assert.match(r.summary,/awaiting verification/);assert.equal(r.sources[0].indicator,"none");
 const marker=clear(source(),{sources:[source(),{...source(),kind:"news",matchingNewsPending:true}]});assert.equal(verdict(currentServiceRow(marker,now,true)).tone,"neutral");
 assert.equal(verdict(currentServiceRow(clear(),now,true)).tone,"green");
});
test("25 minute collection prevents green even with a fresh previously clear source",()=>{
 const fresh=forecastIsCurrent(at(8),now);assert.equal(fresh,true);assert.equal(forecastIsCurrent(at(20),now),false);assert.equal(forecastIsCurrent(at(25),now),false);assert.equal(forecastIsCurrent(at(8),now,false),false);
 const r=currentServiceRow(clear(source(25)),now,forecastIsCurrent(at(25),now));assert.equal(r.level,-1);assert.equal(countryLevel(r),-1);assert.equal(verdict(r).tone,"neutral");assert.match(r.summary,/collection is delayed/);
 assert.equal(r.sources[0].checkedAt,at(25));
});
test("8 minute collection with 45 minute source and 40 minute expiry cannot be green",()=>{
 const r=currentServiceRow(clear(source(45)),now,forecastIsCurrent(at(8),now));assert.equal(r.level,-1);assert.equal(r.partial,true);assert.equal(countryLevel(r),-1);assert.equal(verdict(r).tone,"neutral");assert.equal(r.sources[0].checkedAt,at(45));
 assert.equal(verdict(currentServiceRow(clear(source(10,{readState:"unavailable"})),now,true)).tone,"neutral");
 assert.equal(verdict(currentServiceRow(clear(source(10),{partial:true}),now,true)).tone,"neutral");
});
test("pending or delayed information does not erase a still-current confirmed impact; expired impact remains dated not current",()=>{
 const s=source(10,{indicator:"major"});const impact=clear(s,{level:2,reviewPending:true,use:"partly",summary:"Provider reports service change"});
 const active=currentServiceRow(impact,now,true);assert.equal(active.level,2);assert.equal(verdict(active).tone,"red");
 const delayed=currentServiceRow(impact,now,false);assert.equal(delayed.level,2);assert.equal(delayed.partial,true);assert.match(delayed.summary,/collection is delayed/);assert.equal(delayed.evidence,s.url);
 const expired=currentServiceRow(clear(source(45,{indicator:"major"}),{level:2,summary:"Provider reports service change"}),now,true);assert.equal(expired.level,-1);assert.match(expired.summary,/Last reported: Provider reports service change/);assert.equal(expired.evidence,s.url);
});

test("expired confirmed interruption is labelled last reported evidence, never current",()=>{
 const expired=currentServiceRow(clear(source(45,{indicator:"major"}),{level:2,summary:"Provider reports service change"}),now,forecastIsCurrent(at(8),now));
 assert.equal(expired.level,-1);assert.equal(reportEvidenceLabel(expired),"Last reported evidence");assert.equal(expired.checkedAt,at(45));assert.match(expired.summary,/Last reported/);
 const fresh=currentServiceRow(clear(source(8,{indicator:"major"}),{level:2,summary:"Provider reports service change"}),now,true);
 assert.equal(fresh.level,2);assert.equal(reportEvidenceLabel(fresh),"Current report evidence");
 const unconfirmed=currentServiceRow(clear(source(45)),now,true);assert.equal(reportEvidenceLabel(unconfirmed),"Last completed source check");
});
