import type { Place, Row, Source } from "./types";
import { regions as setupRegions } from "../shared/onboarding.mjs";
import { forecastIsCurrent } from "../shared/incidents.mjs";

export type BriefingGroup = "act" | "prepare" | "watch";
export type MorningItem = {
  group: BriefingGroup;
  providerId: string;
  provider: string;
  scope: string;
  saved: boolean;
  title: string;
  detail: string;
  action: string;
  source: string;
  sourceUrl: string;
  checkedAt: string;
  relatedSource?: {name:string; url:string; checkedAt:string};
  priority: number;
  referenceOnly?: boolean;
  emergencyAlertArea?: string;
  fireDistricts?: string[];
  fireSummary?: string;
  fireAttribution?: string;
  geography: { kind: "national" | "regional" | "unknown"; regions: string[]; basis?: "reported-impact" | "publisher-remit" };
};
type BriefingInput = {
  country: string;
  selectedRegion?: string;
  region: Place[];
  saved: Place[];
  rows: Map<string, Row>;
  now: number;
  collectedAt: string;
  online: boolean;
};
type Bulletin = { label: string; detail: string; url?: string };
export const countryRegions: Record<string, Record<string, string>> = {
  GB: setupRegions.GB, ZA: setupRegions.ZA,
  AU: {ACT:"Australian Capital Territory", NSW:"New South Wales", NT:"Northern Territory",
    QLD:"Queensland", SA:"South Australia", TAS:"Tasmania", VIC:"Victoria", WA:"Western Australia"},
};
// Known first-party jurisdiction, not inferred from the provider's address.
// A state-specific feed does not imply the entire state is affected.
const publisherAreas: Record<string, string> = {
  "GB:tfl":"LON", "GB:lfb":"LON", "GB:scotrail":"SCT", "GB:nie":"NIR",
  "ZA:city-power":"GPJ", "ZA:johannesburg-water":"GPJ", "ZA:tshwane-electricity":"GPT",
  "ZA:ethekwini-electricity":"KZNE", "ZA:cape-town-electricity":"WCCT", "ZA:cape-town-water":"WCCT",
  "AU:act-esa":"ACT", "AU:nsw-rfs":"NSW", "AU:nsw-ses":"NSW",
  "AU:dfes-wa":"WA", "AU:qld-disaster":"QLD", "AU:qfes":"QLD",
  "AU:sa-cfs":"SA", "AU:tas-fire":"TAS", "AU:vic-emergency":"VIC",
  "AU:energex":"QLD", "AU:translink":"QLD", "AU:ptv":"VIC",
};
function geography(p: Place, source: Source): MorningItem["geography"] {
  const official = source.kind === "status" || source.kind === "company";
  // Only an explicitly supplied, publisher-verified impact geography may
  // indicate whole-country impact. A nationally scoped feed does not.
  if (official && source.impactGeography?.country === p.country) {
    const g = source.impactGeography;
    if (g.nationwide === true) return {kind:"national",regions:[],basis:"reported-impact"};
    const regions = [...new Set(g.regions || [])].filter(r => countryRegions[p.country]?.[r]);
    if (regions.length) return {kind:"regional", regions,basis:"reported-impact"};
  }
  if (official && publisherAreas[p.id]) return {kind:"regional",regions:[publisherAreas[p.id]],basis:"publisher-remit"};
  return {kind:"unknown",regions:[]};
}
const MIN = 60000;
const publicSectors = new Set(["emergency", "transport", "energy", "water"]);
const trustedTransport = "GB:national-rail";
function https(value?: string) {
  try {
    const u = new URL(value || "");
    return u.protocol === "https:" && !u.username && !u.password ? u.href : undefined;
  } catch {
    return undefined;
  }
}
function recent(source: Source, now: number) {
  const t = source.checkedAt ? Date.parse(source.checkedAt) : NaN;
  return source.ok && (!source.readState || source.readState === "read") && Number.isFinite(t) && now >= t - MIN &&
    now - t <= (source.freshForMinutes ?? 60) * MIN;
}
function rowFresh(row: Row, now: number) {
  const t = row.checkedAt ? Date.parse(row.checkedAt) : NaN;
  return Number.isFinite(t) && now >= t - MIN && now - t <= 60 * MIN;
}
function record(p: Place, source: Source, saved: boolean, detail: Partial<MorningItem>): MorningItem | undefined {
  const url = https(detail.sourceUrl || source.url);
  if (!url || !source.checkedAt || !detail.title || !detail.detail || !detail.action || !detail.group) return;
  return {
    providerId: p.id,
    provider: p.name,
    scope: source.scope || (p.country === "WW" ? "Worldwide provider scope; local impact unknown" : "Publisher's listed services or area; your personal impact is not confirmed"),
    saved,
    geography: geography(p, source),
    source: source.name,
    checkedAt: source.checkedAt,
    priority: 0,
    ...detail,
    sourceUrl: url,
    group: detail.group,
    title: detail.title,
    detail: detail.detail,
    action: detail.action,
  };
}
// Narrow date grammar for a first-party *published notice*, not a headline
// classifier. Do not use a publication date in the incident URL as event date.
export function hasUpcomingNoticeDate(detail: string, now: number, zone: string): boolean {
  const day = new Intl.DateTimeFormat("en-CA", {timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit"}).format(now);
  const start = Date.parse(day + "T00:00:00Z");
  const year = Number(day.slice(0, 4));
  const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  for (const m of detail.matchAll(/(\d{1,2}(?:\s*(?:,|and|&)\s*\d{1,2})*)\s+(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+(20\d{2}))?/gi)) {
    const month = months.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
    for (const raw of m[1].match(/\d+/g) || []) {
      const d = Number(raw);
      for (const y of m[3] ? [Number(m[3])] : [year, year + 1]) {
        const date = new Date(Date.UTC(y, month, d));
        if (date.getUTCDate() === d && date.getUTCMonth() === month &&
            +date >= start && +date - start <= 7 * 86400000) return true;
      }
    }
  }
  return false;
}

function itemForRow(p: Place, row: Row, now: number, saved: boolean): MorningItem | undefined {
  if (!rowFresh(row, now)) return;
  const source = row.sources.find((s) => s.name === row.source && recent(s, now));
  if (!source) return;
  const official = source.kind === "status" || source.kind === "company";
  if (row.level >= 2 && official && source.indicator !== "none" && source.indicator !== "advisory") {
    // Do not promote broad worldwide signals to a local problem. Keep a
    // user-selected listing with its reported scope; exclude unsaved ones.
    if (!saved && (row.worldwideStatus || p.country === "WW" ||
       (!publicSectors.has(p.sector) && row.use !== "no" && row.use !== "partly" && row.level !== 4))) return;
    const maintenance = source.indicator === "maintenance";
    const urgent = !maintenance && !row.worldwideStatus && (row.level === 4 || row.use === "no" ||
      source.indicator === "major" || source.indicator === "critical");
    return record(p, source, saved, {
      group: urgent ? "act" : "prepare",
      title: p.name + (maintenance ? " · maintenance listed" : " · provider reports a change"),
      detail: row.summary,
      action: maintenance
        ? "Check the publisher's maintenance timing before relying on this service."
        : row.action,
      sourceUrl: row.evidence,
      priority: (urgent ? 300 : 200) + (saved ? 30 : 0) + row.level,
    });
  }
  if (row.level === 1 && row.currentIndependentOutageReport && source.kind === "news" &&
      row.news.some(n=>n.source===source.name && n.url===row.evidence) &&
      (saved || publicSectors.has(p.sector))) {
    // Existing classified news evidence only; raw/pending news must not
    // become an urgent action or a confirmed service problem.
    const officialNone = row.sources.find((s) => s.kind === "status" && !s.report && !s.pageRead &&
      s.indicator === "none" && recent(s, now));
    const officialUrl = https(officialNone?.url);
    return record(p, source, saved, {
      group: "watch",
      title: p.name + " · developing report",
      detail: row.summary + (officialNone ? " " + officialNone.name + " lists no current problems for the services it covers; it has not confirmed this report. The overlap and local impact are unconfirmed." : " This is not confirmed by the service."),
      action: officialNone ? "Check both the report and the official update before changing your plans." : "Check the provider's own update before changing your plans.",
      ...(officialNone?.checkedAt && officialUrl ? {relatedSource:{name:officialNone.name,url:officialUrl,checkedAt:officialNone.checkedAt}} : {}),
      sourceUrl: row.evidence,
      priority: 100 + (saved ? 30 : 0),
    });
  }
  // Only selected Ofgem service users see dated administrative portal notices.
  // Do not present them as nationwide power disruptions or infer account impact.
  if (saved && p.id==="GB:ofgem" && row.level===-3 &&
      row.confidence==="Official scheme portal notices" && official &&
      source.scope?.startsWith("Ofgem scheme portal:") && source.indicator==="advisory") {
    return record(p,source,saved,{group:"prepare",title:"Ofgem · named scheme portal notices",
      detail:row.summary,action:row.action,sourceUrl:row.evidence,priority:215,
      scope:"Named Ofgem scheme portals only; not electricity supply or account-specific impact."});
  }
  // The existing advisory adapters use controlled copy to distinguish an
  // actual notice list from an empty feed. No parsing untrusted headline text.
  if (row.level === -3 && official && source.indicator === "advisory" &&
      (saved || publicSectors.has(p.sector)) &&
      / lists (?:local (?:flood )?notices|service notices|local power-cut records|(?:unplanned|planned)(?: and planned)? outages in progress)\b/i.test(row.summary)) {
    return record(p, source, saved, {
      group: "watch",
      referenceOnly: true,
      title: p.name + " · local notices",
      detail: row.summary,
      action: "The publisher lists local notices. We cannot tell from this report whether your address or route is affected.",
      sourceUrl: row.evidence,
      priority: 110 + (saved ? 30 : 0) + (p.sector === "emergency" ? 10 : 0),
    });
  }
}
function railNotices(p: Place, row: Row, now: number, saved: boolean): MorningItem[] {
  // The rail parser PR supplies a trusted individual publisher link and
  // explicit notice category. Older generic operator summaries are not
  // time/route-level evidence so do not become briefing actions.
  if (p.id !== trustedTransport || !rowFresh(row, now)) return [];
  const source = row.sources.find((s) => s.pageRead && recent(s, now) &&
    https(s.url)?.startsWith("https://www.nationalrail.co.uk/"));
  if (!source) return [];
  const notices: MorningItem[] = [];
  for (const notice of (source.bulletins || []) as Bulletin[]) {
    const url = https(notice.url);
    if (!url || new URL(url).origin !== new URL(source.url).origin ||
        !new URL(url).pathname.startsWith("/disruptions/")) continue;
    const active = notice.label.endsWith(" · disruption notice");
    const planned = notice.label.endsWith(" · published notice") &&
      hasUpcomingNoticeDate(notice.detail, now, p.timezone);
    if (!active && !planned) continue;
    const item = record(p, source, saved, {
      group: "prepare",
      title: notice.label,
      detail: notice.detail,
      action: "Check the named route, travel date and operator's latest advice before travelling.",
      sourceUrl: url,
      priority: 210 + (saved ? 30 : 0) + (active ? 3 : 0),
    });
    if (item) notices.push(item);
  }
  return notices;
}

// Match only explicit publisher region labels. A county/borough/postcode
// or unknown area is not converted into a region without verified mapping.
function alertRegions(scope:string):string[] {
  const names = countryRegions.GB;
  const england = Object.keys(names).filter(r=>!["SCT","WLS","NIR"].includes(r));
  const known = scope.toLowerCase().split(/,\s*|\s+and\s+/).flatMap(part=>{
    const name=part.trim();
    if(name==="england") return england;
    if(name==="greater london") return ["LON"];
    const exact=Object.entries(names).find(([,label])=>label.toLowerCase()===name);
    return exact?[exact[0]]:[];
  });
  return [...new Set(known)];
}
function emergencyPhoneAlerts(p:Place,row:Row,now:number,saved:boolean,selectedRegion?:string):MorningItem[] {
  if(p.id!=="GB:emergency-alerts"||p.country!=="GB")return [];
  const page="https://www.gov.uk/alerts/current-alerts";
  const source=row.sources.find(s=>s.name==="GOV.UK Emergency Alerts Service" &&
    s.url===page && s.feedUrl===page && s.role==="service" && s.kind==="company" &&
    s.pageRead===true && !s.report && s.indicator==="advisory" && recent(s,now));
  if(!source)return [];
  const results:MorningItem[]=[];
  for(const b of source.bulletins??[]){
    const meta=b.emergencyAlert, url=https(b.url);
    if(b.label!=="Emergency phone alert"||!meta||typeof meta.scope!=="string"||
      !meta.scope.trim()||typeof meta.broadcastDate!=="string"||typeof meta.testNotice!=="boolean"||
      !/^(?:Sent 20\d{2}-\d{2}-\d{2} \d{2}:\d{2} UTC|Alert date \(UK\): \d{1,2} [A-Za-z]+ 20\d{2})$/.test(meta.broadcastDate)||
      !b.detail.startsWith(meta.scope+" · "+meta.broadcastDate+".")||
      !url||(url!==page&&!/^https:\/\/www\.gov\.uk\/alerts\/\d{1,2}-[a-z]{3}-20\d{2}(?:-\d+)?$/.test(url)))continue;
    const regions=alertRegions(meta.scope);
    const matches=Boolean(selectedRegion&&regions.includes(selectedRegion));
    const item=record(p,source,saved,{
      group:matches&&!meta.testNotice?"act":"watch",
      title:(meta.testNotice?"Official emergency phone alert test":"Official emergency phone alert")+" · "+meta.scope,
      detail:b.detail,
      action:meta.testNotice?"The publisher describes this alert as a test. Read the official notice for details.":matches?"The publisher’s named alert area includes your selected region. Read and follow the official alert instructions if they apply to you. Check the affected location; we cannot confirm your address is affected.":"Check whether this alert affects you. Read the official instructions for the named area; do not assume your location is affected.",
      sourceUrl:url,priority:matches&&!meta.testNotice?500:160,emergencyAlertArea:meta.scope,
      geography:regions.length?{kind:"regional",regions,basis:"reported-impact"}:{kind:"unknown",regions:[]},
    });
    if(item)results.push(item);
  }
  return results;
}

// Only the typed, verified, current-day CFS district schedule can create
// this single preparation item. It is not evidence of an active fire.
export function cfsPreparation(p:Place,row:Row,now:number,saved:boolean,selectedRegion?:string):MorningItem|undefined {
  if(p.id!=="AU:sa-cfs"||p.country!=="AU")return;
  const page="https://cfs.sa.gov.au/warnings-restrictions/restrictions/total-fire-bans-ratings/";
  const source=row.sources.find(s=>s.name==="SA CFS fire danger and total fire ban schedule" &&
    s.url===page && s.feedUrl==="https://data.eso.sa.gov.au/prod/cfs/criimson/fireDangerRating.xml" &&
    s.kind==="company" && s.role==="service" && s.pageRead===true && !s.report &&
    s.indicator==="advisory" && recent(s,now));
  const schedule=source?.cfsSchedule;
  if(!source||!schedule||!Array.isArray(schedule.districts)||!schedule.districts.length||schedule.districts.length>15)return;
  const actualDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Adelaide",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const end=Date.parse(schedule.expiresAt),issued=Date.parse(schedule.issuedAt);
  const expectedTomorrow=new Date(Date.parse(actualDay+"T00:00:00Z")+86400000).toISOString().slice(0,10);
  if(schedule.localDate!==actualDay||schedule.localExpiryDate!==expectedTomorrow||
    !Number.isFinite(end)||end<=now||!Number.isFinite(issued)||issued>now+60000||now-issued>=26*3600000)return;
  // A second expiry/rollover guard supplements source freshness.
  const localExpiry=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Adelaide",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(end);
  const ep=Object.fromEntries(localExpiry.map(x=>[x.type,x.value]));
  if(ep.year+"-"+ep.month+"-"+ep.day!==schedule.localExpiryDate||ep.hour!=="00"||ep.minute!=="00"||ep.second!=="00")return;
  const approvedDistricts=new Set(["Adelaide Metropolitan","Mount Lofty Ranges","Kangaroo Island","Mid North","Yorke Peninsula","Murraylands","Riverland","Upper South East","Lower South East","Flinders","North East Pastoral","Eastern Eyre Peninsula","North West Pastoral","Lower Eyre Peninsula","West Coast"]);
  const names=new Set<string>();
  const districtDetails:string[]=[];
  let catastrophic=0,extreme=0,high=0,bans=0;
  for(const d of schedule.districts){
    if(!approvedDistricts.has(d.name)||names.has(d.name)||typeof d.ban!=="boolean"||
      !["No Rating","No rating","Moderate","High","Extreme","Catastrophic"].includes(d.rating)||
      (!d.ban&&!["High","Extreme","Catastrophic"].includes(d.rating)))return;
    names.add(d.name);
    if(d.rating==="Catastrophic")catastrophic++;else if(d.rating==="Extreme")extreme++;else if(d.rating==="High")high++;
    if(d.ban)bans++;
    districtDetails.push(d.name+" · "+d.rating+" fire danger"+(d.ban?" · Total Fire Ban":""));
  }
  const inState=selectedRegion==="SA";
  return record(p,source,saved,{
    group:inState?"prepare":"watch",
    title:"SA CFS fire danger · "+catastrophic+" Catastrophic, "+extreme+" Extreme, "+bans+" fire bans",
    fireSummary: schedule.localDate+" · "+catastrophic+" Catastrophic, "+extreme+" Extreme, "+high+" High · "+bans+" districts with Total Fire Bans",
    fireAttribution: source.attribution,
    detail:schedule.localDate+" (South Australia local date); "+catastrophic+" Catastrophic, "+extreme+" Extreme, "+high+" High; "+bans+" districts with declared Total Fire Bans. Schedule ends at local midnight "+schedule.localExpiryDate+". This is a preparation schedule, not a live fire warning.",
    action:inState?"Only if you are in or travelling through a listed district: check and follow CFS restrictions, review your bushfire plan and avoid travel to Catastrophic-rated districts. Check live CFS warnings directly; we cannot confirm your location is affected.":"Check whether you are travelling to a listed South Australian district. Follow local CFS advice if relevant; this is not a warning for your selected region.",
    sourceUrl:page,priority:inState?260:120,fireDistricts:districtDetails,
    geography:{kind:"regional",regions:["SA"],basis:"publisher-remit"},
  });
}

export function morningBriefing(input: BriefingInput) {
  const {country, selectedRegion, region, saved, rows, now, collectedAt, online} = input;
  const fresh = forecastIsCurrent(collectedAt, now, online);
  const selected = new Map<string, Place>();
  for (const p of region) if (p.country === country) selected.set(p.id, p);
  for (const p of saved) if (p.country === country || p.country === "WW") selected.set(p.id, p);
  const pinIds = new Set(saved.map((p) => p.id));
  const items: MorningItem[] = [];
  if (fresh)
    for (const p of selected.values()) {
      const row = rows.get(p.id);
      if (!row) continue;
      const rail = railNotices(p, row, now, pinIds.has(p.id));
      const item = itemForRow(p, row, now, pinIds.has(p.id));
      if (item && !rail.length) items.push(item);
      items.push(...rail,...emergencyPhoneAlerts(p,row,now,pinIds.has(p.id),selectedRegion));
      const fire=cfsPreparation(p,row,now,pinIds.has(p.id),selectedRegion);
      if(fire)items.push(fire);
    }
  const order: BriefingGroup[] = ["act", "prepare", "watch"];
  items.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) ||
    b.priority - a.priority || Date.parse(b.checkedAt) - Date.parse(a.checkedAt) ||
    a.provider.localeCompare(b.provider));
  const unique = items.filter((i, n, all) =>
    all.findIndex((x) => x.sourceUrl === i.sourceUrl && x.providerId === i.providerId && x.detail === i.detail) === n);
  const groupBy = (list: MorningItem[], limit=4) => order.map((key) => {
    const all = list.filter((i) => i.group === key);
    return {key, items: all.slice(0, limit), additional: Math.max(0, all.length - limit)};
  });
  const references = unique.filter(i => i.referenceOnly);
  const actionable = unique.filter(i => !i.referenceOnly);
  const area = selectedRegion && countryRegions[country]?.[selectedRegion] ? selectedRegion : "";
  const parentRegion: Record<string,string> = {GPJ:"GP",GPT:"GP",KZNE:"KZN",WCCT:"WC"};
  const matchingArea = (i: MorningItem) => i.geography.regions.some(r=> r === area || parentRegion[r]===area || parentRegion[area]===r);
  const scopes = countryRegions[country] ? {
    national: actionable.filter(i => i.geography.kind === "national"),
    local: actionable.filter(i => i.geography.kind !== "national" && ((i.emergencyAlertArea||i.fireDistricts) ? Boolean(area)&&matchingArea(i) : (i.saved || !area || matchingArea(i)))),
    other: actionable.filter(i => i.geography.kind !== "national" && ((i.emergencyAlertArea||i.fireDistricts) ? !area||!matchingArea(i) : !i.saved && Boolean(area) && !matchingArea(i))),
  } : {national:[],local:actionable,other:[]};
  const sections = Object.entries(scopes).map(([key,list]) => ({key, groups:groupBy(list, list.length), total:list.length}));
  const groups = groupBy(actionable);
  const relevant = unique.filter(i=>scopes.national.includes(i)||scopes.local.includes(i));
  const relevantGroups=groupBy(relevant,relevant.length);
  const pins = saved.filter((p) => p.country === country || p.country === "WW");
  const incomplete = pins.filter((p) => {
    const r = rows.get(p.id);
    // General news or background company information is not verified
    // availability coverage even when a successful read exists.
    return !fresh || !r || r.partial || r.level < 0 || !rowFresh(r, now) ||
      !r.sources.some((s) => s.kind === "status" && recent(s, now) && s.indicator !== "advisory");
  }).length;
  return {fresh, groups, sections, references, relevantGroups, relevantTotal:relevant.length, total: unique.length, savedCount: pins.length, incomplete};
}
