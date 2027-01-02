// Run after pnpm build with an already available Playwright/Chrome.
// Built app, isolated synthetic API, no requests to production.
// Composite next release review: #11 safety, new install/setup, Help, emergency and sources.
const {chromium}=require("playwright"), assert=require("node:assert/strict"), {spawn}=require("node:child_process"), path=require("node:path");
const root=path.resolve(__dirname,".."), base="http://127.0.0.1:4173", places=require("../shared/places.json").filter(p=>!p.local);
const now=()=>new Date().toISOString(), link=id=>"https://example.invalid/"+id;
const fsaExamples=[
 {id:"FSA-AA-101-2026",title:"Synthetic FSA England-only recall (fixture)",scope:"England",countries:["GB-ENG"],updated:"2026-12-18T18:30:00Z",time:"18:30"},
 {id:"FSA-AA-102-2026",title:"Synthetic FSA Wales and Scotland recall (fixture)",scope:"Wales, Scotland",countries:["GB-WLS","GB-SCT"],updated:"2026-12-18T19:15:00Z",time:"19:15"},
];
let fsaCards=[],fsaAnnouncements=[],fsaPublisher;
async function prepareFsaFixture(){
 const {parseFsa}=await import("../server/useful-today.mjs"),{parseFeed}=await import("../server/feed.mjs"),{snapshot}=await import("../server/forecast.mjs");
 const source=require("../shared/feeds.json").find(s=>s.id==="fsa-publisher"),place=places.find(p=>p.id==="GB:fsa");
 const fixtureNow=Date.parse("2026-12-22T10:50:00Z");
 const input={meta:{publisher:"Food Standards Agency",license:"http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"},items:fsaExamples.map(e=>({
  notation:e.id,title:e.title,created:"2026-12-17",modified:e.updated,status:{"@id":"http://data.food.gov.uk/codes/alerts/def/status/published"},alertURL:"https://alerts.food.gov.uk/news-alerts/alert/"+e.id,country:e.countries.map(code=>({"@id":"http://example/"+code}))
 }))};
 fsaCards=parseFsa(input,fixtureNow);
 const data=parseFeed(source,JSON.stringify(input),fixtureNow);
 const row=snapshot({now:fixtureNow,places:[place],checks:[{source,data,ok:true,success:fixtureNow}]}).rows[0];
 fsaPublisher=row.sources[0];fsaAnnouncements=fsaPublisher.announcements;
 assert.equal(fsaCards.length,2);assert.equal(fsaAnnouncements.length,2);
}
const source=(name,id,at,extra={})=>({name,url:link(id),kind:"status",role:"service",ok:true,checkedAt:at,attemptedAt:at,readState:"read",indicator:"major",...extra});
function forecast(mode){
 const at=mode==="stale"?new Date(Date.now()-3600000).toISOString():mode==="staleClear"?new Date(Date.now()-25*60000).toISOString():["expiredClear","expiredPositive"].includes(mode)?new Date(Date.now()-8*60000).toISOString():now();
 const rows=places.map(p=>({id:p.id,level:-1,summary:"Synthetic unchecked listing",unknown:"Not verified",action:"Check the provider directly.",use:"unknown",confidence:"Awaiting a check",checkedAt:null,source:"Clear Skies",news:[],sources:[],partial:true}));
 function set(id,sources,extra={}){const r=rows.find(r=>r.id===id);assert.ok(r,id);Object.assign(r,{level:2,summary:"Synthetic test service change",action:"Check the official source before travel.",use:"partly",confidence:"Stated by the service",checkedAt:at,source:sources[0].name,sources,evidence:sources[0].url,partial:false},extra);}
 if(mode==="active"){
  // A sector listing may carry a previous timestamp even when the publisher has no successful read.
  set("AU:arpansa",[source("Synthetic publisher","info",null,{kind:"news",role:"publisher",ok:false,readState:"unavailable",attemptedAt:at,indicator:undefined})],
   {level:-4,confidence:"Sector watch",partial:true,use:"unknown",evidence:undefined,summary:"Information only.",checkedAt:new Date(Date.now()-14*86400000).toISOString()});
  set("AU:auspost",[source("Synthetic Australia Post status","auspost",at,{indicator:"minor",impactGeography:{country:"AU",nationwide:true}})],{summary:"Synthetic nationwide postal disruption."});
  set("AU:energex",[source("Synthetic Energex official source","energex",at)],{summary:"Synthetic SE Queensland outage."});
  set("AU:translink",[source("Synthetic TransLink source","translink",at,{kind:"company",indicator:"maintenance"})],{summary:"Synthetic Queensland planned maintenance."});
  set("AU:ptv",[source("Synthetic Victorian rail source","ptv",at,{indicator:"minor"})],{summary:"Synthetic Victorian regional disruption."});
  set("GB:tfl",[source("Synthetic London publisher","london",at)],{summary:"Synthetic London transport disruption."});
  set("GB:scotrail",[source("Synthetic Scotland publisher","scotland",at)],{summary:"Synthetic Scotland rail disruption."});
  set("ZA:cape-town-electricity",[source("Synthetic Cape Town publisher","cape-town",at)],{summary:"Synthetic Cape Town service disruption."});
  set("ZA:city-power",[source("Synthetic Johannesburg publisher","joburg",at)],{summary:"Synthetic Johannesburg service disruption."});
  set("AU:nsw-rfs",[source("Synthetic official local map","local-map",at,{kind:"company",indicator:"advisory"})],{level:-3,summary:"NSW RFS lists local notices. Synthetic map-only item.",use:"unknown"});
  const actText="The ACT Emergency Services Agency response incident list was read. It is not a public warning feed or an all-clear; use the official map and alerts for your area.";
  set("AU:act-esa",[source("Synthetic ACT response list","act-response",at,{kind:"company",role:"publisher",indicator:"advisory",freshForMinutes:12,pageRead:true,advisoryText:actText,bulletins:[{label:"ACT response incident · GRASS FIRE",detail:"Synthetic locality · listed "+at+" · not a public warning."}]})],{level:-3,summary:actText,use:"unknown",confidence:"Official local notices"});
  set("GB:fsa",[{...fsaPublisher,checkedAt:at,attemptedAt:at,readState:"read",ok:true,announcements:fsaAnnouncements}],{level:-3,summary:"Official published food recall notices, not service availability.",use:"unknown",confidence:"Official local notices"});
  const article=link("telstra-report");
  set("AU:telstra",[source("Synthetic independent news","telstra-news",at,{kind:"news",role:"fallback",indicator:undefined}),source("Synthetic official Telstra status","telstra-status",at,{indicator:"none"})],{level:1,summary:"Synthetic possible report.",use:"unknown",currentIndependentOutageReport:true,news:[{source:"Synthetic independent news",title:"Synthetic classified report",url:article,date:at}],evidence:article});
  set("AU:commbank",[source("Synthetic official bank status","bank-status",at,{indicator:"none"}),source("Synthetic bank news","bank-news",at,{kind:"news",role:"fallback",indicator:undefined,matchingNewsPending:true})],{level:0,summary:"Official status has no current problems listed.",use:"yes",reviewPending:true});
  set("GB:national-rail",[source("Synthetic National Rail notices","rail",at,{kind:"company",pageRead:true,url:"https://www.nationalrail.co.uk/service-disruptions/",indicator:undefined,bulletins:[{label:"Synthetic Railway · disruption notice",detail:"Synthetic current route notice",url:"https://www.nationalrail.co.uk/disruptions/synthetic-route/"}]})],{level:-4,summary:"Published railway notices.",use:"unknown",confidence:"Official service page"});
 }
 if(["hazardsActive","hazardsZero","hazardsExpired"].includes(mode)){
  const active=mode==="hazardsActive",expired=mode==="hazardsExpired";
  const checked=expired?new Date(Date.now()-21*60000).toISOString():at;
  const govPage="https://www.gov.uk/alerts/current-alerts";
  const stamp="Sent "+at.slice(0,10)+" "+at.slice(11,16)+" UTC";
  const bullet=(scope,testNotice=false)=>({label:"Emergency phone alert",detail:scope+" · "+stamp+". Synthetic fixture only.",url:govPage,emergencyAlert:{scope,broadcastDate:stamp,testNotice}});
  const gov=source("GOV.UK Emergency Alerts Service","gov-fixture",checked,{url:govPage,feedUrl:govPage,kind:"company",role:"service",indicator:"advisory",pageRead:true,freshForMinutes:20,bulletins:active||expired?[bullet("London"),bullet("Wales"),bullet("Example Borough")]:[]});
  set("GB:emergency-alerts",[gov],{level:-3,use:"unknown",summary:active?"Synthetic current phone-alert list.":"Synthetic checked list or expired evidence.",confidence:"Official notices"});
  const cfsPage="https://cfs.sa.gov.au/warnings-restrictions/restrictions/total-fire-bans-ratings/",cfsFeed="https://data.eso.sa.gov.au/prod/cfs/criimson/fireDangerRating.xml";
  const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Adelaide",year:"numeric",month:"2-digit",day:"2-digit"}).format(Date.parse(at));
  const next=new Date(Date.parse(date+"T00:00:00Z")+86400000).toISOString().slice(0,10);
  let midnight=Date.parse(next+"T00:00:00Z");
  const adelaideOffset=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Adelaide",timeZoneName:"longOffset"});
  for(let i=0;i<2;i++){const offset=adelaideOffset.formatToParts(midnight).find(p=>p.type==="timeZoneName").value.slice(3);midnight=Date.parse(next+"T00:00:00"+offset);}
  const districts=["Mount Lofty Ranges","Kangaroo Island","Mid North","Yorke Peninsula","Murraylands","Riverland","Upper South East","Lower South East","Flinders","North East Pastoral","Eastern Eyre Peninsula","North West Pastoral","Lower Eyre Peninsula","West Coast"].map(name=>({name,rating:["Yorke Peninsula","Eastern Eyre Peninsula","Lower Eyre Peninsula"].includes(name)?"Catastrophic":"Extreme",ban:true}));
  const cfs=source("SA CFS fire danger and total fire ban schedule","cfs-fixture",checked,{kind:"company",role:"service",indicator:"advisory",url:cfsPage,feedUrl:cfsFeed,pageRead:true,freshForMinutes:20,cfsSchedule:{localDate:date,localExpiryDate:next,expiresAt:expired?new Date(Date.now()-60000).toISOString():new Date(midnight).toISOString(),issuedAt:checked,districts:active||expired?districts:[]}});
  set("AU:sa-cfs",[cfs],{level:-3,use:"unknown",summary:"Synthetic dated district schedule.",confidence:"Official notices"});
  const portal=source("Synthetic Ofgem FIT portal","ofgem-fixture",checked,{kind:"company",role:"service",indicator:active?"advisory":"none",pageRead:true,scope:"Ofgem scheme portal: Feed-in Tariffs",url:"https://www.ofgem.gov.uk/environmental-and-social-schemes/feed-tariffs-fit/electricity-suppliers"});
  set("GB:ofgem",[portal],{level:active?-3:-1,use:"unknown",summary:"Synthetic named FIT portal notice, not electricity supply.",action:"Check the named scheme only.",confidence:active?"Official scheme portal notices":"Awaiting a check"});
  const news=source("Synthetic general news","general-news",at,{kind:"news",role:"national",indicator:undefined});
  const failed=source("Synthetic Thames Water search","water-search",null,{kind:"news",role:"fallback",indicator:undefined,ok:false,readState:"unavailable",attemptedAt:at});
  set("GB:thames-water",[news,failed],{level:-2,use:"unknown",summary:"Legacy quiet news fixture.",action:"Nothing to do from these reports.",partial:false});
 }
 if(["pendingClear","staleClear","expiredClear","freshClear","expiredPositive","freshPositive","failedCheck"].includes(mode)){
  const stamp=["expiredClear","expiredPositive"].includes(mode)?new Date(Date.now()-45*60000).toISOString():mode==="failedCheck"?new Date(Date.now()-20*60000).toISOString():at;
  const positive=["expiredPositive","freshPositive"].includes(mode);
  const bank=source("Synthetic bank status "+mode,"bank-status",stamp,{indicator:positive?"major":"none",freshForMinutes:40,...(mode==="failedCheck"?{ok:false,readState:"unavailable",attemptedAt:at}:{})});
  set("AU:commbank",[bank],{level:positive?2:0,summary:positive?"Synthetic confirmed interruption.":"Official status has no current problems listed.",use:positive?"partly":"yes",reviewPending:mode==="pendingClear",partial:false});
 }
 return {version:3,at,day:at.slice(0,10),daily:{clear:0,quiet:0,updates:0,pending:0,advisories:0},rows,groups:[],sectorNews:{}};
}
function useful(country,mode){
 const at=now();
 if(mode==="active"&&country==="GB")return {version:1,country,checkedAt:at,cards:fsaCards.map(c=>({...c,collected:at})),sources:[{id:"fsa",name:"Synthetic FSA official notices",url:"https://alerts.food.gov.uk/",scope:"England, Wales and Northern Ireland",license:"https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",attribution:"Synthetic fixture, not current advice",state:"checked",checkedAt:at}],references:[]};
 if(country!=="AU"||mode!=="active")return {version:1,country,checkedAt:at,cards:[],sources:[],references:[]};
 return {version:1,country,checkedAt:at,cards:[{category:"food",id:"synthetic-recall",title:"Synthetic food recall (fixture)",kind:"Food recall",scope:"Queensland and NSW only",collected:at,published:at.slice(0,10),action:"Check the named product and official notice.",source:"synthetic-source",url:link("synthetic-recall")}],sources:[{id:"synthetic-source",name:"Synthetic food publisher",url:link("food-source"),scope:"Australia recalls, affected locations vary",license:link("licence"),attribution:"Synthetic fixture, not current advice",state:"checked",checkedAt:at}],references:[]};
}
async function isolateApi(context,getMode,requests=[]){
 await context.route("**/api/**",async route=>{const u=new URL(route.request().url());if(u.origin!==base)return route.abort();requests.push(u.pathname+u.search);if(u.pathname==="/api/forecast")return route.fulfill({json:forecast(getMode())});if(u.pathname==="/api/useful-today")return route.fulfill({json:useful(u.searchParams.get("country"),getMode())});return route.fulfill({status:404,json:{}});});
}
async function openDisclosure(details) {
 await details.waitFor({state:"attached"});
 if(await details.getAttribute("open")===null)await details.locator(":scope > summary").click();
}
// Explicit enlarged user text, not a screenshot-only approximation. Keep
// natural vertical scrolling and verify each label remains within its control.
async function verifyKeyboardFocus(page,width,scale) {
 await page.locator("a.skip").focus();
 const seen=new Set();let emergency=false,telstra=false;
 for(let i=0;i<90;i++){
  await page.keyboard.press("Tab");
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const focus=await page.evaluate(()=>{
   const e=document.activeElement,nav=document.querySelector(".mobile-tabs");
   if(!e||e===document.body||e.classList.contains("skip"))return null;
   const box=e.getBoundingClientRect(),bar=nav.getBoundingClientRect(),inNav=nav.contains(e);
   const top=inNav?bar.top:0,bottom=inNav?bar.bottom:bar.top;
   const available=bottom-top,visible=Math.max(0,Math.min(box.bottom,bottom)-Math.max(box.top,top));
   const text=(e.getAttribute("aria-label")||e.textContent||"").trim().slice(0,100);
   const key=Array.from(document.querySelectorAll("*")).indexOf(e)+"|"+e.tagName+"|"+text;
   return {key,text,tag:e.tagName,safe:box.width>0&&box.height>0&&visible>0&&(box.height>available?visible>=Math.min(44,available)-2:box.top>=top-2&&box.bottom<=bottom+2),emergency:e.matches('a[href="#emergency"]'),telstra:e.tagName==="SUMMARY"&&/Telstra/i.test(text),box:{top:box.top,bottom:box.bottom},top,bottom,visible};
  });
  if(!focus||seen.has(focus.key))break;
  seen.add(focus.key);
  assert(focus.safe,"keyboard focus obscured "+width+" at "+scale+" Tab "+i+": "+JSON.stringify(focus));
  emergency=emergency||focus.emergency;telstra=telstra||focus.telstra;
 }
 assert(emergency&&telstra,"Keyboard sequence must reach emergency link and Telstra disclosure at "+width+" / "+scale);
 // User scrolling remains in their control; the focus handler must not
 // continuously reposition the document after a wheel gesture.
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.mouse.move(5,150);await page.mouse.wheel(0,450);
 await page.waitForFunction(()=>window.scrollY>0);
}
async function verifyTextScaling(page,viewport){
 const standard=await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize);
 const baseSize=parseFloat(standard);
 for(const width of [390,320])for(const scale of [1,1.25,1.5,2]){
  await page.setViewportSize({width,height:844});
  await page.evaluate(size=>{document.documentElement.style.fontSize=size+"px";window.scrollTo(0,0);},baseSize*scale);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const geometry=await page.evaluate(()=>{
   const rect=e=>e.getBoundingClientRect(), root=document.documentElement;
   const inside=(inner,outer)=>inner.left>=outer.left-2&&inner.right<=outer.right+2&&inner.top>=outer.top-2&&inner.bottom<=outer.bottom+2;
   const select=document.querySelector(".forecast-country select"), css=getComputedStyle(select),ctx=document.createElement("canvas").getContext("2d");
   ctx.font=css.fontWeight+" "+css.fontSize+" "+css.fontFamily;
   const maxText=Math.max(...Array.from(select.options,o=>ctx.measureText(o.textContent.trim()).width));
   const available=select.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-24;
   const nav=document.querySelector(".mobile-tabs");
   const labels=[...nav.querySelectorAll(".mobile-tab-label")];
   const labelRects=labels.map(rect);
   const overlap=labelRects.some((r,i)=>labelRects.some((s,j)=>j>i&&r.left<s.right-1&&r.right>s.left+1&&r.top<s.bottom-1&&r.bottom>s.top+1));
   const indicators=[...document.querySelectorAll(".briefing-indicator")];
   const indicatorOverflow=indicators.some(e=>e.scrollWidth>e.clientWidth+2||!inside(rect(e.querySelector(".briefing-indicator-label")),rect(e)));
   const navFits=labels.every(e=>inside(rect(e),rect(e.closest("a")))&&e.scrollWidth<=e.clientWidth+2);
   const reserved=parseFloat(getComputedStyle(document.body).paddingBottom);
   return {maxText,available,overlap,navFits,indicatorOverflow,reserved,navHeight:rect(nav).height,pageWidth:root.scrollWidth,viewport:innerWidth};
  });
  assert(geometry.maxText<=geometry.available+2,"country option text clipped "+width+" at "+scale+": "+JSON.stringify(geometry));
  assert(geometry.navFits&&!geometry.overlap,"navigation labels overlap "+width+" at "+scale+": "+JSON.stringify(geometry));
  assert(!geometry.indicatorOverflow,"indicator overflow "+width+" at "+scale+": "+JSON.stringify(geometry));
  assert(geometry.pageWidth<=geometry.viewport+2,"horizontal page overflow "+width+" at "+scale+": "+JSON.stringify(geometry));
  assert(geometry.reserved>=geometry.navHeight-2,"fixed navigation obscures document bottom "+width+" at "+scale+": "+JSON.stringify(geometry));
  if(scale===1||scale===2)await verifyKeyboardFocus(page,width,scale);
 }
 await page.setViewportSize(viewport);await page.evaluate(()=>{document.documentElement.style.fontSize="";window.scrollTo(0,0);});
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function verify(browser,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
 // Established-user fixture explicitly chooses pins; true first-run/skip are tested separately below.
 await context.addInitScript(()=>{
  if(localStorage.getItem("clear-skies.pinned")===null)localStorage.setItem("clear-skies.pinned",JSON.stringify(["AU:telstra","AU:commbank"]));
  if(localStorage.getItem("clear-skies.setup.v1")===null)localStorage.setItem("clear-skies.setup.v1",JSON.stringify({version:1,savedCountries:["GB","ZA","AU"],byCountry:{},skipped:true}));
 });
 let mode="active";
 await isolateApi(context,()=>mode);
 const page=await context.newPage();page.setDefaultTimeout(15000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
 try{
  await page.goto(base);await page.locator("#home-title").waitFor();await page.locator(".forecast-country select").selectOption("AU");
  const briefing=page.locator(".morning-briefing"), selector=briefing.locator(".briefing-location select");
  await briefing.getByText("Today's actions",{exact:true}).waitFor();await selector.selectOption("QLD");
  const local=briefing.locator(".briefing-section").first();
  assert.equal(await local.locator(".briefing-group > ul > .briefing-item:visible").count(),1);
  if(viewport.width===390){
    const urgent=local.locator(".briefing-act .briefing-item h4").first();
    await urgent.waitFor();await page.evaluate(()=>window.scrollTo(0,0));
    const box=await urgent.boundingBox();const bottom=await page.locator(".mobile-tabs").boundingBox();
    assert(box&&bottom&&box.y+box.height<=bottom.y+2,"First urgent headline must fit above bottom navigation at 390px");
    await verifyTextScaling(page,viewport);
    const restored=await urgent.boundingBox(),restoredNav=await page.locator(".mobile-tabs").boundingBox();
    assert(restored&&restoredNav&&restored.y+restored.height<=restoredNav.y+2,"Standard urgent headline must remain visible after scaling");
  }

  assert.equal(await local.locator(".briefing-prepare .briefing-first").getAttribute("open"),null);
  await openDisclosure(local.locator(".briefing-prepare .briefing-first"));
  await openDisclosure(local.locator(".briefing-prepare .briefing-more"));
  await local.getByText("Synthetic nationwide postal disruption.",{exact:true}).waitFor();await local.getByText("Synthetic SE Queensland outage.",{exact:true}).waitFor();
  assert.match(await local.locator(".briefing-item").filter({hasText:"Synthetic nationwide postal disruption."}).locator(".briefing-area").textContent(),/Nationwide impact/);
  assert.match(await local.locator(".briefing-item").filter({hasText:"Synthetic SE Queensland outage."}).locator(".briefing-area").textContent(),/Queensland/);assert.equal(await local.getByText("Synthetic Victorian regional disruption.",{exact:true}).count(),0);
  for(const title of ["Act now","Prepare today","Keep watch"])await local.getByRole("heading",{name:title,exact:true}).waitFor();
  assert.deepEqual(await local.locator(".briefing-group:not([hidden]) > h4").allTextContents(),["Act now","Prepare today","Keep watch"]);
  assert.equal(await local.locator(".briefing-indicators .briefing-indicator").count(),4);
  assert((await local.locator(".briefing-group > ul > .briefing-item").count())<=3);
  const mapNotes=briefing.locator("details").filter({has:page.getByText("Local notices and maps (1)",{exact:true})});
  assert.equal(await mapNotes.getAttribute("open"),null);assert.equal(await local.getByText(/Synthetic map-only item/).count(),0);
  await mapNotes.locator("summary").click();await mapNotes.getByRole("link",{name:/official notices/}).waitFor();await mapNotes.locator("summary").click();
  assert.equal(await briefing.locator(".emergency-notice").count(),0);
  await openDisclosure(local.locator(".briefing-watch .briefing-first"));await local.getByText(/Synthetic official Telstra status lists no current problems/).waitFor();await openDisclosure(local.locator(".briefing-watch .briefing-source"));assert.equal(await local.getByRole("link",{name:/Synthetic official Telstra status/}).count(),1);assert.equal(await local.getByText(/Synthetic bank news/).count(),0);
  await page.reload();await local.getByText("Synthetic SE Queensland outage.",{exact:true}).waitFor();assert.equal(await selector.inputValue(),"QLD");
  await openDisclosure(page.locator(".useful-home-disclosure"));await page.getByText("Synthetic food recall (fixture)",{exact:true}).waitFor();assert.equal(await page.getByText("Synthetic food recall (fixture)",{exact:true}).count(),1);
  await page.getByRole("link",{name:"All useful updates"}).click();await page.locator("#useful-title").waitFor();await page.getByText("Synthetic food recall (fixture)",{exact:true}).waitFor();assert.equal(await page.locator(".morning-briefing").count(),0);assert.equal(await page.locator(".useful-today").count(),1);
  await page.goto(base+"/#place/AU:commbank");await page.getByText(/Matching independent news is awaiting verification/).waitFor();
  await page.goto(base+"/#");assert.equal(await briefing.locator(".briefing-item").filter({hasText:"ACT response incident"}).count(),0);
  await page.goto(base+"/#place/AU:act-esa");const actDetail=page.locator("dialog[open]");
  await actDetail.getByText(/not a public warning feed or an all-clear/).first().waitFor();await actDetail.getByText(/not a public warning\./).first().waitFor();
  await page.goto(base+"/#");await page.locator(".forecast-country select").selectOption("GB");await openDisclosure(briefing.locator(".briefing-prepare .briefing-first"));await briefing.getByText("Synthetic current route notice",{exact:true}).waitFor();assert.equal(await briefing.locator(".briefing-location select option[value=QLD]").count(),0);assert.equal(await briefing.getByText("Synthetic SE Queensland outage.",{exact:true}).count(),0);
  const gbRegion=briefing.locator(".briefing-location select");await gbRegion.waitFor({state:"attached"});assert.equal(await gbRegion.inputValue(),"");
  async function checkFsaCards(){
   for(const e of fsaExamples){
    const card=page.locator(".useful-card").filter({has:page.getByRole("heading",{name:e.title,exact:true})});
    await card.waitFor();
    assert.equal(await card.count(),1);
    await card.getByText(e.scope,{exact:true}).waitFor();
    assert.equal(await card.locator(".useful-source a").getAttribute("href"),"https://alerts.food.gov.uk/news-alerts/alert/"+e.id);
    await card.getByText(new RegExp("Published 17 Dec 2026.*Updated 18 Dec.*"+e.time+" (?:UTC|GMT)")).waitFor();
   }
  }
  await openDisclosure(page.locator(".useful-home-disclosure"));await checkFsaCards();
  await page.getByRole("link",{name:"All useful updates"}).click();await page.locator("#useful-title").waitFor();
  await checkFsaCards();
  await page.goto(base+"/#place/GB:fsa");
  const fsaDetail=page.locator("dialog[open]");
  for(const e of fsaExamples){
   // The timeline repeats publisher links. Scope this assertion to each actual
   // official alert announcement rather than a generic timeline link.
   const card=fsaDetail.locator(".source-list ul.stories > li").filter({has:page.getByRole("link",{name:e.title,exact:true})});
   await card.waitFor();assert.equal(await card.count(),1);
   const official=card.getByRole("link",{name:e.title,exact:true});await official.waitFor();
   assert.equal(await official.getAttribute("href"),"https://alerts.food.gov.uk/news-alerts/alert/"+e.id);
   await card.getByText(e.scope,{exact:true}).waitFor();
   await card.getByText(new RegExp("Published 17 Dec 2026.*Updated 18 Dec.*"+e.time+" (?:UTC|GMT)")).waitFor();
   await card.getByText(/compare its pack and batch with the official notice/).waitFor();
  }
  await fsaDetail.getByText(/Publisher coverage \(not an individual alert’s distribution\)/).waitFor();
  // UK transport is a reference-only pilot, separate from monitored providers.
  // Public catalogued fixture places, no postcode or live departures request.
  await page.goto(base+"/#");
  const directory=page.locator("#home-directory");
  await directory.locator("summary").click();
  const transport=directory.locator(".transport-references");
  await transport.getByRole("heading",{name:"Find a station or bus stop",exact:true}).waitFor();
  await transport.getByText(/not full UK coverage, a live service check, or a monitoring subscription/).waitFor();
  const originalPins=await page.evaluate(()=>localStorage.getItem("clear-skies.pinned"));
  assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies-transport-references-v1")),null);
  await transport.getByRole("button",{name:/Browse pilot stations and stops/}).click();
  await transport.getByRole("button",{name:/Save both boarding stops for routes 109/}).click();
  await transport.getByRole("button",{name:/Save both boarding stops for routes 133/}).click();
  const expectedReferences=["GB:transport:tfl:490001281A","GB:transport:tfl:490001281B","GB:transport:tfl:490000031P"];
  const savedReferences=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies-transport-references-v1")));
  assert.deepEqual(new Set(await savedReferences()),new Set(expectedReferences));
  assert.equal((await savedReferences()).length,3);
  assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies.pinned")),originalPins);
  assert.equal(await transport.locator(".listing-status,.overall-dot").count(),0);
  await transport.getByRole("searchbox",{name:"Find an exact transport place"}).fill("490001281D");
  const returnAlight=transport.getByRole("checkbox",{name:/Stop D$/});
  await returnAlight.waitFor();assert.equal(await returnAlight.isChecked(),false);
  await page.reload();
  await directory.locator("summary").click();
  await transport.getByRole("checkbox",{name:/Brixton Station · Stop P$/}).waitFor();
  assert.equal(await transport.getByRole("checkbox",{name:/Brixton Station · Stop P$/}).isChecked(),true);
  for(const stop of ["A","B"])assert.equal(await transport.getByRole("checkbox",{name:new RegExp("Stop "+stop+"$")}).isChecked(),true);
  assert.deepEqual(new Set(await savedReferences()),new Set(expectedReferences));
  assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies.pinned")),originalPins);
  await page.locator(".forecast-country select").selectOption("AU");assert.equal(await selector.inputValue(),"QLD");
  assert.equal(await page.locator(".transport-references").count(),0);
  await page.goto(base+"/#place/AU:arpansa");
  const infoDetail=page.locator("dialog[open]");
  await infoDetail.getByText(/Last recorded check:/).waitFor();
  assert.equal(await infoDetail.getByText(/Current report evidence:/).count(),0);
  await page.goto(base+"/#");
  mode="empty";await page.evaluate(()=>window.dispatchEvent(new Event("provider-published")));await briefing.getByText("No confirmed problem to act on in these checks",{exact:true}).waitFor();await briefing.getByText(/saved services still need a current status check/).waitFor();assert.equal(await briefing.locator(".briefing-item").count(),0);
  mode="stale";await page.evaluate(()=>window.dispatchEvent(new Event("provider-published")));await briefing.getByText("A current briefing is not available",{exact:true}).waitFor();assert.equal(await briefing.locator(".briefing-item").count(),0);
  // Regression: only CommBank saved. All three incomplete cases must be
  // visibly neutral even though the API's original row says clear.
  for(const fixture of ["pendingClear","staleClear","expiredClear","freshClear","expiredPositive","freshPositive","failedCheck"]){
   mode=fixture;
   await page.evaluate(()=>localStorage.setItem("clear-skies.pinned",JSON.stringify(["AU:commbank"])));
   await page.reload();
   const saved=page.locator("#home-saved");await saved.locator("summary").click();
   await saved.getByText(new RegExp("Synthetic bank status "+fixture)).waitFor();
   if(fixture==="freshClear"){
    await saved.getByText("Official feeds list no current problems for selected services",{exact:true}).waitFor();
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
   if(["expiredPositive","freshPositive","failedCheck"].includes(fixture)){
    await page.goto(base+"/#place/AU:commbank");
    const detail=page.locator("dialog[open]");
    if(fixture==="failedCheck"){
     const latest=detail.getByRole("region",{name:"Latest source checks"});
     await latest.getByText(/Latest attempt:/).waitFor();await latest.getByText(/Last successful check:/).waitFor();
     await latest.getByText(/Unsuccessful or unavailable/).waitFor();
    }else if(fixture==="expiredPositive"){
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
  const countryChoice=page.locator(".emergency-page").getByRole("combobox").nth(0);
  assert.equal(await countryChoice.inputValue(),"");
  assert.equal(await page.locator('.emergency-page a[href^="tel:"]').count(),0);
  await countryChoice.selectOption("AU");
  await page.locator('.emergency-page a[href="tel:000"]').waitFor();
  assert.equal(await page.locator('.emergency-page a[href="tel:106"]').count(),0);
  const regionChoice=page.locator(".emergency-page").getByRole("combobox").nth(1);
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
async function verifyIntegratedSources(browser,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
 await context.addInitScript(()=>{
  if(localStorage.getItem("clear-skies.pinned")===null)localStorage.setItem("clear-skies.pinned",JSON.stringify(["GB:emergency-alerts","GB:ofgem","GB:thames-water","AU:sa-cfs"]));
  if(localStorage.getItem("clear-skies.setup.v1")===null)localStorage.setItem("clear-skies.setup.v1",JSON.stringify({version:1,savedCountries:["GB","ZA","AU"],byCountry:{GB:{region:"LON",interests:[]},AU:{region:"SA",interests:[]},ZA:{region:"WCCT",interests:[]}},skipped:true}));
 });
 let mode="hazardsActive";await isolateApi(context,()=>mode);
 const page=await context.newPage();page.setDefaultTimeout(15000);
 try{
  await page.goto(base);const morning=page.locator(".morning-briefing");
  const main=morning.locator(".briefing-section");
  await main.getByRole("heading",{name:"Official emergency phone alert · London",exact:true}).waitFor();
  assert.equal(await main.getByText("Official emergency phone alert · Wales",{exact:true}).count(),0);
  const others=morning.locator("details.briefing-other").filter({has:page.getByText(/Other United Kingdom reports/)});await openDisclosure(others);
  await others.getByRole("heading",{name:"Official emergency phone alert · Wales",exact:true}).waitFor();
  await others.getByRole("heading",{name:"Official emergency phone alert · Example Borough",exact:true}).waitFor();
  await openDisclosure(main.locator(".briefing-prepare .briefing-first"));
  await main.getByText("Synthetic named FIT portal notice, not electricity supply.",{exact:true}).waitFor();
  assert.equal(await main.getByText(/SA CFS fire danger/).count(),0);
  await page.goto(base+"/#place/GB:thames-water");const water=page.locator("dialog[open]");
  await water.getByText("No current successful provider-specific source check.",{exact:true}).waitFor();
  assert.equal(await water.getByText("Nothing to do from these reports.",{exact:true}).count(),0);
  await page.goto(base+"/#");
  await page.evaluate(()=>{const pins=JSON.parse(localStorage.getItem("clear-skies.pinned"));localStorage.setItem("clear-skies.pinned",JSON.stringify(pins.filter(id=>id!=="GB:ofgem")));});
  await page.reload();await main.getByRole("heading",{name:"Official emergency phone alert · London",exact:true}).waitFor();
  assert.equal(await morning.getByText("Ofgem · named scheme portal notices",{exact:true}).count(),0);
  const nav=page.getByRole("navigation",{name:"Saved forecast countries"});await nav.getByRole("button",{name:"Australia",exact:true}).click();
  await main.getByRole("heading",{name:"SA CFS fire danger · 3 Catastrophic, 11 Extreme, 14 fire bans",exact:true}).waitFor();
  await main.getByText(/This is a preparation schedule, not a live fire warning/).waitFor();
  const districtDetails=main.locator("details.briefing-source").filter({has:page.getByText("Listed CFS districts (14)",{exact:true})});await openDisclosure(districtDetails);
  await districtDetails.getByText("Yorke Peninsula · Catastrophic fire danger · Total Fire Ban",{exact:true}).waitFor();
  assert.equal(await morning.getByText(/Official emergency phone alert · London/).count(),0);
  await openDisclosure(morning.locator(".briefing-location"));await morning.locator(".briefing-location select").selectOption("VIC");
  await morning.getByText("No confirmed problem to act on in these checks",{exact:true}).waitFor();
  assert.equal(await main.getByText(/SA CFS fire danger/).count(),0);
  const otherAU=morning.locator("details.briefing-other").filter({has:page.getByText(/Other Australia reports/)});await openDisclosure(otherAU);
  await otherAU.getByText(/SA CFS fire danger · 3 Catastrophic/).waitFor();
  await nav.getByRole("button",{name:"South Africa",exact:true}).click();assert.equal(await morning.getByText(/SA CFS fire danger|Official emergency phone alert · London/).count(),0);
  await nav.getByRole("button",{name:"Australia",exact:true}).click();await openDisclosure(morning.locator(".briefing-location"));await morning.locator(".briefing-location select").selectOption("SA");
  for(const fixture of ["hazardsZero","hazardsExpired"]){
   // Reestablish current evidence before each negative fixture, so an old
   // empty result cannot accidentally pass the separate expiry check.
   mode="hazardsActive";await page.evaluate(()=>window.dispatchEvent(new Event("provider-published")));
   await main.getByRole("heading",{name:"SA CFS fire danger · 3 Catastrophic, 11 Extreme, 14 fire bans",exact:true}).waitFor();
   await nav.getByRole("button",{name:"United Kingdom",exact:true}).click();
   await main.getByRole("heading",{name:"Official emergency phone alert · London",exact:true}).waitFor();
   mode=fixture;await page.evaluate(()=>window.dispatchEvent(new Event("provider-published")));
   await morning.getByText("No confirmed problem to act on in these checks",{exact:true}).waitFor();
   assert.equal(await morning.getByText(/Official emergency phone alert · London/).count(),0);
   await nav.getByRole("button",{name:"Australia",exact:true}).click();
   await morning.getByText("No confirmed problem to act on in these checks",{exact:true}).waitFor();
   assert.equal(await morning.getByText(/SA CFS fire danger/).count(),0);
  }
  console.log("Scoped synthetic GOV/CFS/Ofgem and false-calm browser passed",viewport);
 }finally{await context.close();}
}
async function verifyOnboarding(browser,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
 const requests=[];await isolateApi(context,()=>"active",requests);
 const page=await context.newPage();page.setDefaultTimeout(15000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 try{
  await page.goto(base);
  const setup=page.locator(".guided-setup");
  await setup.getByRole("heading",{name:"Make Clear Skies yours"}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies.pinned")),null);
  await setup.getByRole("button",{name:/Select recommended essentials/}).click();
  assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies.pinned")),null);
  await setup.getByRole("checkbox",{name:/Emergency Alerts \(phone alerts\)/}).waitFor();
  assert(await setup.getByRole("checkbox",{name:/Emergency Alerts \(phone alerts\)/}).isChecked());
  await setup.getByText(/does not receive alerts sent to your device/).first().waitFor();

  await setup.getByRole("checkbox",{name:"Australia",exact:true}).check();await setup.getByRole("checkbox",{name:"South Africa",exact:true}).check();
  await setup.getByRole("combobox",{name:/Set up and show this country/i}).selectOption("AU");await setup.getByLabel("Australian postcode (optional)").fill("0872");
  for(const region of ["Northern Territory","South Australia","Western Australia"])assert.equal(await setup.getByRole("button",{name:region,exact:true}).count(),1);
  await setup.getByRole("button",{name:"Northern Territory",exact:true}).click();await setup.getByRole("checkbox",{name:/Bureau of Meteorology warnings/}).check();
  await setup.getByLabel("Find a provider").fill("Commonwealth");await setup.getByRole("checkbox",{name:/Commonwealth Bank/}).check();
  await setup.getByRole("button",{name:"Save setup and selected places"}).click();
  const nav=page.getByRole("navigation",{name:"Saved forecast countries"});
  const getPrefs=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.setup.v1")));
  let prefs=await getPrefs();assert.deepEqual(new Set(prefs.savedCountries),new Set(["GB","ZA","AU"]));
  assert.equal(prefs.byCountry.AU.region,"NT");assert.equal(await nav.getByRole("button",{name:"Australia"}).getAttribute("aria-pressed"),"true");
  const morning=page.locator(".morning-briefing");
  if(await morning.locator(".briefing-location").getAttribute("open")===null)await morning.locator(".briefing-location summary").click();await morning.getByRole("combobox",{name:/My state or territory/i}).selectOption("QLD");assert.equal((await getPrefs()).byCountry.AU.region,"QLD");
  await nav.getByRole("button",{name:"United Kingdom"}).click();await setup.getByRole("button",{name:"Edit setup"}).click();
  await setup.getByLabel("Great Britain postcode district (optional, first part only)").fill("NW1");await setup.getByRole("button",{name:"London",exact:true}).click();
  const thames=setup.getByRole("checkbox",{name:/Thames Water/});await thames.waitFor();assert.equal(await thames.isChecked(),false);
  await setup.getByText(/Possible water supplier in London; supply areas vary/).waitFor();
  assert.match(await setup.locator("li").filter({has:page.getByRole("checkbox",{name:/Thames Water/})}).textContent(),/News coverage only/);

  await setup.getByRole("checkbox",{name:/Transport for London/}).check();await setup.getByRole("button",{name:"Save setup and selected places"}).click();
  assert.equal((await getPrefs()).byCountry.GB.region,"LON");
  await morning.locator(".briefing-section").getByText("Synthetic London transport disruption.",{exact:true}).waitFor();
  assert.equal(await morning.locator(".briefing-section").getByText("Synthetic Scotland rail disruption.",{exact:true}).count(),0);
  await morning.locator(".briefing-other > summary").filter({hasText:/Other United Kingdom reports.*urgent/}).waitFor();

  await page.goto(base+"/#places");const browse=page.locator(".browse-page"), countryFilter=browse.getByRole("combobox",{name:"Country or coverage"});
  await browse.getByText(/Your saved area: London/).waitFor();assert.equal(await countryFilter.inputValue(),"GB");
  await browse.getByText("Suggested for your country or area",{exact:true}).first().waitFor();
  assert.equal(await browse.getByRole("option",{name:"Banking",exact:true}).count(),1);
  await countryFilter.selectOption("AU");await browse.getByText(/Your saved area: Queensland/).waitFor();
  await countryFilter.selectOption("all");assert.equal(await countryFilter.inputValue(),"all");
  await browse.getByRole("heading",{name:places.length+" providers",exact:true}).waitFor();
  await browse.getByRole("combobox",{name:"Sector",exact:true}).selectOption("companies");
  const allCompanies=places.filter(p=>p.sector==="companies");
  await browse.getByRole("heading",{name:allCompanies.length+" providers",exact:true}).waitFor();
  const firstCompany=browse.locator(".browse-results > li").first();
  const pinSelector=firstCompany.locator(".browse-company-list select");const pinBox=firstCompany.locator(".browse-pin input");
  assert.equal(await pinSelector.inputValue(),"");assert.equal(await pinBox.isDisabled(),true);
  const beforePreview=await page.evaluate(()=>localStorage.getItem("clear-skies.pinned"));
  await pinSelector.selectOption("WW");assert.equal(await pinBox.isEnabled(),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies.pinned")),beforePreview);

  await browse.getByRole("button",{name:"Clear filters"}).click();assert.equal(await countryFilter.inputValue(),"GB");
  assert.equal((await getPrefs()).byCountry.GB.region,"LON");
  await page.goto(base+"/#");await morning.waitFor();
  await morning.locator(".briefing-section").getByText("Synthetic London transport disruption.",{exact:true}).waitFor();
  assert.equal(await morning.locator(".briefing-section").getByText("Synthetic Scotland rail disruption.",{exact:true}).count(),0);
  await morning.locator(".briefing-other > summary").filter({hasText:/Other United Kingdom reports.*urgent/}).waitFor();
assert.equal((await getPrefs()).byCountry.AU.region,"QLD");
  await page.goto(base+"/#");await nav.getByRole("button",{name:"United Kingdom"}).waitFor();

  await nav.getByRole("button",{name:"South Africa"}).click();await setup.getByRole("button",{name:"Edit setup"}).click();
  await setup.getByRole("combobox",{name:/Confirm your region/i}).selectOption("WCCT");await setup.getByRole("checkbox",{name:/City of Cape Town electricity/}).check();
  await setup.getByRole("button",{name:"Save setup and selected places"}).click();await page.reload();
  prefs=await getPrefs();assert.equal(prefs.byCountry.AU.region,"QLD");assert.equal(prefs.byCountry.GB.region,"LON");assert.equal(prefs.byCountry.ZA.region,"WCCT");
  await page.goto(base+"/#places");await browse.getByText(/Your saved area: .*Cape Town/).waitFor();assert.equal(await countryFilter.inputValue(),"ZA");
  await browse.getByText("Suggested for your country or area",{exact:true}).first().waitFor();await page.goto(base+"/#");
  await morning.waitFor();assert.match(await morning.locator(".eyebrow").textContent(),/South Africa.*Cape Town/);
  await morning.locator(".briefing-section").getByText("Synthetic Cape Town service disruption.",{exact:true}).waitFor();
  assert.equal(await morning.locator(".briefing-section").getByText("Synthetic Johannesburg service disruption.",{exact:true}).count(),0);
  await morning.locator(".briefing-other > summary").filter({hasText:/Other South Africa reports.*urgent/}).waitFor();

  assert(!JSON.stringify(prefs).includes("0872"));assert(!JSON.stringify(prefs).includes("NW1"));assert(!requests.some(r=>/0872|NW1|postcode/i.test(r)));
  const pins=await page.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.pinned")));
  for(const id of ["AU:bom","AU:commbank","GB:tfl","ZA:cape-town-electricity"])assert(pins.includes(id),id);
  assert.equal(pins.length,4,"Only explicitly selected services should be saved");
  await nav.getByRole("button",{name:"Australia"}).click();assert.equal(await morning.locator(".briefing-location select").inputValue(),"QLD");
  await morning.getByRole("link",{name:"Emergency contacts and official warnings"}).click();
  const currentCountry=page.locator(".emergency-page").getByRole("combobox").nth(0);assert.equal(await currentCountry.inputValue(),"");assert.equal(await page.locator('.emergency-page a[href^="tel:"]').count(),0);
  await page.goto(base+"/#");assert.equal(await morning.locator(".briefing-location select").inputValue(),"QLD");
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"unexpected horizontal overflow");
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 const skipped=await browser.newContext({viewport,serviceWorkers:"block"});await isolateApi(skipped,()=>"active");
 try{
  const other=await skipped.newPage();await other.goto(base);
  const guided=other.locator(".guided-setup");
  await guided.getByRole("button",{name:/Select recommended essentials/}).click();
  await guided.getByRole("button",{name:"Skip for now"}).click();
  assert.equal(await other.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.setup.v1")).skipped),true);
  assert.equal(await other.evaluate(()=>localStorage.getItem("clear-skies.pinned")),null);
  await other.reload();await guided.getByRole("button",{name:"Edit setup"}).click();
  await guided.getByRole("combobox",{name:/Confirm your region/i}).selectOption("LON");
  const emergency=guided.getByRole("checkbox",{name:/Emergency Alerts \(phone alerts\)/});
  assert.equal(await emergency.isChecked(),false);
  await guided.getByRole("button",{name:/Select recommended essentials/}).click();
  assert.equal(await emergency.isChecked(),true);
  assert.equal(await guided.getByRole("checkbox",{name:/Thames Water/}).isChecked(),false);
  assert.equal(await other.evaluate(()=>localStorage.getItem("clear-skies.pinned")),null);
  await guided.getByRole("button",{name:"Save setup and selected places"}).click();
  const confirmed=await other.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.pinned")));
  for(const id of ["GB:emergency-alerts","GB:met-weather","GB:ea-floods","GB:tfl"])assert(confirmed.includes(id),id);
  assert(!confirmed.includes("GB:thames-water"));assert.equal(confirmed.length,new Set(confirmed).size);
  await other.reload();assert.deepEqual(await other.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.pinned"))),confirmed);
 }finally{await skipped.close();}
 console.log("Fresh install/onboarding fixture browser passed",viewport);
}
(async()=>{
 await prepareFsaFixture();
 const server=spawn(process.execPath,[path.join(root,"node_modules/vite/bin/vite.js"),"preview","--host","127.0.0.1","--port","4173","--strictPort"],{cwd:root,stdio:"inherit"});let browser;
 try{
  let ready=false;for(let i=0;i<60;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert.ok(ready,"Local built application did not start");
  browser=await chromium.launch({headless:true,executablePath:process.env.REVIEW_CHROMIUM||undefined});for(const viewport of [{width:1440,height:900},{width:390,height:844}]){await verifyOnboarding(browser,viewport);await verify(browser,viewport);await verifyIntegratedSources(browser,viewport);}
 }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
