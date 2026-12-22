// The existing feedback workflow records a single explicit improvement request.
// This is not a demand count, subscription, new provider, or a source status.
export const requestStorageKey="clear-skies.monitoring-requests.v1";
export const feedbackStorageKey="clear-skies.feedback-receipts";
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const providerId=/^[\w:.-]{1,180}$/;
export function publicProvider(place) {
 if(!place||place.local||place.info||place.watch||
   !["GB","ZA","AU","WW"].includes(place.country)||
   typeof place.id!=="string"||!providerId.test(place.id)||
   typeof place.name!=="string"||!place.name.trim()||place.name.length>160||/[\r\n<>\x00-\x1f]/.test(place.name))return null;
 return {id:place.id,name:place.name.trim(),country:place.country};
}
// Never infer "directory-only" from failed, stale, or missing source reads.
// This narrower UI predicate requires a current listing snapshot and no configured
// first-party operational source. News/publisher checks may still exist.
export function monitoringReviewEligible(place,row,current,serviceListing=true) {
 if(!current||!serviceListing||!publicProvider(place)||row?.id!==place.id||!Array.isArray(row.sources))return false;
 const operational=row.sources.some(s=>s && (
   s.kind==="status" ||
   !s.report && (s.pageRead || s.role==="service" && s.kind!=="news" ||
      s.kind==="company" && !!s.feedUrl)
 ));
 return !operational;
}
export function monitoringMessage(place) {
 const p=publicProvider(place);
 if(!p)throw Error("Public service listing unavailable");
 return "Monitoring review request\nProvider: "+p.name+"\nPublic provider ID: "+p.id+"\nCountry or scope: "+p.country+
 "\nPlease assess an appropriate first-party operational status or notices source before considering shared monitoring. This is a request, not a report of a service problem.";
}
export function requestPayload(place,id) {
 if(typeof id!=="string"||!uuid.test(id))throw Error("Invalid request reference");
 return {id,category:"improvement",message:monitoringMessage(place),images:[]};
}
export function readRequests(raw) {
 try{
  const value=typeof raw==="string"?JSON.parse(raw):raw;
  if(!value||typeof value!=="object"||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter(([id,r])=>providerId.test(id)&&r&&uuid.test(r.id)&&["pending","received"].includes(r.state)&&Number.isSafeInteger(r.at)&&r.at>0).map(([id,r])=>[id,{id:r.id,state:r.state,at:r.at}]));
 }catch{return {};}
}
export function rememberRequest(raw,provider,record) {
 const prior=readRequests(raw);
 if(!providerId.test(provider)||!record||!uuid.test(record.id)||!["pending","received"].includes(record.state)||!Number.isSafeInteger(record.at)||record.at<=0)return prior;
 // A received receipt wins over pending state and repeated attempts keep the
 // same generated id. Local storage is a convenience, not a global vote ledger.
 const old=Object.hasOwn(prior,provider)?prior[provider]:null;
 if(old&&old.id!==record.id||old?.state==="received")return prior;
 return Object.fromEntries([[provider,{id:record.id,state:record.state,at:record.at}],...Object.entries(prior).filter(([k])=>k!==provider)].slice(0,25));
}
export function rememberFeedbackId(raw,id) {
 let ids;
 try{ids=typeof raw==="string"?JSON.parse(raw):raw;}catch{}
 const prior=Array.isArray(ids)?ids.filter(v=>typeof v==="string"&&uuid.test(v)):[];
 return uuid.test(id)?[id,...prior.filter(v=>v!==id)].slice(0,25):prior.slice(0,25);
}
export async function sendMonitoringReview(place,id,fetcher=fetch) {
 const payload=requestPayload(place,id);
 const response=await fetcher("/api/feedback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store"});
 if(response.status===429)throw Error("Several requests arrived at once. Please wait a minute before retrying.");
 if(!response.ok)throw Error("Could not confirm delivery. Retry the same request.");
 const answer=await response.json();
 if(answer?.id!==id)throw Error("Could not confirm delivery. Retry the same request.");
 return id;
}
