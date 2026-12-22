import { parseHTML } from "linkedom/worker";

// Independent public household information. Never feeds service health or weather ratings.
const MIN = 60_000, DAY = 24 * 60 * MIN;
const FSA = "https://data.food.gov.uk/food-alerts/id?_limit=10&_sort=-modified";
const FSA_HOME = "https://www.food.gov.uk/news-alerts/search/alerts";
const FSA_LICENSE = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";
const FSANZ_HOME = "https://www.foodstandards.gov.au/food-recalls/recall-alert";
const FSANZ_LICENSE = "https://www.foodstandards.gov.au/legal-policies/copyright";
const NESO_HOME = "https://www.neso.energy/data-portal/1-day-ahead-demand-forecast/day_ahead_national_demand_forecast";
const NESO_LICENSE = "https://www.neso.energy/data-portal/neso-open-licence";
const NESO_ID = "aec5601a-7f3e-4c4c-bf56-d8e4184d3c5b";
const NESO_META = "https://api.neso.energy/api/3/action/resource_show?id=" + NESO_ID;
const NESO_PATH = "/dataset/8fbc8a09-06af-4c90-886f-d3025d38a349/resource/" + NESO_ID + "/download/";
const sources = {
  fsa: { name: "Food Standards Agency", url: FSA_HOME, scope: "UK notices issued by FSA; distribution varies by alert.", license: FSA_LICENSE, attribution: "Contains public sector information licensed under the Open Government Licence v3.0." },
  fsanz: { name: "Food Standards Australia New Zealand", url: FSANZ_HOME, scope: "Australian consumer food recalls; distribution varies by alert.", license: FSANZ_LICENSE, attribution: "© Food Standards Australia New Zealand. CC BY 4.0; selected factual listing details." },
  neso: { name: "National Energy System Operator", url: NESO_HOME, scope: "Great Britain national generation requirement; excludes Northern Ireland and does not measure home electricity prices or availability.", license: NESO_LICENSE, attribution: "Supported by National Energy SO Open Data" },
};
const references = {
  GB: [
    { title: "Check local water restrictions before using a hosepipe", source: "Water UK", url: "https://www.water.org.uk/customers/find-your-supplier", scope: "UK supplier lookup", detail: "Restrictions and exemptions depend on your supplier and address; no verified live local restriction feed is connected." },
    { title: "Retailer shopping trends", source: "Tesco", url: "https://www.tescoplc.com/tesco-sees-surge-in-demand-for-premium-alcohol-free-drinks-as-brits-embrace-festive-moderation", scope: "Tesco’s published own-company trend article", detail: "A retailer announcement, not current product availability or live stock. Open the dated article directly." },
    { title: "Check Scottish food recalls", source: "Food Standards Scotland", url: "https://www.foodstandards.gov.scot/alerts", scope: "Scotland", detail: "Separate official recall list; not automatically checked here." },
  ],
  AU: [
    { title: "Check emergency warnings before travel", source: "myGov", url: "https://my.gov.au/en/services/living-arrangements/experiencing-a-natural-disaster/being-prepared-for-a-natural-disaster", scope: "Australia, state and territory warning links", detail: "Reference only; no live local emergency warning is inferred by Useful today." },
    { title: "Check local water restrictions", source: "Bureau of Meteorology", url: "https://www.bom.gov.au/water/restrictions/index.php", scope: "Australia, water authority and area", detail: "Use the official search and check the local authority. Rules are not automatically ingested here." },
    { title: "Check your electricity region", source: "Australian Energy Market Operator", url: "https://www.aemo.com.au/energy-systems/electricity/national-electricity-market-nem/data-nem/operational-demand-data", scope: "National Electricity Market, not all Australia", detail: "Official demand data; no automated peak forecast is connected here and it is not a retail tariff." },
  ],
  ZA: [
    { title: "Check current product recalls", source: "National Consumer Commission", url: "https://thencc.org.za/product-recalls/", scope: "South Africa", detail: "Official consumer recalls; no automated food recall source verified here." },
    { title: "Check national load-shedding information", source: "Eskom", url: "https://loadshedding.eskom.co.za/LoadShedding/Index", scope: "South Africa, national system", detail: "Check your local provider too. National load shedding is not a household tariff or local outage claim." },
  ],
};
const ukDay = (now) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const auDay = (now) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const dateValue = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? "")) throw Error("Invalid date");
  const n = Date.parse(s + "T00:00:00Z");
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== s) throw Error("Invalid date");
  return n;
};
const dateKey = (n) => new Date(n).toISOString().slice(0, 10);
const fromDigits = (s) => {
  if (!/^\d{8}$/.test(s)) throw Error("Invalid date");
  const key = s.slice(0,4) + "-" + s.slice(4,6) + "-" + s.slice(6);
  dateValue(key); return key;
};
const nowIso = (n) => new Date(n).toISOString();
const validText = (s, length = 350) => {
  if (typeof s !== "string" || !s.trim() || s.length > length || /[<>]/.test(s)) throw Error("Unexpected source text");
  return s.trim().replace(/\s+/g, " ");
};
const checkedDate = (date, nowDay) => {
  const age = dateValue(nowDay) - dateValue(date);
  if (age < 0) throw Error("Future item");
  return age <= 7 * DAY;
};
const alertAction = "If you bought this product, compare its pack and batch with the official notice and follow the publisher’s advice.";
const countryLabels = { "GB-ENG": "England", "GB-WLS": "Wales", "GB-SCT": "Scotland", "GB-NIR": "Northern Ireland", "GB": "United Kingdom" };
function fsaScope(record) {
  if (!record.country) return "Distribution not specified in the feed; check the notice.";
  if (!Array.isArray(record.country) || !record.country.length) throw Error("Unexpected geography");
  const labels = record.country.map(c => countryLabels[c?.["@id"]?.split("/").at(-1)] || null);
  if (labels.includes(null)) return "Distribution not confirmed in this view; check the notice.";
  return [...new Set(labels)].join(", ");
}
export function parseFsa(data, now) {
  if (data?.meta?.publisher !== "Food Standards Agency" ||
      !["http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/", FSA_LICENSE].includes(data.meta.license) ||
      !Array.isArray(data.items) || data.items.length > 10) throw Error("FSA data or licence unverified");
  const seen = new Set(), alerts = [];
  const records = data.items.map(r => {
    const id = validText(r.notation, 70), date = validText(r.created, 10);
    dateValue(date);
    if (!/^FSA-(AA|PRIN|FAFA)-\d+-\d{4}(?:-update-\d+)?$/i.test(id)) throw Error("Invalid alert ID");
    if (typeof r.modified !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(r.modified)) throw Error("Invalid update date");
    const modified = Date.parse(r.modified);
    if (!Number.isFinite(modified) || modified > now + MIN || dateValue(date) > modified) throw Error("Invalid update date");
    if (typeof r.status?.["@id"] !== "string") throw Error("Invalid alert status");
    const url = new URL(r.alertURL);
    if (url.origin !== "https://alerts.food.gov.uk" || !url.pathname.toLowerCase().startsWith("/news-alerts/alert/") || url.pathname.split("/").at(-1).toLowerCase() !== id.toLowerCase()) throw Error("Unverified alert link");
    const type = id.split("-")[1].toUpperCase();
    return { id, date, modified, published:r.status["@id"] === "http://data.food.gov.uk/codes/alerts/def/status/published",
      title: validText(r.title), url:url.href, scope:fsaScope(r), type };
  }).sort((a,b)=>b.modified-a.modified);
  for (const r of records) {
    const base = r.id.replace(/-update-\d+$/i, "");
    if (seen.has(base)) continue;
    seen.add(base);
    if (!r.published || !checkedDate(dateKey(r.modified),ukDay(now))) continue;
    alerts.push({ id:r.id, category:"food", kind:r.type==="AA"?"Allergy alert":r.type==="PRIN"?"Food recall":"Food alert for action",
      title:r.title, scope:r.scope, published:r.date, updated:nowIso(r.modified), collected:nowIso(now),
      action:alertAction, source:"fsa", url:r.url });
  }
  return alerts.slice(0,5);
}

const monthNames = "January February March April May June July August September October November December".split(" ");
function australianDate(raw) {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(raw);
  if (!m || !monthNames.includes(m[2])) throw Error("Invalid recall date");
  return fromDigits(m[3] + String(monthNames.indexOf(m[2])+1).padStart(2,"0") + m[1].padStart(2,"0"));
}
const nodeText = n => n?.textContent.replace(/\s+/g," ").trim() ?? "";
export function parseFsanz(html, now) {
  const doc = parseHTML(html).document;
  const list = doc.querySelector(".view-food-recall");
  const count = /^Showing 1[–-](\d+) of (\d+)$/.exec(nodeText(list?.querySelector(".view-header")));
  const cards = [...(list?.querySelectorAll("article.recall-card") ?? [])];
  if (!count || Number(count[1]) !== cards.length || cards.length < 1 || cards.length > 12 || Number(count[2]) < cards.length)
    throw Error("FSANZ list incomplete");
  const alerts = [], seen = new Set();
  for (const card of cards) {
    const a = card.querySelector(".recall-card__title a");
    const title = validText(nodeText(a));
    const url = new URL(a?.getAttribute("href") ?? "", FSANZ_HOME);
    if (url.origin !== "https://www.foodstandards.gov.au" || !/^\/food-recalls\/recall-alert\/[a-z0-9-]+$/.test(url.pathname)) throw Error("Unverified recall URL");
    const date = australianDate(nodeText(card.querySelector(".recall-card__date")));
    const locations = [...card.querySelectorAll(".recall-card__location-pill")].map(nodeText);
    if (!locations.length || locations.some(s => !["National","Online","NSW","ACT","QLD","VIC","SA","WA","TAS","NT"].includes(s))) throw Error("Invalid recall geography");
    const kind = validText(nodeText(card.querySelector(".recall-card__type-label")),80);
    if (!checkedDate(date,auDay(now)) || seen.has(url.href)) continue;
    seen.add(url.href);
    alerts.push({ id:url.pathname, category:"food", kind:"Food recall · " + kind, title, scope:locations.map(x=>x==="National"?"Australia (national)":x).join(", "),
      listedDate:date, collected:nowIso(now), action:alertAction, source:"fsanz", url:url.href });
  }
  return alerts.sort((a,b)=>b.listedDate.localeCompare(a.listedDate)).slice(0,5);
}

export function parseNesoResource(data, now) {
  const r = data?.result;
  if (data?.success !== true || r?.id !== NESO_ID || r.format !== "CSV" || r.name !== "Day Ahead National Demand Forecast") throw Error("NESO resource unavailable");
  const url = new URL(r.url);
  const name = url.pathname.startsWith(NESO_PATH) ? url.pathname.slice(NESO_PATH.length) : "";
  const match = /^(\d{8})(\d{2})(\d{2})_dayahead_forecast\.csv$/.exec(name);
  if (url.origin !== "https://api.neso.energy" || url.search || url.hash || !match ||
      +match[2] > 23 || +match[3] > 59) throw Error("Unverified NESO file");
  const postedDay = fromDigits(match[1]);
  const today = dateValue(ukDay(now)), posted = dateValue(postedDay);
  if (posted < today - DAY || posted > today) throw Error("NESO publication is stale");
  const clock = new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/London",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
  const publisherMinute = +match[2]*60 + +match[3];
  const currentMinute = Number(clock.slice(0,2))*60 + Number(clock.slice(3,5));
  if (posted===today && publisherMinute > currentMinute + 60) throw Error("NESO publication in future");
  if (typeof r.last_modified !== "string" || !r.last_modified.startsWith(postedDay + "T") ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(r.last_modified)) throw Error("NESO metadata date mismatch");
  return { url:url.href, postedDay, publication:postedDay+" "+match[2]+":"+match[3]+" (publisher clock time)" };
}
function utcTime(target, value) {
  if (!/^\d{1,4}$/.test(value)) throw Error("Invalid forecast time");
  const n = Number(value), h = Math.floor(n/100), m = n%100;
  if (h>24 || m>59 || (h===24 && m!==0)) throw Error("Invalid forecast time");
  return dateValue(target) + (h*60+m)*MIN;
}
export function parseNesoCsv(csv,meta,now) {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.shift() !== "DAYSAHEAD,TARGETDATE,FORECASTDEMAND,CARDINALPOINT,CP_TYPE,CP_ST_TIME,CP_END_TIME,F_Point" || lines.length<4 || lines.length>24) throw Error("Unexpected NESO forecast schema");
  const target = dateKey(dateValue(meta.postedDay)+DAY);
  const today = dateValue(ukDay(now));
  if (dateValue(target) < today || dateValue(target)>today+DAY) throw Error("Forecast is stale or outside day-ahead scope");
  const records = lines.map(line=>{
    const fields = line.split(",");
    if (fields.length!==8 || fields[0]!=="1" || fromDigits(fields[1])!==target || !/^\d{1,6}$/.test(fields[2]) || +fields[2]<=0 || !["F","P","T"].includes(fields[4])) throw Error("Invalid NESO record");
    const start = utcTime(target,fields[5]), end = utcTime(target,fields[6]);
    if (end < start || (fields[4]!=="F" && end===start)) throw Error("Invalid demand window");
    return { mw:+fields[2], point:fields[7], type:fields[4], startUtc:nowIso(start), endUtc:nowIso(end) };
  });
  for (const [point,type] of [["DM","P"],["Dm","T"],["EM","P"]]) {
    if (records.filter(r=>r.point===point&&r.type===type).length!==1) throw Error("Forecasting points incomplete");
  }
  if (records.filter(r=>["Om","OM"].includes(r.point)&&r.type==="T").length!==1) throw Error("Overnight forecast incomplete");
  const peaks=records.filter(r=>r.type==="P").sort((a,b)=>b.mw-a.mw), troughs=records.filter(r=>r.type==="T").sort((a,b)=>a.mw-b.mw);
  const peak=peaks[0], trough=troughs[0];
  if (peak.mw < trough.mw || dateValue(target)!==dateValue(meta.postedDay)+DAY) throw Error("Inconsistent demand range");
  return [{ id:"neso-"+target, category:"energy", kind:"Day-ahead electricity demand forecast", title:"Plan around forecast electricity demand", scope:"Great Britain (national generation requirement)", targetDate:target, publication:meta.publication, collected:nowIso(now), peak, trough,
    action:"If convenient, plan flexible appliance use around your own supplier’s tariff. National demand is not your price, emissions or local availability.", source:"neso", url:NESO_HOME }];
}

// NESO's public download endpoint issues a short-lived signed storage redirect.
function verifiedNesoRedirect(sourceUrl,location) {
  const original = new URL(sourceUrl);
  const target = new URL(location);
  const file = original.pathname.slice(NESO_PATH.length);
  if (original.origin !== "https://api.neso.energy" || !original.pathname.startsWith(NESO_PATH) ||
      !/^\d{12}_dayahead_forecast\.csv$/.test(file) ||
      target.origin !== "https://83025b28472d6aa2bf5ae59f3724aa78.eu.r2.cloudflarestorage.com" ||
      target.username || target.password || target.hash ||
      target.pathname !== "/dx-national-grid/national-grid/resources/"+NESO_ID+"/"+file ||
      target.searchParams.get("X-Amz-Algorithm") !== "AWS4-HMAC-SHA256" ||
      !target.searchParams.get("X-Amz-Signature")) throw Error("Unverified publisher redirect");
  return target.href;
}
async function fetchText(fetcher,url,accept,limit=256_000,nesoDownload=false) {
  const options={redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:accept,"User-Agent":"ClearSkiesPrototype/0.3 (+https://github.com/BlueAuraDev/Clear-Skies)"}};
  let r = await fetcher(url,nesoDownload?{...options,redirect:"manual"}:options);
  if (nesoDownload && [301,302,303,307,308].includes(r.status)) {
    const target=verifiedNesoRedirect(url,r.headers.get("Location"));
    await r.body?.cancel().catch(()=>{});
    // Do not retain, report or log the publisher-issued signed URL. Exactly one hop.
    r=await fetcher(target,options);
  }
  if (!r.ok || !r.body) throw Error("Publisher unavailable");
  const reader=r.body.getReader(), decoder=new TextDecoder();
  let count=0, body="";
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      count+=value.length;
      if (count>limit) throw Error("Publisher response too large");
      body+=decoder.decode(value,{stream:true});
    }
    return body+decoder.decode();
  } finally { await reader.cancel().catch(()=>{}); }
}
export function makeUsefulTodayReader(fetcher=fetch, clock=Date.now) {
  const cache = new Map(), inFlight = new Map();
  const ttl = { fsa: 10*MIN, fsanz: 15*MIN, neso: 30*MIN };
  const loaders = {
    fsa: async () => parseFsa(JSON.parse(await fetchText(fetcher,FSA,"application/json")),clock()),
    fsanz: async () => parseFsanz(await fetchText(fetcher,FSANZ_HOME,"text/html"),clock()),
    neso: async () => {
      const meta=parseNesoResource(JSON.parse(await fetchText(fetcher,NESO_META,"application/json")),clock());
      return parseNesoCsv(await fetchText(fetcher,meta.url,"text/csv,application/octet-stream",24_000,true),meta,clock());
    },
  };
  async function read(id) {
    const now=clock(), cached=cache.get(id);
    if (cached?.expires>now && (id!=="neso" || cached.cards.every(c=>c.targetDate>=ukDay(now)))) return cached;
    if (inFlight.has(id)) return inFlight.get(id);
    const task=(async()=>{
      let entry;
      try {
        const cards=await loaders[id]();
        entry={cards,checkedAt:nowIso(clock()),state:"checked",expires:clock()+ttl[id]};
      } catch {
        // Never return an old positive result when refresh fails.
        entry={cards:[],checkedAt:nowIso(clock()),state:"unavailable",expires:clock()+2*MIN};
      }
      cache.set(id,entry); return entry;
    })();
    inFlight.set(id,task);
    try {return await task;} finally {inFlight.delete(id);}
  }
  return async country=>{
    const ids=country==="GB"?["fsa","neso"]:country==="AU"?["fsanz"]:[];
    const results=await Promise.all(ids.map(read));
    const now=clock();
    return {version:1,country,checkedAt:nowIso(now),
      cards:results.flatMap(r=>r.cards.filter(c=>c.category==="energy" ? c.targetDate>=ukDay(now) : checkedDate(c.listedDate??dateKey(Date.parse(c.updated)), country==="AU"?auDay(now):ukDay(now)))),
      sources:ids.map((id,i)=>({id,...sources[id],state:results[i].state,checkedAt:results[i].checkedAt})),
      references:references[country]??[]};
  };
}
export const usefulToday = makeUsefulTodayReader();
