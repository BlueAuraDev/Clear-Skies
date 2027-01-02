// Isolated preview smoke only: mocked feedback submission, no external write.
// REVIEW_URL=http://127.0.0.1:4173 REVIEW_CHROMIUM=/path/to/chrome NODE_PATH=... node scripts/check-monitoring-request.cjs
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const example=require("../shared/first-forecast.json");
const base=process.env.REVIEW_URL;
if(!base||/clear-skies\.letter6coaching\.workers\.dev|clear-skies-b24\.pages\.dev/i.test(new URL(base).host))throw Error("Set REVIEW_URL to an isolated preview, not production");
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.REVIEW_CHROMIUM?{executablePath:process.env.REVIEW_CHROMIUM}:{})});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  const page=await context.newPage();
  const calls=[];let count=0;
  await page.route("**/api/forecast",route=>route.fulfill({json:{...example,at:new Date().toISOString()}}));
  await page.route("**/api/feedback",async route=>{
   const body=route.request().postDataJSON();calls.push(body);
   if(++count===1)await route.abort("failed");
   else await route.fulfill({status:200,json:{id:body.id}});
  });
  await page.goto(new URL("#place/GB:eon-next",base).href);
  const dialog=page.locator("dialog");
  const section=dialog.locator(".monitoring-request");
  await section.getByRole("button",{name:"Request monitoring review",exact:true}).waitFor();
  await dialog.getByRole("button",{name:"Pin to My places",exact:true}).click();
  assert.equal(calls.length,0);
  await section.getByRole("button",{name:"Request monitoring review",exact:true}).click();
  assert.match(await section.locator("pre").textContent(),/GB:eon-next/);
  await section.getByRole("button",{name:"Cancel",exact:true}).click();
  assert.equal(calls.length,0);
  await section.getByRole("button",{name:"Request monitoring review",exact:true}).click();
  await section.getByRole("button",{name:"Confirm and send request",exact:true}).click();
  await section.getByRole("alert").waitFor();
  await section.getByRole("button",{name:"Retry same request",exact:true}).click();
  await section.getByRole("status").waitFor();
  assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);
  assert.deepEqual(Object.keys(calls[0]).sort(),["category","id","images","message"]);
  assert.equal(calls[0].category,"improvement");assert.deepEqual(calls[0].images,[]);
  assert.match(calls[0].message,/GB:eon-next/);assert(!calls[0].message.includes("postcode"));
  assert.match(await section.getByRole("status").textContent(),/Requested/);
  assert.equal(await page.evaluate(id=>JSON.parse(localStorage.getItem("clear-skies.feedback-receipts")).includes(id),calls[0].id),true);
  await page.reload();
  await section.getByRole("status").waitFor();
  assert.equal(calls.length,2);
  // Existing configured operational status source stays a status check, even if unavailable.
  await page.goto(new URL("#place/AU:energex",base).href);
  await dialog.getByRole("heading",{name:"Energex",exact:true}).waitFor();
  assert.equal(await dialog.locator(".monitoring-request").count(),0);
  await context.close();
  console.log("Monitoring review preview smoke passed (no real submission, cancel, pin, retry, receipt, configured source unchanged).");
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
