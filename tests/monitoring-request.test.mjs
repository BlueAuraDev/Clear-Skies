import assert from "node:assert/strict";
import test from "node:test";
import {monitoringReviewEligible,monitoringMessage,requestPayload,readRequests,rememberRequest,rememberFeedbackId,sendMonitoringReview} from "../shared/monitoring-request.mjs";
import {api} from "../server/api.mjs";
import {localDB} from "../server/local-db.mjs";
const place={id:"AU:sample",name:"Sample provider",country:"AU",info:false,watch:false,local:false,postcode:"1234",address:"Private",customer:"Not sent"};
const row=(sources=[])=>({id:place.id,sources});
const source=(extra={})=>({name:"Source",kind:"company",url:"https://publisher.example/",ok:false,checkedAt:null,...extra});

test("review offer never calls a failed, stale or configured operational source directory-only",()=>{
 assert(monitoringReviewEligible(place,row(),true));
 assert(monitoringReviewEligible(place,row([source({kind:"news",role:"fallback",readState:"unavailable"})]),true));
 assert(monitoringReviewEligible(place,row([source({report:true,role:"service"})]),true));
 for(const s of [source({kind:"status",readState:"unavailable"}),source({kind:"status",readState:"stale"}),source({pageRead:true,readState:"not_checked"}),source({role:"service",readState:"unconfirmed"}),source({kind:"company",feedUrl:"https://publisher.example/status",readState:"unavailable"})]){
  assert.equal(monitoringReviewEligible(place,row([s]),true),false);
 }
 assert(!monitoringReviewEligible(place,row(),false));assert(!monitoringReviewEligible(place,undefined,true));
 assert(!monitoringReviewEligible(place,{id:"another",sources:[]},true));
 assert(!monitoringReviewEligible({...place,info:true},row(),true));
 assert(!monitoringReviewEligible({...place,watch:true},row(),true));
 assert(!monitoringReviewEligible({...place,local:true},row(),true));
 assert(!monitoringReviewEligible(place,row(),true,false));
});

test("request payload is exact reviewed public information only, never user details, arbitrary description or pin state",()=>{
 const id=crypto.randomUUID();
 const body=requestPayload(place,id);
 assert.deepEqual(Object.keys(body).sort(),["category","id","images","message"]);
 assert.equal(body.category,"improvement");assert.deepEqual(body.images,[]);
 assert.equal(body.message,monitoringMessage(place));
 assert.match(body.message,/Sample provider/);assert.match(body.message,/AU:sample/);assert.match(body.message,/scope: AU/);
 assert(!JSON.stringify(body).includes("1234"));assert(!JSON.stringify(body).includes("Private"));assert(!JSON.stringify(body).includes("Not sent"));
 assert.throws(()=>requestPayload({...place,id:"AU:sample\nsecret"},id));
 assert.throws(()=>requestPayload({...place,name:"Sample\nextra"},id));
 assert.throws(()=>requestPayload(place,"invalid"));
});

test("receipt storage strips unrelated data, retains same pending id, and never replaces received request",()=>{
 const id=crypto.randomUUID(),other=crypto.randomUUID(),at=Date.now();
 const pending={id,state:"pending",at,address:"Private"};
 const p=rememberRequest(null,place.id,pending);
 assert.deepEqual(p[place.id],{id,state:"pending",at});
 assert.deepEqual(rememberRequest(p,place.id,{id:other,state:"pending",at}),p);
 const r=rememberRequest(p,place.id,{id,state:"received",at:at+100});
 assert.deepEqual(r[place.id],{id,state:"received",at:at+100});
 assert.deepEqual(rememberRequest(r,place.id,pending),r);
 assert.deepEqual(readRequests("bad"),{});
 assert.deepEqual(rememberFeedbackId(JSON.stringify([id,other,"bad"]),id),[id,other]);
});
test("no network is used by eligibility or receipt computation; explicit send only to existing feedback endpoint and validates matching receipt",async()=>{
 const id=crypto.randomUUID();let calls=0;
 const get=async(url,options)=>{
  calls++;assert.equal(url,"/api/feedback");assert.equal(options.method,"POST");
  assert.deepEqual(JSON.parse(options.body),requestPayload(place,id));
  assert(!options.headers.Authorization);
  return Response.json({id});
 };
 monitoringReviewEligible(place,row(),true);monitoringMessage(place);rememberRequest(null,place.id,{id,state:"pending",at:Date.now()});
 assert.equal(calls,0);
 assert.equal(await sendMonitoringReview(place,id,get),id);assert.equal(calls,1);
 await assert.rejects(sendMonitoringReview(place,id,async()=>Response.json({id:crypto.randomUUID()})),/Could not confirm/);
 await assert.rejects(sendMonitoringReview(place,id,async()=>new Response("",{status:429})),/wait a minute/);
 await assert.rejects(sendMonitoringReview(place,id,async()=>new Response("",{status:503})),/Retry the same/);
});

test("existing private feedback endpoint handles monitoring review retries without duplicate or provider enrolment",async(t)=>{
 const db=localDB(":memory:");t.after(()=>db.close());
 const id=crypto.randomUUID(),token=crypto.randomUUID(),origin="https://example.org";
 const call=(path,body,auth)=>api(new Request(origin+path,{method:body?"POST":"GET",headers:{Origin:origin,"Content-Type":"application/json",...(auth?{Authorization:"Bearer "+auth}:{})},body:body?JSON.stringify(body):undefined}),db,{CLEAR_SKIES_ADMIN_TOKEN:token});
 let attempts=0;
 const fetcher=(url,options)=>{attempts++;return call(url,JSON.parse(options.body));};
 await sendMonitoringReview(place,id,fetcher);await sendMonitoringReview(place,id,fetcher);
 assert.equal(attempts,2);
 assert.equal((await call("/api/admin/feedback")).status,401);
 const {items}=await (await call("/api/admin/feedback",undefined,token)).json();
 assert.equal(items.length,1);assert.equal(items[0].id,id);assert.equal(items[0].message,monitoringMessage(place));assert.equal(items[0].image_count,0);
 const status=(await (await call("/api/feedback/status",{ids:[id]})).json()).items[0];
 assert.equal(status.status,"received");assert(!("message" in status));
 assert.equal((await db.get("SELECT COUNT(*) n FROM provider_requests")).n,0);
 assert.equal((await db.get("SELECT COUNT(*) n FROM provider_reviews")).n,0);
 assert.equal((await db.get("SELECT COUNT(*) n FROM source_suggestions")).n,0);
 assert.equal((await db.get("SELECT COUNT(*) n FROM feed_checks")).n,0);
});
