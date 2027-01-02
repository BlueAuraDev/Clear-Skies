// Pure source scheduling policy. No network, no database, no quota escalation.
import { cfsFeed, cfsMaxAgeMs } from "./cfs-fire-ban.mjs";
const MIN = 60000;
// Only existing source IDs with reviewed publisher permission and scoped semantics.
// This is scheduling priority, never new entitlement, source eligibility, or impact scope.
// No South African source currently meets the same explicit boost review bar.
export const permitReviewedCore = new Set([
  "environment-agency-service", "fsa-publisher", "AU:act-esa-service"
]);
const weights = [20,13,6,1]; // hosted 40-slot primary; recovery scales to its smaller limit
export const poolNames = ["officialService","otherPublisher","regionalSearch","worldwideSearch"];
export function sourcePool(s) {
  return s.role === "service" ? 0 : s.role !== "fallback" ? 1 :
    s.countries.includes("WW") ? 3 : 2;
}
export function criticalRegional(s, directoryById) {
  return permitReviewedCore.has(s.id) && s.role !== "fallback" &&
    (s.owners || []).some(id=>directoryById.has(id));
}
function quotas(limit) {
  if(limit<=0) return [0,0,0,0];
  if(limit<4) return [limit,0,0,0]; // only exceptional tiny runs; fill any unused slots below
  const exact=weights.map(w=>w*limit/40);
  const q=exact.map(n=>Math.max(1,Math.floor(n)));
  while(q.reduce((a,b)=>a+b,0)>limit) {
    const i=q.map((n,j)=>n>1?n-exact[j]:-Infinity).indexOf(Math.max(...q.map((n,j)=>n>1?n-exact[j]:-Infinity)));
    q[i]--;
  }
  while(q.reduce((a,b)=>a+b,0)<limit) {
    const i=q.map((n,j)=>exact[j]-n).indexOf(Math.max(...q.map((n,j)=>exact[j]-n)));
    q[i]++;
  }
  return q;
}
function renewalWindow(s, last) {
  // A successful CFS schedule expires after at most 20 minutes. Allow one
  // primary interval plus its recovery delay, since healthy slots skip
  // recovery. This affects rank only after the normal due time.
  // Failed reads retain the normal queue rank and publisher backoff.
  if (last.ok && last.success && s.id === "AU:sa-cfs-service" &&
      s.format === "cfs-fire-ban" && s.role === "service" && s.url === cfsFeed)
    return Math.max(0, cfsMaxAgeMs - (10 + 5) * MIN);
  return Math.max(3 * s.interval, 40) * MIN;
}
export function isDue(s,saved,pauses,now) {
  return s.verified && (s.resumeAfter??0)<=now && !pauses.has(new URL(s.url).hostname) &&
    (!saved.has(s.id)||saved.get(s.id).due<=now);
}
export function selectPrioritySources(registry,saved,pauses,now,limit,directory) {
  const byId=directory instanceof Map?directory:new Map(directory.map(p=>[p.id,p]));
  const eligible=registry.filter(s=>isDue(s,saved,pauses,now));
  const groups=[[],[],[],[]];
  const urgent=new Map();
  for(const s of eligible) {
    const pool=sourcePool(s), critical=criticalRegional(s,byId);
    urgent.set(s.id,critical);
    groups[pool].push(s);
  }
  // First pass gives a bounded priority advantage to critical direct sources.
  // Within a pool, oldest freshness deadline wins; older eligible peers
  // eventually overtake the bounded priority shift. Never-attempted entries
  // are admitted before retries so failures cannot monopolise the queue.
  const rank=(a,b)=>{
    const x=saved.get(a.id),y=saved.get(b.id);
    const neverX=!x?.attempted,neverY=!y?.attempted;
    if(neverX!==neverY) return neverX?-1:1;
    if(neverX&&neverY) return Number(urgent.get(b.id))-Number(urgent.get(a.id));
    const deadline=(s,r)=>(r.success||r.attempted)+renewalWindow(s,r)-
      (urgent.get(s.id)?(sourcePool(s)===0?5:30)*MIN:0);
    return deadline(a,x)-deadline(b,y) || (x.due-y.due) || (x.attempted-y.attempted);
  };
  groups.forEach(g=>g.sort(rank));
  const q=quotas(limit);
  const assigned=q.map((n,i)=>Math.min(n,groups[i].length));
  let spare=Math.min(limit,eligible.length)-assigned.reduce((a,b)=>a+b,0);
  // Reuse slots only when another lane has no eligible work; favour first-party
  // status, then other publishers, then the already registered search lanes.
  for(let i=0;i<4&&spare>0;i++){
    const n=Math.min(spare,groups[i].length-assigned[i]);assigned[i]+=n;spare-=n;
  }
  // Interleave lanes so a redirect-heavy request budget can't always exhaust
  // the run before the lower-priority lanes get their allocated chance.
  const selected=groups.flatMap((g,i)=>g.slice(0,assigned[i]).map((s,n)=>({s,slot:n/assigned[i],i})))
    .sort((a,b)=>a.slot-b.slot||a.i-b.i).map(x=>x.s);
  return {selected,counts:{
    selected:selected.length,
    selectedOfficialService:assigned[0],selectedOtherPublisher:assigned[1],
    selectedRegionalSearch:assigned[2],selectedWorldwideSearch:assigned[3],
    selectedCriticalRegional:selected.filter(s=>urgent.get(s.id)).length,
    dueOfficialService:groups[0].length,dueOtherPublisher:groups[1].length,
    dueRegionalSearch:groups[2].length,dueWorldwideSearch:groups[3].length,
  }};
}
export function failureDelayMs(source,previous) {
  const base=source.interval*MIN;
  const cap=Math.max(base,(sourcePool(source)===0?120:sourcePool(source)===1?360:720)*MIN);
  const prior=(Number.isFinite(previous?.attempted)&&Number.isFinite(previous?.due)&&previous.ok===0)
    ? Math.max(base,previous.due-previous.attempted) : base/2;
  // First failure leaves normal retry interval; subsequent failures back off.
  // A publisher's explicit retryAt remains an independent, higher lower bound.
  return Math.min(cap,Math.max(base,prior*2));
}
