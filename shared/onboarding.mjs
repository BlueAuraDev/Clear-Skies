export const COUNTRIES=["GB","ZA","AU"];
export const countryNames={GB:"United Kingdom",ZA:"South Africa",AU:"Australia"};
export const regions={
 GB:{NE:"North East England",NW:"North West England",YH:"Yorkshire and the Humber",EM:"East Midlands",WM:"West Midlands",EE:"East of England",LON:"London",SE:"South East England",SW:"South West England",SCT:"Scotland",WLS:"Wales",NIR:"Northern Ireland"},
 ZA:{EC:"Eastern Cape",FS:"Free State",GP:"Gauteng",GPJ:"Gauteng · City of Johannesburg",GPT:"Gauteng · City of Tshwane",KZN:"KwaZulu-Natal",KZNE:"KwaZulu-Natal · eThekwini municipality",LP:"Limpopo",MP:"Mpumalanga",NC:"Northern Cape",NW:"North West",WC:"Western Cape",WCCT:"Western Cape · City of Cape Town"},
 AU:{ACT:"Australian Capital Territory",NSW:"New South Wales",NT:"Northern Territory",QLD:"Queensland",SA:"South Australia",TAS:"Tasmania",VIC:"Victoria",WA:"Western Australia",OT:"Other territories"}
};
export const interests={home:"Home",commute:"Commute",work:"Work",travel:"Travel",family:"Family and essentials"};
export const storageKey="clear-skies.setup.v1";
export function setupDefaults(active="GB") {return {version:1,savedCountries:[COUNTRIES.includes(active)?active:"GB"],byCountry:{},skipped:false};}
export function initialSetup(raw,legacy,active="GB",legacyRegions=null) {
 if(raw!==null&&raw!==undefined)return readSetup(raw,active);
 let old;
 try{old=typeof legacy==="string"?JSON.parse(legacy):legacy;}catch{}
 const saved=Array.isArray(old)?COUNTRIES.filter(c=>old.includes(c)):[];
 let oldRegions;
 try{oldRegions=typeof legacyRegions==="string"?JSON.parse(legacyRegions):legacyRegions;}catch{}
 const byCountry={};
 if(oldRegions&&typeof oldRegions==="object")for(const c of COUNTRIES){
  if(typeof oldRegions[c]==="string"&&Object.hasOwn(regions[c],oldRegions[c]))byCountry[c]={region:oldRegions[c],interests:[]};
 }
 return {...setupDefaults(active),savedCountries:saved.length?saved:setupDefaults(active).savedCountries,byCountry};
}
export function readSetup(raw,active="GB") {
 const def=setupDefaults(active);
 try {
  const o=typeof raw==="string"?JSON.parse(raw):raw;
  if(o?.version!==1)return def;
  const savedCountries=Array.isArray(o.savedCountries)?COUNTRIES.filter(c=>o.savedCountries.includes(c)):def.savedCountries;
  const byCountry={};
  for(const c of COUNTRIES){const p=o.byCountry?.[c];if(!p)continue;byCountry[c]={region:typeof p.region==="string"&&Object.hasOwn(regions[c],p.region)?p.region:"",interests:Array.isArray(p.interests)?Object.keys(interests).filter(i=>p.interests.includes(i)):[]};}
  return {version:1,savedCountries:savedCountries.length?savedCountries:def.savedCountries,byCountry,skipped:o.skipped===true};
 }catch{return def;}
}
// Only explicitly confirmed region and interests are persisted. Neither postcode
// nor address is saved, and no lookup call or URL parameter is used.
export function saveSetup(prefs,{country,savedCountries,region,selectedInterests}) {
 const p=readSetup(prefs,country);
 if(!COUNTRIES.includes(country))return p;
 const saved=COUNTRIES.filter(c=>savedCountries.includes(c)||c===country);
 return {version:1,savedCountries:saved,byCountry:{...p.byCountry,[country]:{region:Object.hasOwn(regions[country],region)?region:"",interests:Object.keys(interests).filter(i=>selectedInterests.includes(i))}},skipped:true};
}
export function updateConfirmedRegion(prefs,country,region) {
 const p=readSetup(prefs,country);
 if(!COUNTRIES.includes(country)||region!==""&&!Object.hasOwn(regions[country],region))return p;
 return {...p,byCountry:{...p.byCountry,[country]:{region,interests:p.byCountry[country]?.interests??[]}}};
}
export function postcodeCandidates(country,input,groups={}) {
 if(!["AU","GB"].includes(country))return {state:"unsupported",regions:[]};
 let value=input.trim().toUpperCase();
 if(!value)return {state:"empty",regions:[]};
 if(country==="AU"){
  if(!/^\d{4}$/.test(value))return {state:"invalid",regions:[]};
 }else{
  if(/^BT\d/i.test(value))return {state:"unsupported",regions:[]}; // Northern Ireland has separate licensing.
  // Accept outward district or a properly formed full postcode; only use its
  // first part in the local table, never assume a particular address or unit.
  const full=/^([A-Z]{1,2}\d[A-Z\d]?)\s?\d[A-Z]{2}$/.exec(value);
  if(full)value=full[1];
  if(!/^[A-Z]{1,2}\d[A-Z\d]?$/.test(value))return {state:"invalid",regions:[]};
 }
 const match=Object.entries(groups).find(([,codes])=>typeof codes==="string"&&codes.split(" ").includes(value));
 const candidates=match?.[0].split(",").filter(c=>Object.hasOwn(regions[country],c))??[];
 return {state:candidates.length?"matched":"unknown",regions:candidates};
}
// Existing directory IDs, narrowly scoped; recommendation is not a live
// service check. Region means the authority's geographic remit, never customer.
const national={
 GB:[["GB:emergency-alerts","Government emergency phone-alert information; does not receive alerts sent to your device",[]],["GB:met-weather","Met Office weather warnings",[]],["GB:fsa","Food recall notices for England, Wales and Northern Ireland; check the named product",[]],["GB:royal-mail","Postal notices, if you use Royal Mail",["home","work","family"],true]],
 ZA:[["ZA:ndmc","National disaster management information; not a live local warning feed",[]],["ZA:saws","South African weather warnings and notices",[]],["ZA:gov-za","Government announcements",[]],["ZA:eskom","National generation and load-shedding information, not local electricity supply",[]],["ZA:sanral","National roads information",[]],["ZA:dalrrd","Agriculture department announcements, not a verified food recall feed",[]]],
 AU:[["AU:bom","Bureau of Meteorology weather and warnings information",[]],["AU:nema","National emergency management information",[]],["AU:emergency-alert","Government phone-alert information; does not receive alerts sent to your device",[]],["AU:fsanz","Published food recalls; check the named product and affected area",[]],["AU:aemo","Electricity-market information, not a household supply check",[]],["AU:auspost","Postal notices, if you use Australia Post",["home","work","family"],true]]
};
const regional={
 GB:{
  LON:[["GB:tfl","London public transport",[]],["GB:lfb","London Fire Brigade information",[]],["GB:thames-water","Possible water supplier in London; supply areas vary. Only add if you use Thames Water",["home","work"],true],["GB:ukpn","Possible local electricity network; check which network covers your address",["home","work"],true]],
  SCT:[["GB:scot-gov","Scottish Government information",[]],["GB:scotrail","ScotRail routes, not all Scottish transport",[]]],
  WLS:[["GB:welsh-gov","Welsh Government information",[]]],
  NIR:[["GB:nidirect","Northern Ireland government information",[]],["GB:nie","Northern Ireland electricity network; only add if it covers your address",["home","work"],true]],
 },
 ZA:{
  GPJ:[["ZA:za-council-johannesburg","City of Johannesburg municipal updates",[]],["ZA:city-power","City Power supply area only; add if it covers your address",["home","work"],true],["ZA:johannesburg-water","Johannesburg Water supply area only",["home","family"],true]],
  GPT:[["ZA:za-council-tshwane","City of Tshwane municipal updates",[]],["ZA:tshwane-electricity","Tshwane municipal electricity supply area only",["home","work"],true]],
  KZNE:[["ZA:za-council-ethekwini","eThekwini municipal updates",[]],["ZA:ethekwini-electricity","eThekwini municipal electricity supply area only",["home","work"],true]],
  WCCT:[["ZA:za-council-cape-town","City of Cape Town municipal updates",[]],["ZA:cape-town-electricity","City of Cape Town municipal supply area only",["home","work"],true],["ZA:cape-town-water","City of Cape Town water supply area only",["home","family"],true]],
 },
 AU:{
  ACT:[["AU:act-esa","ACT emergency service response information, not a warning feed",[]],["AU:act-gov","ACT Government information",[]],["AU:canberra-transport","Canberra transport",[]]],
  NSW:[["AU:nsw-ses","NSW storm and flood information",[]],["AU:nsw-rfs","NSW rural fire information",[]],["AU:transport-nsw","NSW transport",[]]],
  NT:[["AU:nt-gov","Northern Territory Government information",[]],["AU:power-water-nt","Possible NT utility provider; supply area varies",["home","work"],true]],
  QLD:[["AU:qld-disaster","Queensland disaster information",[]],["AU:qfes","Queensland fire information",[]],["AU:qld-traffic","Queensland road information",[]]],
  SA:[["AU:sa-cfs","South Australia country fire information",[]],["AU:sa-gov","South Australian Government information",[]],["AU:sa-power-networks","Possible electricity network; check your address",["home","work"],true]],
  TAS:[["AU:tas-fire","Tasmania fire information",[]],["AU:tas-gov","Tasmanian Government information",[]],["AU:taswater","Possible TasWater service area; check your address",["home","family"],true]],
  VIC:[["AU:vic-emergency","Victoria emergency information",[]],["AU:ptv","Victoria public transport; routes and feed coverage vary",[]]],
  WA:[["AU:dfes-wa","WA emergency information",[]],["AU:main-roads-wa","WA main roads information",[]]]
 }
};
export function recommend(country,region,selectedInterests,places,hidden=[]) {
 if(!COUNTRIES.includes(country))return [];
 const available=new Map(places.filter(p=>p.country===country&&!p.local&&!hidden.includes(p.id)).map(p=>[p.uid||p.id,p]));
 const result=[];
 const add=(items,scope)=>{for(const [id,why,tags,optionalProvider=false] of items??[]){
  const p=available.get(id);
  if(!p||result.some(x=>x.id===p.id)||selectedInterests.length&&tags.length&&!tags.some(t=>selectedInterests.includes(t)))continue;
  result.push({id:p.id,name:p.name,coverage:p.coverage,scope,why,optionalProvider});
 }};
 add(national[country].filter(([id])=>!(country==="GB"&&region==="SCT"&&id==="GB:fsa")),"Country-wide listing");
 if(country==="GB"&&!region) {
  add([["GB:national-rail","Great Britain rail routes, not Northern Ireland",[]],["GB:neso","Great Britain electricity system, not household supply",[]]],"Great Britain");
  add([["GB:ea-floods","Environment Agency flood warnings in England",[]]],"England");
 }
 if(country==="GB"&&region&&region!=="NIR"){
  add([["GB:national-rail","Great Britain rail routes, not Northern Ireland",[]],["GB:neso","Great Britain electricity system, not household supply",[]]],"Great Britain");
  if(!["SCT","WLS"].includes(region))add([["GB:ea-floods","Environment Agency flood warnings in England",[]],["GB:national-highways","Strategic roads in England, not local streets",[]]],"England");
 }
 if(Object.hasOwn(regions[country],region))add(regional[country][region],"Regional candidate");
 return result;
}
// One-button review selects only information essentials. Suppliers remain
// individual choices; nothing persists until addConfirmedPins is called on Save.
export function recommendedEssentialIds(candidates,existing=[]) {
 return [...new Set(candidates.filter(c=>!c.optionalProvider&&!existing.includes(c.id)).map(c=>c.id))];
}
// Optional personal services are country-matched directory listings only, never guessed from postcode or interest.
export function personalProviderCandidates(country,places,hidden=[]) {
 if(!COUNTRIES.includes(country))return [];
 const sectors=new Set(["energy","water","finance","communications","transport","retail","food","health"]);
 return places.filter(p=>p.country===country&&!p.local&&!p.info&&!p.watch&&sectors.has(p.sector)&&!hidden.includes(p.id))
  .map(p=>({id:p.id,name:p.name,coverage:p.coverage,scope:"Your chosen service",why:"Select only services you use",category:p.category||p.sector,sector:p.sector}))
  .sort((a,b)=>a.name.localeCompare(b.name));
}
export function addConfirmedPins(existing,chosen,candidates,country,places) {
 const allowed=new Set(candidates.map(p=>p.id));
 const valid=new Set(places.filter(p=>p.country===country&&!p.local).map(p=>p.id));
 return [...new Set([...existing,...chosen.filter(id=>allowed.has(id)&&valid.has(id))])];
}
