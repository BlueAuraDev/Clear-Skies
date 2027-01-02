import {test} from "node:test";
import assert from "node:assert/strict";
import {transportReferences,brixtonReferencePairs,addReferencePair,findTransportReferences,validTransportSelection,toggleTransportSelection,readTransportSelection,transportStorageKey} from "../src/transport-references.ts";
test("exact station and same-name stop variants have distinct provider identities and scopes",()=>{
 assert.equal(transportReferences.length,7);
 assert.equal(new Set(transportReferences.map(p=>p.id)).size,7);
 assert.equal(findTransportReferences("SRH","rail")[0].code,"SRH");
 assert.deepEqual(findTransportReferences("Streatham Hill Station 255","bus").map(p=>p.code),["490001281C","490001281Q"]);
 assert.deepEqual(findTransportReferences("490001281B","bus")[0].routes,["133","201","333","417","N133","N137","P13"]);
 assert.deepEqual(findTransportReferences("brixton","bus").map(p=>p.code),["490001281A","490001281B","490000031P"]);
 assert.equal(findTransportReferences("Brixton","rail").length,0);
 assert.equal(findTransportReferences("unlisted railway station").length,0);
 for(const p of transportReferences){
  assert.equal(p.scope,"reference-only");
  assert.equal(p.country,"GB");
  assert.ok(["www.nationalrail.co.uk","tfl.gov.uk"].includes(new URL(p.url).hostname));
  assert.equal(p.listingVerifiedAt,"2026-12-22");
  assert.equal("level" in p,false);
 }
});
test("explicit selection is independent, allow-listed and does not silently select adjacent stops",()=>{
 const [rail,c,q]=transportReferences;
 assert.deepEqual(validTransportSelection(null),[]);
 assert.deepEqual(validTransportSelection([c.id,c.id,"unlisted",{},null]),[c.id]);
 assert.deepEqual(toggleTransportSelection([],c.id),[c.id]);
 assert.deepEqual(toggleTransportSelection([c.id],q.id),[c.id,q.id]);
 assert.deepEqual(toggleTransportSelection([c.id,q.id],c.id),[q.id]);
 assert.deepEqual(toggleTransportSelection([rail.id],"unknown"),[rail.id]);
 assert.deepEqual(readTransportSelection({getItem(k){assert.equal(k,transportStorageKey);return JSON.stringify([q.id]);}}),[q.id]);
 assert.deepEqual(readTransportSelection({getItem(){throw Error("storage disabled");}}),[]);
 assert.deepEqual(readTransportSelection({getItem(){return "{bad json}";}}),[]);
});

test("only an explicit two-way selection adds its verified outward and return boarding stop; no alighting or adjacent stop automatically saved",()=>{
 const a=brixtonReferencePairs[0],b=brixtonReferencePairs[1];
 assert.deepEqual(addReferencePair([],"via-a"),[a.outbound,a.return]);
 assert.deepEqual(addReferencePair([],"via-b"),[b.outbound,b.return]);
 assert.deepEqual(addReferencePair([a.outbound,a.return],"via-a"),[a.outbound,a.return]);
 assert.deepEqual(addReferencePair([],"invented"),[]);
 assert.equal(addReferencePair([],"via-a").includes(a.returnAlight),false);
 assert.deepEqual(a.routes,["109","159","250","45","N109"]);
 assert.deepEqual(b.routes,["133","N133"]);
});
