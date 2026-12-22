import {test} from "node:test";
import assert from "node:assert/strict";
import {snapshot} from "../server/forecast.mjs";
import {currentServiceRow} from "../shared/incidents.mjs";
const now=Date.parse("2026-12-22T12:30:00Z"), stamp=now-60000;
const p={id:"AU:woolworths-au",country:"AU",name:"Woolworths",sector:"retail",news_aliases:["Woolworths"],coverage:"News",timezone:"Australia/Sydney"};
const feed=(id,role,owners,kind="news",extra={})=>({id,name:id,role,kind,owners,countries:["AU"],sectors:[],home:"https://example.org/"+id,url:"https://example.org/"+id,interval:30,...extra});
const check=(source,ok=true,extra={})=>({source,ok,success:stamp,attempted:now,lastAttemptOk:ok,data:{items:[]},...extra});
const broad=feed("general","national",["AU:other"]);
const food=feed("food-safety","publisher",["AU:fsanz"],"news",{sectors:["retail"]});
const search=feed("woolworths-search","fallback",[p.id]);
const own=feed("woolworths-updates","publisher",[p.id],"company");
const render=(checks,extra={})=>snapshot({places:[p],checks,now,...extra}).rows[0];
test("a shared national or sector feed cannot clear a failed, stale or absent provider-specific search",()=>{
 for(const checks of [[check(broad)],[check(broad),check(search,false)],[check(food),check(search,false)],
 [check(food),check(search,false,{lastAttemptOk:true})],[check(food)]]){
   const r=render(checks);
   assert.equal(r.level,-1);
   assert.equal(r.partial,true);
   assert.equal(r.checkedAt,null);
   assert.match(r.summary,/provider-specific source/i);
   assert.match(r.unknown,/not a check of this service/);
   assert.match(r.action,/Check the official provider page/);
   assert.doesNotMatch(r.summary,/no recent news|all clear/i);
 }
});
test("provider-specific success supports limited news reading, not an availability claim or silent 'nothing to do'",()=>{
 const r=render([check(broad),check(search)]);
 assert.equal(r.level,-2);assert.equal(r.partial,false);assert.equal(r.source,search.name);
 assert.match(r.summary,/provider-specific source/i);
 assert.match(r.unknown,/does not establish current service availability/);
 assert.match(r.action,/official provider page/);
 const publication=render([check(food),check(own)]);
 assert.equal(publication.level,-2);assert.match(publication.summary,/provider's publications/);
});
test("positive classified matching broad news is still surfaced, pending stays unconfirmed, official status scope unchanged",()=>{
 const item={url:"https://example.org/news",date:new Date(stamp).toISOString(),title:"Woolworths online service issue"};
 const signal={source:broad,success:stamp,item,report:{organisation:p.id,kind:"outage",can_use:"partly",data_at_risk:"no"},independentNews:true};
 const report=render([check(broad),check(search,false)],{signals:[signal]});
 assert.equal(report.level,1);assert.equal(report.currentIndependentOutageReport,true);
 const pending=render([check(broad),check(search,false)],{pending:new Set([p.id]),pendingNews:new Map([[p.id,new Set([broad.id])]])});
 assert.equal(pending.level,-1);assert.equal(pending.reviewPending,true);
 const service=feed("official","service",[p.id],"status");
 const place={...p,coverage:"Service feed and news"};
 const r=snapshot({places:[place],checks:[check(service,true,{data:{items:[],indicator:"none"}}),check(broad),check(search,false)],now}).rows[0];
 assert.equal(r.level,0);assert.match(r.summary,/lists no current problems/);
});

test("cached quiet row with unrelated current sector feed and unavailable provider search is normalised before display",()=>{
 const stampIso=new Date(stamp).toISOString();
 const old={id:p.id,level:-2,source:"Food standards",checkedAt:stampIso,evidence:"https://example.org/food",summary:"No recent news reports",action:"Nothing to do from these reports.",sources:[
 {name:"Food standards",kind:"news",role:"national",ok:true,readState:"read",checkedAt:stampIso},
 {name:"Provider search",kind:"news",role:"fallback",ok:false,readState:"unavailable",checkedAt:stampIso}]};
 const r=currentServiceRow(old,now,true);
 assert.equal(r.level,-1);assert.equal(r.checkedAt,null);assert.equal(r.sources,old.sources);
 assert.match(r.summary,/provider-specific/);assert.doesNotMatch(r.action,/Nothing to do/);
});
