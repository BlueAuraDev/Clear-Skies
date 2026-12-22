// Offline product/capacity model only. No server demand signal, user identities,
// network calls, persistence, or production eligibility changes.
import {readFileSync} from "node:fs";
import {sourcePool} from "../server/source-priority.mjs";
const focus=new Set(["GB","ZA","AU"]);
// Proposed public-interest core, not a claim each listing has a usable feed.
// Region details and missing authorities are documented in the proposal.
export const coreByCountry={
 GB:["GB:ea-floods","GB:met-weather","GB:tfl","GB:national-rail","GB:national-highways","GB:royal-mail","GB:national-grid-et","GB:npg","GB:ukpn","GB:nged","GB:spen","GB:ssen","GB:nie","GB:thames-water","GB:scottish-water","GB:welsh-water","GB:ni-water","GB:fsa","lloyds","monzo","GB:bank-of-scotland","bt","vodafone","GB:o2","GB:openreach","tesco"],
 ZA:["ZA:saws","ZA:ndmc","ZA:eskom","ZA:eskom-distribution","ZA:city-power","ZA:cape-town-electricity","ZA:tshwane-electricity","ZA:ethekwini-electricity","ZA:dws","ZA:cape-town-water","ZA:johannesburg-water","ZA:rand-water","ZA:umgeni-uthukela","ZA:prasa","ZA:gautrain","ZA:sanral","ZA:acsa","ZA:standard-bank","ZA:capitec","ZA:fnb","ZA:nedbank","ZA:yoco","ZA:mtn-za","ZA:vodacom","ZA:telkom","ZA:afrihost","ZA:rsaweb","ZA:checkers","ZA:pick-n-pay","ZA:shoprite"],
 AU:["AU:bom","AU:emergency-alert","AU:act-esa","AU:nsw-rfs","AU:vic-emergency","AU:dfes-wa","AU:qfes","AU:sa-cfs","AU:tas-fire","AU:aemo","AU:energex","AU:ergon","AU:ausgrid","AU:endeavour","AU:sa-power-networks","AU:western-power","AU:power-water-nt","AU:icon-water","AU:sydney-water","AU:melbourne-water","AU:sa-water","AU:water-corporation","AU:taswater","AU:ptv","AU:translink","AU:adelaide-metro","AU:canberra-transport","AU:transport-nsw","AU:nbn","AU:telstra","AU:optus","AU:anz-au","AU:commbank","AU:nab","AU:westpac","AU:fsanz","AU:woolworths-au"],
};
const read=p=>JSON.parse(readFileSync(p,"utf8"));
// Small source-specific evidence set, subject to attribution/terms and review.
// The technical-candidate scenario below is not permission; never activate it.
const documentedRights=new Set(["environment-agency-service","fsa-publisher","ZA:standard-bank-service","AU:nsw-rfs-publisher","AU:act-esa-service"]);
function primaryCandidates(registry,provider) {
 return registry.filter(f=>f.verified&&f.owners?.includes(provider)&&f.role==="service");
}
function otherCandidates(registry,provider) {
 return registry.filter(f=>f.verified&&f.owners?.includes(provider)&&f.role==="publisher");
}
export function modelPortfolio({directory,registry,coreIds,requestedIds,allowSourceIds,serviceCapacity=80,publisherCapacity=60}) {
 const places=directory.filter(p=>focus.has(p.country)&&!p.local);
 const byId=new Map(places.map(p=>[p.id,p]));
 const core=new Set(coreIds),requested=new Set(requestedIds),desired=[...new Set([...core,...requested])];
 const active=new Map(),rows=[];
 let service=0,publisher=0;
 for(const id of desired){
  const p=byId.get(id);if(!p)continue;
  const tier=core.has(id)?"core":"requested";
  const first=primaryCandidates(registry,id),second=otherCandidates(registry,id);
  const technical=[...first,...second];
  // Select one canonical first-party service source (if available) and one
  // scoped publisher only after explicit source verification. A shared feed
  // is admitted and polled once, not once per provider or person.
  const eligible=[first.find(f=>allowSourceIds.has(f.id)),second.find(f=>allowSourceIds.has(f.id))].filter(Boolean);
  if(!eligible.length){rows.push({id,tier,state:tier+"-pending-verification",reason:technical.length?"source rights or scope not verified":"no verified technical first-party source",sourceIds:[]});continue;}
  const admitted=[];
  for(const f of eligible){
   if(active.has(f.id)){admitted.push(f.id);continue;}
   const pool=sourcePool(f);
   if(pool===0&&service>=serviceCapacity||pool!==0&&publisher>=publisherCapacity)continue;
   active.set(f.id,f);admitted.push(f.id);
   if(pool===0)service++;else publisher++;
  }
  rows.push({id,tier,state:admitted.length?tier+"-source-admitted":tier+"-pending-capacity",
     reason:admitted.length?"shared scoped source admission; never a successful read": "fair bounded capacity unavailable",
     sourceIds:admitted});
 }
 for(const p of places)if(!core.has(p.id)&&!requested.has(p.id))rows.push({id:p.id,tier:"directory",state:"directory-only",reason:"intentional directory listing; not a poll failure",sourceIds:[]});
 const missing=[...core].filter(id=>!byId.has(id));
 return {counts:Object.fromEntries([...new Set(rows.map(r=>r.state))].map(k=>[k,rows.filter(r=>r.state===k).length])),regional:Object.fromEntries([...focus].map(c=>[c,Object.fromEntries([...new Set(rows.map(r=>r.state))].map(k=>[k,rows.filter(r=>r.state===k&&byId.get(r.id)?.country===c).length]))])),
  service,publisher,serviceCapacity,publisherCapacity,sourceIds:[...active.keys()],missingCoreIds:missing,rows};
}
if (process.argv[1]?.endsWith("model-monitoring-portfolio.mjs")) {
 const registry=read(process.argv[2]||new URL("../shared/feeds.json", import.meta.url)),directory=read(new URL("../shared/places.json",import.meta.url));
 const coreIds=Object.values(coreByCountry).flat(),core=new Set(coreIds);
 // Synthetic, reproducible demand of 10 technical and 5 currently missing-source
 // providers per country, with duplicates to simulate more than one user.
 const requestedIds=[];
 for(const c of focus){
  const rows=directory.filter(p=>p.country===c&&!p.local&&!core.has(p.id));
  requestedIds.push(...rows.filter(p=>primaryCandidates(registry,p.id).length||otherCandidates(registry,p.id).length).slice(0,10).map(p=>p.id));
  requestedIds.push(...rows.filter(p=>!primaryCandidates(registry,p.id).length&&!otherCandidates(registry,p.id).length).slice(0,5).map(p=>p.id));
 }
 const requests=[...requestedIds,...requestedIds.slice(0,10)];
 const technicalOnly=new Set(registry.filter(f=>f.verified&&(f.role==="service"||f.role==="publisher")&&!/prototype only|non-commercial|personal use/i.test(f.licence||"")).map(f=>f.id));
 for(const [label,allowed] of [["documented permission examples only",documentedRights],["hypothetical technical readiness after rights/scope review",technicalOnly]]){
  const m=modelPortfolio({directory,registry,coreIds,requestedIds:requests,allowSourceIds:allowed});
  console.log(JSON.stringify({label,coreCount:new Set(coreIds).size,syntheticRequests:requests.length,uniqueRequested:new Set(requests).size,...m,rows:undefined,sourceIds:undefined},null,2));
 }
}
