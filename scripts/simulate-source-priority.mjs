// Offline only. No fetch, no credentials; illustrative timings, not measured availability.
import { readFileSync } from "node:fs";
import { selectPrioritySources, sourcePool, criticalRegional, failureDelayMs, isDue, poolNames, permitReviewedCore } from "../server/source-priority.mjs";
const candidate=process.argv[2] === "--snapshot" ? null : process.argv[2];
const snapshotArg=process.argv.indexOf("--snapshot");
const read=(p)=>JSON.parse(readFileSync(p,"utf8"));
const registry=(candidate?read(candidate):read(new URL("../shared/feeds.json",import.meta.url))).filter(s=>s.verified);
const directory=read(new URL("../shared/places.json",import.meta.url));
const owners=new Map(directory.map(p=>[p.id,p]));
const MIN=60000;
const publicSnapshot=snapshotArg>=0?read(process.argv[snapshotArg+1]):null;
const START=publicSnapshot?Math.ceil(Date.parse(publicSnapshot.at)/(10*MIN))*10*MIN:Date.parse("2026-12-22T00:00:00Z");
// Approximate warm state only from the public row metadata and exact registry
// source URL or unique name + owner. No private due/retry or DB data is assumed.
const byUrl=new Map(), byName=new Map();
for(const s of registry){
 for(const url of [s.url,s.website].filter(Boolean)){
  if(!byUrl.has(url))byUrl.set(url,[]);
  byUrl.get(url).push(s);
 }
 if(!byName.has(s.name))byName.set(s.name,[]);
 byName.get(s.name).push(s);
}
const initial=new Map();
for(const row of publicSnapshot?.rows||[]){
 for(const x of row.sources||[]){
  let candidates=byUrl.get(x.sourceUrl||x.url)||[];
  if(candidates.length!==1)candidates=(byName.get(x.name)||[]).filter(s=>s.owners?.includes(row.id)||s.role==="national"&&s.countries.includes(row.country));
  if(candidates.length!==1)continue;
  const source=candidates[0],attempted=Date.parse(x.attemptedAt),success=Date.parse(x.checkedAt);
  if(!Number.isFinite(attempted)||attempted>START)continue;
  if((initial.get(source.id)?.attempted??0)>attempted)continue;
  // Stale means last read succeeded; unavailable means latest attempted failure.
  const ok=x.readState==="read"||x.readState==="stale";
  initial.set(source.id,{attempted,success:Number.isFinite(success)?success:null,ok:ok?1:0,due:attempted+source.interval*MIN});
 }
}

const focus=["GB","ZA","AU"];
// Exact former pool allocation and ordering, before the proposed policy.
function original(reg,saved,pauses,now,limit) {
 const due=reg.filter(s=>isDue(s,saved,pauses,now)),caps=[60,55,28,12];
 return caps.flatMap((cap,i)=>due.filter(s=>sourcePool(s)===i)
  .sort((a,b)=>(saved.get(a.id)?.due??0)-(saved.get(b.id)?.due??0))
  .slice(0,cap).map((s,j)=>({s,slot:j/cap}))).sort((a,b)=>a.slot-b.slot).slice(0,limit).map(x=>x.s);
}
const hash=s=>[...s].reduce((n,x)=>(n*31+x.charCodeAt(0))>>>0,0);
function simulate(reg,label,choose,constrained=false) {
 const state=new Map(initial),pauses=new Map(), attempts=new Set(), successes=new Set();
 const categories=poolNames.map((n,i)=>({name:n,ids:reg.filter(s=>sourcePool(s)===i),hits:0,fresh:0,minutes:0}));
 const evidenceGroups=[
  {name:"permit-reviewed core",ids:reg.filter(s=>permitReviewedCore.has(s.id)),fresh:0},
  {name:"EA/TfL/Eskom existing direct test samples",ids:reg.filter(s=>["environment-agency-service","tfl-service","ZA:eskom-service"].includes(s.id)),fresh:0},
  {name:"existing national editorial candidate (BBC; reuse limited, not approved expansion)",ids:reg.filter(s=>s.role==="national"&&s.kind==="news"),fresh:0},
  {name:"provider-specific regional search (not independent verified evidence)",ids:reg.filter(s=>sourcePool(s)===2),fresh:0},
  {name:"publisher kind news (may be official publisher, not proof independent)",ids:reg.filter(s=>s.role==="publisher"&&s.kind==="news"),fresh:0},
 ];
 const countries=focus.map(c=>({country:c,ids:reg.filter(s=>sourcePool(s)===0&&s.countries.includes(c)),fresh:0,hits:0}));
 let requests=0,selected=0,attempted=0,failures=0,capRuns=0,brokenAttempts=0;
 for(let slot=0;slot<144;slot++){
  const now=START+slot*10*MIN;
  for(const [host,until] of pauses)if(until<=now)pauses.delete(host);
  const queue=choose(reg,state,pauses,now,40);
  let used=0;selected+=queue.length;
  for(const s of queue){
   const h=new URL(s.url).hostname;
   if(pauses.has(h))continue;
   // Synthetic constraint scenario: one extra outbound request for every
   // fourth selected source; recurrent non-fallback failure on fixed source IDs and occasional transient failures;
   // occasional shared Google host 429 with 30 minute retry.
   const cost=constrained&&hash(s.id)%4===0?2:1;
   if(used+cost>50){capRuns++;break;}
   used+=cost;attempted++;attempts.add(s.id);
   const previous=state.get(s.id),rate=constrained&&sourcePool(s)>=2&&hash(s.id)%11===0;
   const broken=constrained&&sourcePool(s)<2&&hash(s.id)%13===0;
   const fail=rate||broken||(constrained&&sourcePool(s)<2&&(hash(s.id)+slot)%41===0);
   failures+=Number(fail);brokenAttempts+=Number(broken);
   if(rate)pauses.set(h,now+30*MIN);
   const delay=fail&&label.startsWith("proposed")?failureDelayMs(s,previous):s.interval*MIN;
   state.set(s.id,{attempted:now,success:fail?(previous?.success??null):now,ok:fail?0:1,due:now+Math.max(delay,rate?30*MIN:0)});
   if(!fail)successes.add(s.id);
  }
  requests+=used;
  const current=s=>{const x=state.get(s.id);return !!x?.ok&&x.success!=null&&now-x.success<=Math.max(3*s.interval,40)*MIN};
  for(const p of categories){p.fresh+=p.ids.filter(current).length;p.minutes++;}
  for(const p of countries)p.fresh+=p.ids.filter(current).length;
 for(const p of evidenceGroups)p.fresh+=p.ids.filter(current).length;
 }
 const rounded=n=>Math.round(n*10)/10;
 return {label,constrained,registered:reg.length,selected,attempted,requests,failures,brokenAttempts,capRuns,maxRequests:50,uniqueAttempted:attempts.size,uniqueSuccessful:successes.size,
  pools:categories.map(p=>({pool:p.name,sources:p.ids.length,uniqueAttempted:p.ids.filter(s=>attempts.has(s.id)).length,uniqueSuccessful:p.ids.filter(s=>successes.has(s.id)).length,meanFreshPct:p.ids.length?rounded(p.fresh/(p.ids.length*p.minutes)*100):null})),
  evidenceGroups:evidenceGroups.map(p=>({group:p.name,sources:p.ids.length,uniqueAttempted:p.ids.filter(s=>attempts.has(s.id)).length,meanFreshPct:p.ids.length?rounded(p.fresh/(p.ids.length*144)*100):null})),
  regionalService:countries.map(p=>({country:p.country,sources:p.ids.length,uniqueAttempted:p.ids.filter(s=>attempts.has(s.id)).length,meanFreshPct:p.ids.length?rounded(p.fresh/(p.ids.length*144)*100):null}))};
}
const proposed=(r,s,p,n,l)=>selectPrioritySources(r,s,p,n,l,owners).selected;
const results=[];
for(const constrained of [false,true]){
 results.push(simulate(registry,"original",original,constrained));
 results.push(simulate(registry,"proposed",proposed,constrained));
}
console.log(JSON.stringify({startUtc:new Date(START).toISOString(),scenario:publicSnapshot?"warm approximation from public source metadata; private retry/host pauses unknown; same cap and synthetic failures":"cold-start one day, forty source slots per 10 minutes, fifty outbound cap, illustrative deterministic failures only; excludes recovery runs",seededSources:initial.size,snapshotAt:publicSnapshot?.at,results},null,2));
