import {useRef,useState} from "react";
import type {Place,Row} from "./types";
import {isServiceListing} from "./service-directory";
import {monitoringReviewEligible,monitoringMessage,readRequests,rememberRequest,rememberFeedbackId,requestStorageKey,feedbackStorageKey,sendMonitoringReview,type MonitoringReceipt} from "../shared/monitoring-request.mjs";
import "./monitoring-request.css";
function readLocal():Record<string,MonitoringReceipt> {
 try{return readRequests(localStorage.getItem(requestStorageKey));}catch{return {};}
}
function storeLocal(place:Place,record:MonitoringReceipt) {
 let next:Record<string,MonitoringReceipt>;
 try {
  next=rememberRequest(localStorage.getItem(requestStorageKey),place.id,record);
  localStorage.setItem(requestStorageKey,JSON.stringify(next));
 } catch {return {record,stored:false};}
 return {record:next[place.id]??record,stored:true};
}
function storeFeedback(id:string) {
 try {
  const next=rememberFeedbackId(localStorage.getItem(feedbackStorageKey),id);
  localStorage.setItem(feedbackStorageKey,JSON.stringify(next));
  return true;
 }catch{return false;}
}
export function MonitoringRequest({place,row,current}:{place:Place;row:Row;current:boolean}){
 const [record,setRecord]=useState<MonitoringReceipt|undefined>(()=>readLocal()[place.id]);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[feedbackSaved,setFeedbackSaved]=useState(()=>{
  const prior=readLocal()[place.id];
  if(prior?.state!=="received")return true;
  try{const ids=JSON.parse(localStorage.getItem(feedbackStorageKey)||"[]");return Array.isArray(ids)&&ids.includes(prior.id);}catch{return false;}
 });
 const inFlight=useRef(false);
 const eligible=monitoringReviewEligible(place,row,current,isServiceListing(place));
 if(!eligible&&!record)return null;
 async function submit(){
  if(inFlight.current||!eligible||record?.state==="received")return;
  inFlight.current=true;setBusy(true);setError("");
  try{
   const existing=readLocal()[place.id]??record;
   if(existing?.state==="received"){setRecord(existing);setFeedbackSaved(storeFeedback(existing.id));return;}
   const thisRequest=existing??{id:crypto.randomUUID(),state:"pending" as const,at:Date.now()};
   const kept=storeLocal(place,thisRequest).record;
   setRecord(kept);
   if(kept.state==="received"){setFeedbackSaved(storeFeedback(kept.id));return;}
   const id=await sendMonitoringReview(place,kept.id);
   const confirmed=storeLocal(place,{id,state:"received",at:Date.now()}).record;
   setRecord(confirmed);
   setFeedbackSaved(storeFeedback(id));
   setOpen(false);
  }catch(e){setError(e instanceof TypeError?"Could not reach Clear Skies. Retry the same request when you have a connection.":e instanceof Error?e.message:"Could not confirm delivery. Retry the same request.");}
  finally{inFlight.current=false;setBusy(false);}
 }
 return <section className="monitoring-request" aria-labelledby="monitoring-request-title">
  <h3 id="monitoring-request-title">Service monitoring review</h3>
  {record?.state==="received"?<>
   <p role="status"><strong>Requested</strong> · received {new Date(record.at).toLocaleDateString("en-GB")}.</p>
   <p>Thank you. The team can review the provider and an appropriate source. This does not confirm monitoring is enabled or that the service is available.</p>
   <p><a href="#feedback">Check your feedback updates</a>. {feedbackSaved?"":"Your browser could not save the reference. Keep it to check the outcome."}</p>
   <details><summary>Private feedback reference</summary><p>{record.id}</p></details>
  </>:eligible?<>
   <p>No configured first-party operational feed is shown for this listing. Existing news or information checks may still run. Pinning is local; a separate request asks the team to review shared monitoring for everyone.</p>
   {!open?<button type="button" className="pin" onClick={()=>setOpen(true)}>{record?.state==="pending"?"Review and retry monitoring request":"Request monitoring review"}</button>:<>
    <p>Only the following public listing details and the fixed request text will go to the private feedback inbox. No postcode, address, identity, attachments or account details are sent.</p>
    <pre className="monitoring-review-text">{monitoringMessage(place)}</pre>
    <div className="monitoring-actions">
     <button type="button" className="primary" disabled={busy} onClick={()=>void submit()}>{busy?"Sending…":record?.state==="pending"?"Retry same request":"Confirm and send request"}</button>
     <button className="pin" type="button" disabled={busy} onClick={()=>{setOpen(false);setError("");}}>Cancel</button>
    </div>
    {error&&<p role="alert">{error} No monitoring enrolment has been confirmed.</p>}
   </>}
  </>:<p>Monitoring request delivery was not confirmed. The listing's current feed state has changed or the forecast is not current; check the official sources above. Do not infer service availability from this request.</p>}
 </section>;
}
