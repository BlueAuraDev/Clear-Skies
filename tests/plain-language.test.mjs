import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {browseSelection,browseListingMatches,browseCompanyLists} from "../src/browse-selection.ts";
import {initialSetup,saveSetup} from "../shared/onboarding.mjs";
import places from "../shared/places.json" with {type:"json"};
import evidence from "../shared/company-regions.json" with {type:"json"};
import sectors from "../shared/sectors.json" with {type:"json"};
const setup=saveSetup(saveSetup(saveSetup(initialSetup(null,null,"GB"),{country:"GB",savedCountries:["GB","AU"],region:"LON",selectedInterests:[]}),{country:"AU",savedCountries:["GB","AU"],region:"QLD",selectedInterests:[]}),{country:"ZA",savedCountries:["GB","AU","ZA"],region:"WCCT",selectedInterests:[]});
test("Browse inherits active country and saved region without mutating preferences",()=>{
 const before=JSON.stringify(setup);
 const london=browseSelection(null,"GB",setup,places);assert.equal(london.country,"GB");assert.equal(london.regionName,"London");
 assert(london.essentials.has("GB:tfl"));assert(!london.essentials.has("AU:qfes"));
 const qld=browseSelection("AU","GB",setup,places);assert.equal(qld.regionName,"Queensland");assert(qld.essentials.has("AU:qfes"));assert(!qld.essentials.has("GB:tfl"));
 const cape=browseSelection(null,"ZA",setup,places);assert.equal(cape.country,"ZA");assert.match(cape.regionName,/Cape Town/);assert(cape.essentials.has("ZA:cape-town-electricity"));assert(!cape.essentials.has("GB:tfl"));
 const all=browseSelection("all","GB",setup,places);assert.equal(all.country,"");assert.equal(all.essentials.size,0);
 const world=browseSelection("WW","GB",setup,places);assert.equal(world.country,"WW");assert.equal(world.regionName,"");
 assert.equal(browseSelection("invalid","GB",setup,places).country,"GB");
 assert.equal(JSON.stringify(setup),before);
});
test("display label is Banking but stable finance IDs are unchanged",()=>{
 assert.equal(sectors.find(x=>x.id==="finance").name,"Banking");
 assert(places.some(p=>p.sector==="finance"&&p.category==="Finance"));
});
test("routine emergency action copy is not the morning intro; neutral references remain reachable",async()=>{
 const source=await readFile(new URL("../src/MorningBriefing.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(source,/className="emergency-notice"/);
 assert.match(source,/href="#emergency">Emergency contacts and official warnings/);
 assert.match(source,/Local notices and maps/);
 assert.doesNotMatch(source,/Impact location not confirmed/);
});

test("all-country preview includes each visible entry and all deliberately worldwide companies; individual country scopes stay exact",()=>{
 const active=places.filter(p=>!p.local);
 const matchesCompany=(id,countries)=>countries.some(code=>Boolean(evidence[id.slice(3)]?.[code]));
 const companies=active.filter(p=>p.sector==="companies");
 const all=places.filter(p=>browseListingMatches(p,"",matchesCompany));
 assert.equal(active.length,1011);assert.equal(companies.length,376);
 assert.deepEqual(all.map(p=>p.id).sort(),active.map(p=>p.id).sort());
 const expectedCounts={GB:27,ZA:80,AU:88};
 for(const [country,count] of Object.entries(expectedCounts)){
  const expected=companies.filter(p=>Boolean(evidence[p.id.slice(3)]?.[country])).map(p=>p.id).sort();
  const actual=companies.filter(p=>browseListingMatches(p,country,matchesCompany)).map(p=>p.id).sort();
  assert.equal(expected.length,count);assert.deepEqual(actual,expected);
 }
 const countryUnion=companies.filter(p=>matchesCompany(p.id,["GB","ZA","AU"]));
 assert.equal(countryUnion.length,183);
 assert.equal(countryUnion.length-expectedCounts.ZA,103);
 assert.deepEqual(companies.filter(p=>browseListingMatches(p,"WW",matchesCompany)).map(p=>p.id).sort(),companies.map(p=>p.id).sort());
 for(const p of companies) {
  assert.deepEqual(browseCompanyLists(p,matchesCompany),[...Object.keys(expectedCounts).filter(c=>Boolean(evidence[p.id.slice(3)]?.[c])),"WW"]);
 }
 const hidden=new Set([active[0].id,companies[0].id]);
 const visible=active.filter(p=>!hidden.has(p.id));
 assert(visible.filter(p=>browseListingMatches(p,"",matchesCompany)).every(p=>!hidden.has(p.id)));
});

test("mobile controls reflow enlarged text and reserve fixed navigation height without disabling zoom",async()=>{
 const css=await readFile(new URL("../src/redesign.css",import.meta.url),"utf8");
 const main=await readFile(new URL("../src/main.tsx",import.meta.url),"utf8");
 const dashboard=await readFile(new URL("../src/MorningBriefing.tsx",import.meta.url),"utf8");
 assert.match(css,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,4\.2rem\),1fr\)\)/);
 assert.match(css,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,9rem\),1fr\)\)/);
 assert.match(css,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,10\.5rem\),1fr\)\)/);
 assert.match(css,/padding-bottom:var\(--mobile-nav-height/);
 assert.match(css,/scroll-padding-block-end:calc\(var\(--mobile-nav-height/);
 assert.match(main,/addEventListener\("focusin",reveal\)/);
 assert.match(main,/document.activeElement!==target/);
 assert.match(main,/ResizeObserver\(update\)/);
 assert.match(main,/className="mobile-tab-label"/);
 assert.match(dashboard,/className="briefing-indicator-label"/);
 assert.doesNotMatch(css,/text-size-adjust:\s*(none|0%)/i);
});
