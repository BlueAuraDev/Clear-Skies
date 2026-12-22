import {test} from "node:test";
import assert from "node:assert/strict";
import feeds from "../shared/feeds.json" with {type:"json"};
import places from "../shared/places.json" with {type:"json"};
import subscriptions from "../shared/status-subscriptions.json" with {type:"json"};
import {sourceAttribution} from "../server/forecast.mjs";
import {sourcePool,selectPrioritySources,permitReviewedCore} from "../server/source-priority.mjs";
import {currentServiceRow,savedPlacesStatus} from "../shared/incidents.mjs";

const newIds=["emergency-alerts-service","AU:sa-cfs-service","ofgem-fit-portal","ofgem-domestic-rhi-portal","ofgem-nondomestic-rhi-portal"];
const source=id=>feeds.find(s=>s.id===id);
test("composite registry retains exact unique identities, approved source ownership and subscription scope",()=>{
 assert.equal(feeds.length,1139);assert.equal(new Set(feeds.map(s=>s.id)).size,feeds.length);
 assert.equal(places.length,1020);assert.equal(new Set(places.map(p=>p.id)).size,places.length);
 assert.equal(places.filter(p=>!p.local).length,1011);
 for(const id of newIds)assert(source(id)?.verified,id);
 assert.deepEqual(source(newIds[0]).owners,["GB:emergency-alerts"]);
 assert.deepEqual(source(newIds[1]).owners,["AU:sa-cfs"]);
 for(const id of newIds.slice(2))assert.deepEqual(source(id).owners,["GB:ofgem"]);
 assert.equal(new Set(newIds.slice(2).map(id=>source(id).url)).size,3);
 for(const uid of ["GB:emergency-alerts","AU:sa-cfs"])assert.equal(subscriptions.filter(s=>s.uids.includes(uid)).length,1);
});
test("mixed-source attribution stays source-specific and respects Adelaide date",()=>{
 // 13:45 UTC is already the following local calendar day in Adelaide.
 const at=Date.parse("2026-12-22T13:45:00Z");
 assert.match(sourceAttribution(source("emergency-alerts-service"),at),/GOV.UK Emergency Alerts Service.*Open Government Licence/);
 assert.match(sourceAttribution(source("AU:sa-cfs-service"),at),/Government of South Australia.*23 December 2026.*fireDangerRating.xml.*CC BY 4.0/);
 for(const id of newIds.slice(2))assert.match(sourceAttribution(source(id),at),/Ofgem.*Crown copyright.*Open Government Licence/);
 assert.match(sourceAttribution(source("environment-agency-service"),at),/Environment Agency flood and river level data/);
 assert.match(sourceAttribution(source("fsa-publisher"),at),/Food Standards Agency/);
 assert.match(sourceAttribution(source("AU:act-esa-service"),at),/ACT Emergency Services Agency.*not public warnings/);
});
test("five newly approved sources increase only eligible service pool, not quotas or boost permission",()=>{
 const now=Date.parse("2027-01-02T12:00:00Z"),previous=feeds.filter(s=>!newIds.includes(s.id));
 for(const id of newIds){assert.equal(sourcePool(source(id)),0);assert(!permitReviewedCore.has(id));}
 const a=selectPrioritySources(previous,new Map(),new Map(),now,40,places).counts;
 const b=selectPrioritySources(feeds,new Map(),new Map(),now,40,places).counts;
 assert.equal(b.dueOfficialService-a.dueOfficialService,5);
 for(const k of ["dueOtherPublisher","dueRegionalSearch","dueWorldwideSearch"])assert.equal(b[k],a[k],k);
 for(const k of ["selectedOfficialService","selectedOtherPublisher","selectedRegionalSearch","selectedWorldwideSearch","selectedCriticalRegional","selected"])assert.equal(b[k],a[k],k);
 assert.deepEqual([b.selectedOfficialService,b.selectedOtherPublisher,b.selectedRegionalSearch,b.selectedWorldwideSearch],[20,13,6,1]);
});
test("legacy broad-news quiet claim remains neutral alongside independently verified current official status",()=>{
 const now=Date.parse("2026-12-22T12:00:00Z"),at=new Date(now-60_000).toISOString();
 const base={level:-2,source:"Shared national news",checkedAt:at,partial:false,sources:[{name:"Shared national news",role:"national",kind:"news",checkedAt:at,ok:true,readState:"read"},{name:"Provider search",role:"fallback",kind:"news",checkedAt:null,attemptedAt:at,ok:false,readState:"unavailable"}]};
 const quiet=currentServiceRow({...base,id:"GB:thames-water"},now,true);
 assert.equal(quiet.level,-1);assert.match(quiet.summary,/provider-specific source check/);
 const direct={name:"Official test status",kind:"status",role:"service",checkedAt:at,ok:true,readState:"read",indicator:"none",url:"https://example.invalid/status"};
 const good=currentServiceRow({id:"AU:commbank",level:0,source:direct.name,evidence:direct.url,checkedAt:at,partial:false,sources:[direct]},now,true);
 assert.equal(good.level,0);
 const pins=places.filter(p=>[quiet.id,good.id].includes(p.id));
 assert.equal(savedPlacesStatus(pins,new Map([[quiet.id,quiet],[good.id,good]]),[]).tone,"neutral");
});
