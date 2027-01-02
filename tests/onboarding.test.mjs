import test from "node:test";
import assert from "node:assert/strict";
import {COUNTRIES,regions,initialSetup,readSetup,saveSetup,updateConfirmedRegion,postcodeCandidates,recommend,addConfirmedPins} from "../shared/onboarding.mjs";
import postalAreas from "../shared/au-postal-areas.json" with {type:"json"};
import gbDistricts from "../shared/gb-postcode-districts.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};

test("new setup is optional and legacy country persists without auto-pinning",()=>{
 assert.deepEqual(readSetup(null,"ZA").savedCountries,["ZA"]);
 assert.equal(readSetup(null,"ZA").skipped,false);
 assert.deepEqual(initialSetup(null,JSON.stringify(["ZA","GB","WW","AU"]),"ZA").savedCountries,COUNTRIES);
 assert.deepEqual(readSetup("{bad","GB").savedCountries,["GB"]);
 assert.deepEqual(readSetup({version:1,savedCountries:["AU","WW","AU"],byCountry:{AU:{region:"bad",interests:["commute","password"]},WW:{region:"all"}}},"GB"),{version:1,savedCountries:["AU"],byCountry:{AU:{region:"",interests:["commute"]}},skipped:false});
});
test("confirmed regions and interests stay isolated across repeated GB, AU, ZA switches and removals",()=>{
 let p=readSetup(null,"GB");
 p=saveSetup(p,{country:"GB",savedCountries:COUNTRIES,region:"LON",selectedInterests:["commute"]});
 p=saveSetup(p,{country:"AU",savedCountries:COUNTRIES,region:"QLD",selectedInterests:["home"]});
 p=saveSetup(p,{country:"ZA",savedCountries:COUNTRIES,region:"WCCT",selectedInterests:["family"]});
 p=readSetup(JSON.stringify(p),"AU");
 assert.deepEqual(p.savedCountries,COUNTRIES);
 assert.equal(p.byCountry.GB.region,"LON");assert.equal(p.byCountry.AU.region,"QLD");assert.equal(p.byCountry.ZA.region,"WCCT");
 p=saveSetup(p,{country:"GB",savedCountries:["GB","ZA"],region:"SCT",selectedInterests:["travel"]});
 assert.deepEqual(p.savedCountries,["GB","ZA"]);
 assert.equal(p.byCountry.AU.region,"QLD");assert.equal(p.byCountry.ZA.region,"WCCT");
 assert.equal(p.byCountry.GB.region,"SCT");
});
test("postcodes only local approximate Australia; preserves zeroes, ambiguities, unknown, no address parsing or UK/ZA guessing",()=>{
 const c=(country,postcode)=>postcodeCandidates(country,postcode,postalAreas.groups);
 assert.deepEqual(c("AU","4000"),{state:"matched",regions:["QLD"]});
 assert.deepEqual(c("AU","0800"),{state:"matched",regions:["NT"]});
 assert.deepEqual(c("AU","0872"),{state:"matched",regions:["NT","SA","WA"]});
 assert.deepEqual(c("AU","2611"),{state:"matched",regions:["ACT","NSW"]});
 assert.equal(c("AU","9494").state,"unknown");
 assert.equal(c("AU","9999").state,"unknown");
 assert.equal(c("AU","4000 Brisbane").state,"invalid");
 assert.equal(c("AU","").state,"empty");
 assert.equal(postcodeCandidates("GB","BT1 1AA",gbDistricts.groups).state,"unsupported");
 assert.equal(c("ZA","8001").state,"unsupported");
 const total=Object.values(postalAreas.groups).reduce((n,group)=>n+group.split(" ").length,0);
 assert.equal(total,2642);
 const ambiguous=Object.entries(postalAreas.groups).filter(([k])=>k.includes(",")).reduce((n,[,group])=>n+group.split(" ").length,0);
 assert.equal(ambiguous,15);
});
test("stored preferences retain only validated country/region/interests, never postcode/address",()=>{
 const p=readSetup({version:1,savedCountries:COUNTRIES,postcode:"4000",address:"Private",byCountry:{AU:{region:"QLD",interests:["home"],postcode:"4000",address:"Private"}}});
 assert(!JSON.stringify(p).includes("4000"));assert(!JSON.stringify(p).includes("address"));
 assert.equal(p.byCountry.AU.region,"QLD");
});
test("suggestions only known actual directory entries, country and region isolated, no guessed retailers or unsupported region",()=>{
 const gb=recommend("GB","LON",["commute"],places);
 assert(gb.some(x=>x.id==="GB:tfl"));assert(!gb.some(x=>x.id==="ZA:eskom"||x.id==="AU:auspost"));
 const ni=recommend("GB","NIR",[],places);
 assert(!ni.some(x=>x.id==="GB:national-rail"||x.id==="GB:neso"||x.id==="GB:ea-floods"));
 const au=recommend("AU","QLD",[],places);
 assert(au.some(x=>x.id==="AU:qld-disaster"));assert(!au.some(x=>x.id==="AU:vic-emergency"||x.id==="AU:energex"||x.id==="AU:telstra"));
 const za=recommend("ZA","WCCT",["home"],places);
 assert(za.some(x=>x.id==="ZA:cape-town-electricity"));
 assert(!recommend("ZA","WC",[],places).some(x=>x.id==="ZA:cape-town-electricity"));
 assert(!recommend("ZA","GP",[],places).some(x=>x.id==="ZA:city-power"));
 assert(!recommend("AU","QLD",[],places,["AU:qld-disaster"]).some(x=>x.id==="AU:qld-disaster"));
 for(const country of COUNTRIES)for(const region of ["",...Object.keys(regions[country])])for(const c of recommend(country,region,[],places))assert(places.some(p=>p.id===c.id&&p.country===country&&!p.local));
});
test("recommend is pure and saving adds only explicitly confirmed, visible candidates and preserves all other countries",()=>{
 const existing=["GB:royal-mail","ZA:eskom"],original=[...existing];
 const options=recommend("AU","QLD",[],places);
 assert.deepEqual(existing,original);
 assert.deepEqual(addConfirmedPins(existing,[],options,"AU",places),existing);
 assert.deepEqual(addConfirmedPins(existing,["AU:qld-disaster","GB:tfl","AU:telstra"],options,"AU",places),[...existing,"AU:qld-disaster"]);
});

test("GB verified outward districts retain cross-border regions; unknown and Northern Ireland fail closed",()=>{
 const c=(postcode)=>postcodeCandidates("GB",postcode,gbDistricts.groups);
 assert.deepEqual(c("SW2"),{state:"matched",regions:["LON"]});
 assert.deepEqual(c("sw2 3ab"),c("SW2"));
 assert.deepEqual(c("SW23AB"),c("SW2"));
 assert.deepEqual(c("CH1"),{state:"matched",regions:["NW","WLS"]});
 assert.deepEqual(c("TD15"),{state:"matched",regions:["NE","SCT"]});
 assert.deepEqual(c("AB10"),{state:"matched",regions:["SCT"]});
 assert.equal(c("BT1").state,"unsupported");
 assert.equal(c("ZZ99").state,"unknown");
 assert.equal(c("some address").state,"invalid");
 const districts=Object.values(gbDistricts.groups).flatMap(group=>group.split(" "));
 assert.equal(new Set(districts).size,gbDistricts.districts);
 assert(!districts.some(d=>d.startsWith("BT")));
 assert(gbDistricts.units>1700000);assert(gbDistricts.excludedDistricts>0);
});

test("legacy morning region migrates once and controlled region edits preserve other countries and interests",()=>{
 const p=initialSetup(null,JSON.stringify(["GB","AU"]),"GB",JSON.stringify({AU:"QLD",GB:"bogus"}));
 assert.equal(p.byCountry.AU.region,"QLD");assert(!p.byCountry.GB);
 const chosen=saveSetup(p,{country:"AU",savedCountries:COUNTRIES,region:"QLD",selectedInterests:["home"]});
 const changed=updateConfirmedRegion(chosen,"AU","VIC");
 assert.deepEqual(changed.byCountry.AU,{region:"VIC",interests:["home"]});
 const cleared=updateConfirmedRegion(changed,"AU","");
 assert.equal(initialSetup(JSON.stringify(cleared),null,"AU",JSON.stringify({AU:"QLD"})).byCountry.AU.region,"");
 assert.deepEqual(updateConfirmedRegion(cleared,"ZA","QLD"),cleared);
});
