import {test} from "node:test";
import assert from "node:assert/strict";
import {recommend,recommendedEssentialIds,addConfirmedPins,initialSetup,saveSetup,readSetup} from "../shared/onboarding.mjs";
import * as clarity from "../src/source-clarity.ts";
import {readFile} from "node:fs/promises";
import {transformWithEsbuild} from "vite";
const implementation=new URL("../src/recommendation-coverage.ts",import.meta.url);
const compiled=await transformWithEsbuild(await readFile(implementation,"utf8"),implementation.pathname,{loader:"ts",format:"cjs"});
const mod={exports:{}};
new Function("module","exports","require",compiled.code)(mod,mod.exports,id=>{if(id==="./source-clarity")return clarity;throw Error(id);});
const {recommendationCoverage}=mod.exports;
import places from "../shared/places.json" with {type:"json"};
test("standard recommendations are country scoped, safe publisher listings; regional suppliers require a separate choice",()=>{
 for(const [country,region,expected] of [
  ["GB","LON",["GB:emergency-alerts","GB:met-weather","GB:fsa","GB:ea-floods","GB:tfl"]],
  ["AU","QLD",["AU:bom","AU:nema","AU:fsanz","AU:qld-disaster","AU:qfes"]],
  ["ZA","WCCT",["ZA:ndmc","ZA:saws","ZA:gov-za","ZA:eskom","ZA:za-council-cape-town"]]
 ]) {
  const options=recommend(country,region,[],places);
  const ids=recommendedEssentialIds(options);
  for(const id of expected)assert(ids.includes(id),id);
  assert(ids.every(id=>places.some(p=>p.id===id&&p.country===country)));
  assert(ids.every(id=>!options.find(p=>p.id===id)?.optionalProvider));
  assert.equal(new Set(ids).size,ids.length);
  assert.equal(recommendedEssentialIds(options,ids).length,0);
 }
 const gb=recommend("GB","LON",[],places);
 const water=gb.find(c=>c.id==="GB:thames-water");
 assert(water.optionalProvider);assert.match(water.why,/supply areas vary/);assert.equal(water.coverage,"News only");
 assert(!recommendedEssentialIds(gb).includes(water.id));
 assert(!recommend("GB","SCT",[],places).some(c=>c.id==="GB:thames-water"||c.id==="GB:fsa"));
 assert(!recommendedEssentialIds(recommend("ZA","WCCT",[],places)).includes("ZA:cape-town-water"));
});
test("review and skipping cannot save selections; explicit save preserves prior countries and de-duplicates",()=>{
 const options=recommend("GB","LON",[],places);
 const existing=["AU:bom","ZA:eskom","GB:met-weather"];
 const selection=recommendedEssentialIds(options,existing);
 assert.deepEqual(addConfirmedPins(existing,[],options,"GB",places),existing);
 assert(!selection.includes("GB:met-weather"));assert(!selection.includes("GB:thames-water"));
 const after=addConfirmedPins(existing,[...selection,"GB:thames-water","AU:fsanz",...selection],options,"GB",places);
 assert(after.includes("GB:thames-water"));assert(!after.includes("AU:fsanz"));
 assert.equal(after.length,new Set(after).size);assert.deepEqual(after.slice(0,3),existing);
 const prefs=saveSetup(initialSetup(null,null,"AU"),{country:"GB",savedCountries:["AU","ZA","GB"],region:"LON",selectedInterests:[]});
 assert.deepEqual(readSetup(JSON.stringify(prefs),"GB"),prefs);
});
test("source coverage distinguishes news only, official notices, incomplete and real status checks",()=>{
 const now=Date.parse("2026-12-22T12:00:00Z"), at=new Date(now-60_000).toISOString();
 const source=(extra={})=>({kind:"status",checkedAt:at,ok:true,indicator:"none",...extra});
 assert.match(recommendationCoverage("News only"),/no verified live status/);
 assert.match(recommendationCoverage("Company news"),/no official source check confirmed/);
 assert.match(recommendationCoverage("Company news",{sources:[source({kind:"company",pageRead:true})]},now),/not a live availability check/);
 assert.match(recommendationCoverage("Service feed and news",{sources:[source({ok:false,readState:"unavailable"}),source({kind:"company"})]},now),/current status check unconfirmed/);
 assert.match(recommendationCoverage("Service feed and news",{sources:[source()]},now),/recently read/);
 assert.match(recommendationCoverage("Service feed and news",{sources:[source({checkedAt:new Date(now-70*60000).toISOString()})]},now),/unconfirmed/);
});
