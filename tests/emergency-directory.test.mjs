import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {parseHTML} from "linkedom";
import {transformWithEsbuild} from "vite";
import * as directory from "../src/emergency-directory.ts";
const {emergencyDirectory, emergencyScope, telephoneLink, verifiedOn}=directory;
const require=createRequire(import.meta.url);
test("verified national numbers distinguished by country, urgency and phone type",()=>{
 assert.match(verifiedOn,/22 December 2026/);
 assert.deepEqual(emergencyDirectory.GB.emergency.map(c=>c.number),["999","112"]);
 assert.deepEqual(emergencyDirectory.GB.assistance.map(c=>c.number),["101"]);
 assert.deepEqual(emergencyDirectory.AU.emergency.map(c=>c.number),["000","112","106"]);
 assert.match(emergencyDirectory.AU.emergency[1].scope,/Mobile phones only/);
 assert.match(emergencyDirectory.AU.emergency[2].scope,/Not an ordinary voice call or SMS/);
 assert.equal(telephoneLink(emergencyDirectory.AU.emergency[2]),undefined);
 assert.equal(telephoneLink(emergencyDirectory.AU.emergency[0]),"tel:000");
 assert.equal(telephoneLink(emergencyDirectory.AU.assistance[0]),"tel:131444");
 assert.deepEqual(emergencyDirectory.ZA.emergency.map(c=>c.number),["112","10111","10177"]);
 assert.match(emergencyDirectory.ZA.emergency[0].scope,/Mobile phones only/);
 assert.match(emergencyDirectory.ZA.emergency[2].scope,/Landline/);
 assert.equal(emergencyDirectory.ZA.assistance.length,0);
});
test("four UK nations, eight AU states and territories, nine ZA provinces, no inferred or crossed region",()=>{
 assert.equal(Object.keys(emergencyDirectory.GB.regions).length,4);
 assert.equal(Object.keys(emergencyDirectory.AU.regions).length,8);
 assert.equal(Object.keys(emergencyDirectory.ZA.regions).length,9);
 assert.equal(emergencyScope("","").country,undefined);
 assert.equal(emergencyScope("__proto__","").country,undefined);
 assert.equal(emergencyScope("GB","VIC").region,undefined);
 assert.equal(emergencyScope("ZA","NSW").region,undefined);
 for(const country of Object.keys(emergencyDirectory)){
  for(const [region,r] of Object.entries(emergencyDirectory[country].regions)){
   assert.equal(emergencyScope(country,region).region.name,r.name);
   assert.ok(r.links.length);
   for(const l of r.links) assert.ok(l.url.startsWith("https://"));
   for(const n of r.assistance||[]) assert.ok(n.source.startsWith("https://"));
  }
 }
 assert.ok(emergencyDirectory.AU.regions.VIC.assistance.every(c=>c.number==="132 500" && /Not for life-threatening emergencies/.test(c.scope)));
 assert.ok(emergencyDirectory.GB.regions.NIR.assistance.every(c=>c.number!=="111"));
 assert.ok(emergencyDirectory.ZA.regions.WC.links.some(l=>l.label.includes("Cape Town")&&/metro only/.test(l.scope)));
 assert.ok(emergencyDirectory.ZA.regions.GP.links.some(l=>l.label.includes("Johannesburg")&&/not all Gauteng/.test(l.scope)));
});
test("actual static emergency entry and all country/region details render without live forecast, network or prior location",async()=>{
 const filename=new URL("../src/EmergencyContacts.tsx",import.meta.url);
 const code=await readFile(filename,"utf8");
 assert.doesNotMatch(code,/\bfetch\s*\(|localStorage|geolocation|\/api\//);
 const transformed=await transformWithEsbuild(code,filename.pathname,{loader:"tsx",format:"cjs",jsx:"automatic"});
 const mod={exports:{}};
 new Function("module","exports","require",transformed.code)(mod,mod.exports,id=>id==="./emergency-directory"?directory:require(id));
 const {EmergencyContacts,EmergencyDetails}=mod.exports;
 const html=renderToStaticMarkup(createElement(EmergencyContacts));
 const {document}=parseHTML(html);
 assert.equal(document.querySelector("h1").textContent,"Emergency contacts and official warnings");
 assert.deepEqual([...document.querySelectorAll("select option")].map(e=>e.getAttribute("value")),["","GB","AU","ZA"]);
 assert.equal(document.querySelectorAll('a[href^="tel:"]').length,0);
 assert.match(html,/Do not wait for Clear Skies or support/);
 assert.match(html,/do not depend on a current forecast/);
 for(const [country,region,expected] of [["GB","NIR","tel:999"],["AU","VIC","tel:000"],["ZA","WC","tel:10111"]]){
  const detail=renderToStaticMarkup(createElement(EmergencyDetails,{country,region}));
  const {document:dom}=parseHTML(detail);
  assert.ok(dom.querySelector('a[href="'+expected+'"]'));
  assert.ok(dom.querySelector("#emergency-region"));
  assert.match(detail,/Non-emergency assistance and official warnings/);
  if(country==="AU") {
   assert.equal(dom.querySelector('a[href="tel:106"]'),null);
   assert.ok(dom.querySelector('a[href="tel:132500"]'));
  }
  if(country==="GB")assert.equal(dom.querySelector('a[href="tel:111"]'),null);
  if(country==="ZA")assert.equal(dom.querySelector('a[href="tel:107"]'),null);
 }
});
test("emergency route is available even in standalone mode, linked from help, guide and briefing",async()=>{
 const main=await readFile(new URL("../src/main.tsx",import.meta.url),"utf8");
 assert.match(main,/const emergency = pageHash === "#emergency"/);
 assert.match(main,/<EmergencyContacts \/>/);
 assert.match(main,/href="#emergency">Emergency contacts and official warnings/);
 for(const file of ["HelpEntry.tsx","MorningBriefing.tsx"]){
  const code=await readFile(new URL("../src/"+file,import.meta.url),"utf8");
  assert.match(code,/href="#emergency">Emergency contacts and official warnings/);
 }
});
