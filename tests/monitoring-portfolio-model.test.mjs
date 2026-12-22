import test from "node:test";
import assert from "node:assert/strict";
import {modelPortfolio} from "../scripts/model-monitoring-portfolio.mjs";
const directory=["core","requested","later","no-feed","unwanted"].map(id=>({id,country:"GB",local:false}));
const entry=(id,owners,role="service",verified=true)=>({id,owners,role,countries:["GB"],verified});
const registry=[entry("shared",["core","requested"]),entry("unique",["later"]),entry("restricted",["no-feed"],"fallback"),entry("unknown",["no-feed"],"service",false)];
test("offline portfolio admits one shared source for repeated explicit requests; no identity, directory-only and capacity-pending stay separate",()=>{
 const result=modelPortfolio({directory,registry,coreIds:["core"],requestedIds:["requested","requested","later","no-feed"],allowSourceIds:new Set(["shared","unique","restricted"]),serviceCapacity:1,publisherCapacity:1});
 assert.equal(result.service,1);assert.deepEqual(result.sourceIds,["shared"]);
 const r=id=>result.rows.find(x=>x.id===id);
 assert.equal(r("core").state,"core-source-admitted"); assert.equal(r("requested").state,"requested-source-admitted");
 assert.equal(r("later").state,"requested-pending-capacity");
 assert.equal(r("no-feed").state,"requested-pending-verification");
 assert.equal(r("unwanted").state,"directory-only");
 assert.ok(!JSON.stringify(result).includes("restricted"));
 assert.ok(result.rows.every(x=>!Object.hasOwn(x,"user")));
});
