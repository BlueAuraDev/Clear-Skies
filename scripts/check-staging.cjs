// Run after pnpm build with an already available Playwright/Chrome.
// Built app, isolated synthetic API, no requests to production.
const {chromium}=require("playwright"), assert=require("node:assert/strict"), {spawn}=require("node:child_process"), path=require("node:path");
const root=path.resolve(__dirname,".."), base="http://127.0.0.1:4173", places=require("../shared/places.json").filter(p=>!p.local);
const now=()=>new Date().toISOString(), link=id=>"https://example.invalid/"+id;
const source=(name,id,at,extra={})=>({name,url:link(id),kind:"status",role:"service",ok:true,checkedAt:at,attemptedAt:at,readState:"read",indicator:"major",...extra});
function forecast(mode){
 const at=mode==="stale"?new Date(Date.now()-3600000).toISOString():mode==="staleClear"?new Date(Date.now()-25*60000).toISOString():["expiredClear","expiredPositive"].includes(mode)?new Date(Date.now()-8*60000).toISOString():now();
 const rows=places.map(p=>({id:p.id,level:-1,summary:"Synthetic unchecked listing",unknown:"Not verified",action:"Check the provider directly.",use:"unknown",confidence:"Awaiting a check",checkedAt:null,source:"Clear Skies",news:[],sources:[],partial:true}));
 function set(id,sources,extra={}){const r=rows.find(r=>r.id===id);assert.ok(r,id);Object.assign(r,{level:2,summary:"Synthetic test service change",action:"Check the official source before travel.",use:"partly",confidence:"Stated by the service",checkedAt:at,source:sources[0].name,sources,evidence:sources[0].url,partial:false},extra);}
 if(mode==="active"){
  set("AU:auspost",[source("Synthetic Australia Post status","auspost",at,{indicator:"minor",impactGeography:{country:"AU",nationwide:true}})],{summary:"Synthetic nationwide postal disruption."});
  set("AU:energex",[source("Synthetic Energex official source","energex",at)],{summary:"Synthetic SE Queensland outage."});
  set("AU:translink",[source("Synthetic TransLink source","translink",at,{kind:"company",indicator:"maintenance"})],{summary:"Synthetic Queensland planned maintenance."});
  set("AU:ptv",[source("Synthetic Victorian rail source","ptv",at,{indicator:"minor"})],{summary:"Synthetic Victorian regional disruption."});
  const article=link("telstra-report");
  set("AU:telstra",[source("Synthetic independent news","telstra-news",at,{kind:"news",role:"fallback",indicator:undefined}),source("Synthetic official Telstra status","telstra-status",at,{indicator:"none"})],{level:1,summary:"Synthetic possible report.",use:"unknown",currentIndependentOutageReport:true,news:[{source:"Synthetic independent news",title:"Synthetic classified report",url:article,date:at}],evidence:article});
  set("AU:commbank",[source("Synthetic official bank status","bank-status",at,{indicator:"none"}),source("Synthetic bank news","bank-news",at,{kind:"news",role:"fallback",indicator:undefined,matchingNewsPending:true})],{level:0,summary:"Official status has no current problems listed.",use:"yes",reviewPending:true});
  set("GB:national-rail",[source("Synthetic National Rail notices","rail",at,{kind:"company",pageRead:true,url:"https://www.nationalrail.co.uk/service-disruptions/",indicator:undefined,bulletins:[{label:"Synthetic Railway · disruption notice",detail:"Synthetic current route notice",url:"https://www.nationalrail.co.uk/disruptions/synthetic-route/"}]})],{level:-4,summary:"Published railway notices.",use:"unknown",confidence:"Official service page"});
 }
 if(["pendingClear","staleClear","expiredClear","freshClear","expiredPositive","freshPositive"].includes(mode)){
  const stamp=["expiredClear","expiredPositive"].includes(mode)?new Date(Date.now()-45*60000).toISOString():at;
  const positive=["expiredPositive","freshPositive"].includes(mode);
  const bank=source("Synthetic bank status "+mode,"bank-status",stamp,{indicator:positive?"major":"none",freshForMinutes:40});
  set("AU:commbank",[bank],{level:positive?2:0,summary:positive?"Synthetic confirmed interruption.":"Official status has no current problems listed.",use:positive?"partly":"yes",reviewPending:mode==="pendingClear",partial:false});
 }
 return {version:3,at,day:at.slice(0,10),daily:{clear:0,quiet:0,updates:0,pending:0,advisories:0},rows,groups:[],sectorNews:{}};
}
function useful(country,mode){
 const at=now();
 if(country!=="AU"||mode!=="active")return {version:1,country,checkedAt:at,cards:[],sources:[],references:[]};
 return {version:1,country,checkedAt:at,cards:[{category:"food",id:"synthetic-recall",title:"Synthetic food recall (fixture)",kind:"Food recall",scope:"Queensland and NSW only",collected:at,published:at.slice(0,10),action:"Check the named product and official notice.",source:"synthetic-source",url:link("synthetic-recall")}],sources:[{id:"synthetic-source",name:"Synthetic food publisher",url:link("food-source"),scope:"Australia recalls, affected locations vary",license:link("licence"),attribution:"Synthetic fixture, not current advice",state:"checked",checkedAt:at}],references:[]};
}
async function verify(browser,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
 let mode="active";
 await context.route("**/api/**",async route=>{const u=new URL(route.request().url());if(u.origin!==base)return route.abort();if(u.pathname==="/api/forecast")return route.fulfill({json:forecast(mode)});if(u.pathname==="/api/useful-today")return route.fulfill({json:useful(u.searchParams.get("country"),mode)});return route.fulfill({status:404,json:{}});});
 const page=await context.newPage();page.setDefaultTimeout(15000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
 try{
  await page.goto(base);await page.locator("#home-title").waitFor();await page.locator(".forecast-country select").selectOption("AU");
  const briefing=page.locator(".morning-briefing"), selector=page.getByLabel("My state or territory");
  await briefing.getByText("What you may need to act on today",{exact:true}).waitFor();await selector.selectOption("QLD");
  const national=briefing.locator(".briefing-section").filter({has:page.getByRole("heading",{name:"Australia-wide",exact:true})}),local=briefing.locator(".briefing-section").filter({has:page.getByRole("heading",{name:"Queensland and saved services",exact:true})});
  await national.getByText("Synthetic nationwide postal disruption.",{exact:true}).waitFor();await local.getByText("Synthetic SE Queensland outage.",{exact:true}).waitFor();
  assert.equal(await national.getByText("Synthetic SE Queensland outage.",{exact:true}).count(),0);assert.equal(await local.getByText("Synthetic Victorian regional disruption.",{exact:true}).count(),0);
  for(const title of ["Act now","Prepare today","Keep watch"])await local.getByRole("heading",{name:title,exact:true}).waitFor();
  assert.deepEqual(await local.locator(".briefing-group > h4").allTextContents(),["Act now","Prepare today","Keep watch"]);
  await local.getByText(/Synthetic official Telstra status lists no current problems/).waitFor();assert.equal(await local.getByRole("link",{name:/Synthetic official Telstra status/}).count(),1);assert.equal(await local.getByText(/Synthetic bank news/).count(),0);
  await page.reload();await local.getByText("Synthetic SE Queensland outage.",{exact:true}).waitFor();assert.equal(await selector.inputValue(),"QLD");
  await page.getByText("Synthetic food recall (fixture)",{exact:true}).waitFor();assert.equal(await page.getByText("Synthetic food recall (fixture)",{exact:true}).count(),1);
  await page.getByRole("link",{name:"All useful updates"}).click();await page.locator("#useful-title").waitFor();await page.getByText("Synthetic food recall (fixture)",{exact:true}).waitFor();assert.equal(await page.locator(".morning-briefing").count(),0);assert.equal(await page.locator(".useful-today").count(),1);
  await page.goto(base+"/#place/AU:commbank");await page.getByText(/Matching independent news is awaiting verification/).waitFor();
  await page.goto(base+"/#");await page.locator(".forecast-country select").selectOption("GB");await briefing.getByText("Synthetic current route notice",{exact:true}).waitFor();assert.equal(await selector.count(),0);assert.equal(await briefing.getByText("Synthetic SE Queensland outage.",{exact:true}).count(),0);
  await page.locator(".forecast-country select").selectOption("AU");assert.equal(await selector.inputValue(),"QLD");
  mode="empty";await page.evaluate(()=>window.dispatchEvent(new Event("provider-published")));await briefing.getByText("No actionable report verified in current checks",{exact:true}).waitFor();await briefing.getByText(/saved services lack a current verified service-status check/).waitFor();assert.equal(await briefing.locator(".briefing-item").count(),0);
  mode="stale";await page.evaluate(()=>window.dispatchEvent(new Event("provider-published")));await briefing.getByText("A current briefing is not available",{exact:true}).waitFor();assert.equal(await briefing.locator(".briefing-item").count(),0);
  // Regression: only CommBank saved. All three incomplete cases must be
  // visibly neutral even though the API's original row says clear.
  for(const fixture of ["pendingClear","staleClear","expiredClear","freshClear","expiredPositive","freshPositive"]){
   mode=fixture;
   await page.evaluate(()=>localStorage.setItem("clear-skies.pinned",JSON.stringify(["AU:commbank"])));
   await page.reload();
   const saved=page.locator("#home-saved");await saved.locator("summary").click();
   await saved.getByText(new RegExp("Synthetic bank status "+fixture)).waitFor();
   if(fixture==="freshClear"){
    await saved.getByText("All selected places checked clear",{exact:true}).waitFor();
    assert.equal(await saved.locator(".overall-dot.green").count(),1);
   }else if(fixture==="freshPositive"){
    await saved.getByText("Service issue reported",{exact:true}).waitFor();
    assert.equal(await saved.locator(".overall-dot.red").count(),1);
   }else{
    await saved.getByText("Overall status unconfirmed",{exact:true}).waitFor();
    assert.equal(await saved.locator(".overall-dot.green").count(),0);
    assert.equal(await saved.locator(".overall-dot.neutral").count(),1);
    assert.equal(await page.locator('.country-card[data-country="AU"] .pill.p0').count(),0);
   }
   if(["expiredPositive","freshPositive"].includes(fixture)){
    await page.goto(base+"/#place/AU:commbank");
    const detail=page.locator("dialog[open]");
    if(fixture==="expiredPositive"){
     await detail.getByText(/Last reported evidence:/).waitFor();
     await detail.getByText(/Last reported: Synthetic confirmed interruption/).waitFor();
     assert.equal(await detail.getByText(/Current report evidence:/).count(),0);
    }else{
     await detail.getByText(/Current report evidence:/).waitFor();
     assert.equal(await detail.getByText(/Last reported evidence:/).count(),0);
    }
    await page.goto(base+"/#");
   }
  }

  // Unified Help routes and static contacts are available with a stale/unavailable forecast.
  mode="stale";
  await page.goto(base+"/#help");
  await page.getByRole("heading",{name:"Help & feedback",exact:true}).waitFor();
  await page.getByRole("link",{name:"Ask a question or clarify an update"}).click();
  await page.getByRole("heading",{name:"Ask support",exact:true}).waitFor();
  await page.goto(base+"/#help");
  await page.getByRole("link",{name:"Report an issue or suggest an improvement"}).click();
  await page.getByRole("heading",{name:"Feedback",exact:true}).waitFor();
  await page.goto(base+"/#help");
  await page.getByRole("link",{name:"Request a provider"}).click();
  await page.locator("#my-places-title").waitFor();
  await page.goto(base+"/#help");
  await page.getByRole("link",{name:"Emergency contacts and official warnings",exact:true}).click();
  await page.locator("#emergency-title").waitFor();
  const countryChoice=page.getByLabel("Current country",{exact:true});
  assert.equal(await countryChoice.inputValue(),"");
  assert.equal(await page.locator('.emergency-page a[href^="tel:"]').count(),0);
  await countryChoice.selectOption("AU");
  await page.locator('.emergency-page a[href="tel:000"]').waitFor();
  assert.equal(await page.locator('.emergency-page a[href="tel:106"]').count(),0);
  const regionChoice=page.getByLabel("Current region (optional)",{exact:true});
  await regionChoice.selectOption("VIC");
  await page.locator('.emergency-page a[href="tel:132500"]').waitFor();
  await countryChoice.selectOption("GB");
  assert.equal(await regionChoice.inputValue(),"");
  await page.locator('.emergency-page a[href="tel:999"]').waitFor();
  await regionChoice.selectOption("NIR");
  assert.equal(await page.locator('.emergency-page a[href="tel:111"]').count(),0);
  await countryChoice.selectOption("ZA");
  assert.equal(await regionChoice.inputValue(),"");
  await page.locator('.emergency-page a[href="tel:10111"]').waitFor();
  await regionChoice.selectOption("WC");
  await page.getByRole("link",{name:/City of Cape Town contacts/}).waitFor();
  assert.equal(await page.locator('.emergency-page a[href="tel:107"]').count(),0);
  await page.goto(base+"/#");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,"Home overflow at "+viewport.width);assert.deepEqual(errors,[],"No page errors");
  console.log("Combined Home + Useful Today fixture browser passed",viewport);
 }finally{await context.close();}
}
(async()=>{
 const server=spawn(process.execPath,[path.join(root,"node_modules/vite/bin/vite.js"),"preview","--host","127.0.0.1","--port","4173","--strictPort"],{cwd:root,stdio:"inherit"});let browser;
 try{
  let ready=false;for(let i=0;i<60;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert.ok(ready,"Local built application did not start");
  browser=await chromium.launch({headless:true,executablePath:process.env.REVIEW_CHROMIUM||undefined});await verify(browser,{width:1440,height:900});await verify(browser,{width:390,height:844});
 }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
