// Optional browser smoke for an isolated preview. Never target production by default.
// REVIEW_URL=http://127.0.0.1:4173 REVIEW_CHROMIUM=/path/to/chrome NODE_PATH=... node scripts/check-onboarding.cjs
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const base=process.env.REVIEW_URL;
if(!base||!["http:","https:"].includes(new URL(base).protocol))throw Error("Set REVIEW_URL to the isolated preview URL");
if(/clear-skies\.letter6coaching\.workers\.dev|clear-skies-b24\.pages\.dev/i.test(new URL(base).host))throw Error("Use an isolated preview, not production");
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.REVIEW_CHROMIUM?{executablePath:process.env.REVIEW_CHROMIUM}:{})});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  const page=await context.newPage();
  await page.goto(base);
  const setup=page.locator(".guided-setup");
  await setup.getByRole("heading",{name:"Make Clear Skies yours"}).waitFor();
  // Save three countries, explicitly choose an ambiguous Australian region and a single candidate.
  await setup.getByRole("checkbox",{name:"Australia",exact:true}).check();
  await setup.getByRole("checkbox",{name:"South Africa",exact:true}).check();
  await setup.getByLabel("Set up and show this country").selectOption("AU");
  await setup.getByLabel("Australian postcode (optional)").fill("0872");
  for(const region of ["Northern Territory","South Australia","Western Australia"])assert.equal(await setup.getByRole("button",{name:region,exact:true}).count(),1);
  await setup.getByRole("button",{name:"Northern Territory",exact:true}).click();
  await setup.getByRole("checkbox",{name:/Bureau of Meteorology warnings/}).check();
  await setup.getByRole("button",{name:"Save setup and selected places"}).click();
  const nav=page.getByRole("navigation",{name:"Saved forecast countries"});
  const getPrefs=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.setup.v1")));
  let prefs=await getPrefs();assert.deepEqual(new Set(prefs.savedCountries),new Set(["GB","ZA","AU"]));
  assert.equal(prefs.byCountry.AU.region,"NT");assert.equal(await nav.getByRole("button",{name:"Australia"}).getAttribute("aria-pressed"),"true");
  const morning=page.locator(".morning-briefing");
  await morning.getByLabel("My state or territory").selectOption("QLD");
  assert.equal((await getPrefs()).byCountry.AU.region,"QLD");

  await nav.getByRole("button",{name:"United Kingdom"}).click();
  await setup.getByRole("button",{name:"Edit setup"}).click();
  await setup.getByLabel("Great Britain postcode district (optional, first part only)").fill("SW2");
  await setup.getByRole("button",{name:"London",exact:true}).click();
  await setup.getByRole("checkbox",{name:/Transport for London/}).check();
  await setup.getByRole("button",{name:"Save setup and selected places"}).click();
  assert.equal((await getPrefs()).byCountry.GB.region,"LON");

  await nav.getByRole("button",{name:"South Africa"}).click();
  await setup.getByRole("button",{name:"Edit setup"}).click();
  await setup.getByLabel("Confirm your region").selectOption("WCCT");
  await setup.getByRole("checkbox",{name:/City of Cape Town electricity/}).check();
  await setup.getByRole("button",{name:"Save setup and selected places"}).click();
  await page.reload();
  prefs=await getPrefs();
  assert.equal(prefs.byCountry.AU.region,"QLD");
  assert.equal(prefs.byCountry.GB.region,"LON");assert.equal(prefs.byCountry.ZA.region,"WCCT");
  assert(!JSON.stringify(prefs).includes("0872"));assert(!JSON.stringify(prefs).includes("SW2"));
  const pins=await page.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.pinned")));
  for(const id of ["AU:bom","GB:tfl","ZA:cape-town-electricity"])assert(pins.includes(id));
  await nav.getByRole("button",{name:"Australia"}).click();
  assert.equal(await morning.getByLabel("My state or territory").inputValue(),"QLD");
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"unexpected mobile horizontal overflow");
  await context.close();
  const skipped=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});const other=await skipped.newPage();await other.goto(base);
  await other.locator(".guided-setup").getByRole("button",{name:"Skip for now"}).click();
  assert.equal(await other.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.setup.v1")).skipped),true);
  assert.equal(await other.evaluate(()=>localStorage.getItem("clear-skies.pinned")),null);
  await skipped.close();
  console.log("Guided setup preview smoke passed: mobile, three countries, ambiguity, canonical region, persistence, explicit pins and skip.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
