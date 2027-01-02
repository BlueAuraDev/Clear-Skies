// Standalone licensed CAP-AU adapter. Not registered for live collection yet.
// These records are public agency reports, not a substitute for primary alerts.
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { boundedText } from "./feed.mjs";

const MIN = 60_000;
const MAX_BYTES = 512_000;
const MAX_ALERTS = 200;
export const qldFireSource = Object.freeze({
  id: "AU:qld-fire-cap",
  name: "Queensland Fire Department",
  country: "AU",
  region: "Queensland",
  url: "https://publiccontent-gis-psba-qld-gov-au.s3.amazonaws.com/content/Feeds/BushfireCurrentIncidents/bushfireAlert_capau.xml",
  home: "https://www.fire.qld.gov.au/Current-Incidents",
  terms: "https://www.data.qld.gov.au/dataset/queensland-fire-and-rescue-current-bushfire-incidents",
  licence: "CC BY 4.0",
  attribution: "Queensland Fire Department / State of Queensland, CC BY 4.0. Source information may lag; points indicate general incident areas, not fire extent or spread.",
  freshForMinutes: 35,
  enabled: false,
});
const list = x => x == null || x === "" ? [] : Array.isArray(x) ? x : [x];
const text = x => typeof x === "string" ? x.trim() : "";
// Require explicit timezone; do not silently localise agency timestamps.
const date = x => {
  const s = text(x);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s)) return null;
  const [year,month,day] = s.slice(0,10).split("-").map(Number);
  const calendarDay = new Date(0);
  calendarDay.setUTCFullYear(year,month-1,day);
  if (calendarDay.getUTCFullYear() !== year || calendarDay.getUTCMonth() !== month-1 ||
      calendarDay.getUTCDate() !== day || Number(s.slice(11,13)) > 23 ||
      Number(s.slice(14,16)) > 59 || Number(s.slice(17,19)) > 59) return null;
  const value = Date.parse(s);
  return Number.isFinite(value) ? value : null;
};
const iso = x => x == null ? null : new Date(x).toISOString();
function safeLink(x) {
  try {
    const u = new URL(text(x));
    if (u.protocol === "https:" && !u.username && !u.password &&
      (u.hostname === "fire.qld.gov.au" || u.hostname.endsWith(".fire.qld.gov.au")))
      return u.href;
  } catch {}
  return qldFireSource.home;
}
function result(now, state, generated = null, records = [], cancellations = [], counts = {}) {
  return {
    source: qldFireSource,
    checkedAt: iso(now), generatedAt: iso(generated), state,
    records, cancellations, counts,
    coverage: "Queensland only; an empty, unavailable or stale feed does not establish safety.",
  };
}
const parser = new XMLParser({
  removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false,
  trimValues: true, processEntities: true,
});
const warningLevels = new Map([
  ["advice", "Advice"],
  ["watch and act", "Watch and Act"],
  ["emergency warning", "Emergency Warning"],
]);
const severityLevels = new Set(["Extreme", "Severe", "Moderate", "Minor", "Unknown"]);
const identity = (sender,id,sent) => JSON.stringify([sender,id,sent]);
function references(value) {
  const input = text(value);
  const refs = [];
  const pattern = /([^,\s]+),([^,]+),(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))(?:\s+|$)/gy;
  let cursor = 0;
  while (cursor < input.length) {
    const m = pattern.exec(input);
    if (!m || m.index !== cursor || refs.length >= MAX_ALERTS) return null;
    const sent = date(m[3]), id = m[2].trim();
    if (!id || sent == null) return null;
    refs.push({sender:m[1],id,sent});
    cursor = pattern.lastIndex;
  }
  return refs;
}
export function parseQldFireCap(raw, now = Date.now()) {
  if (!Number.isFinite(now) || typeof raw !== "string" ||
      new TextEncoder().encode(raw).byteLength > MAX_BYTES ||
      /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(raw) || XMLValidator.validate(raw) !== true)
    throw Error("Malformed or oversized QLD CAP");
  const feed = parser.parse(raw).EDXLDistribution;
  const generated = date(feed?.dateTimeSent);
  if (!feed || !text(feed.distributionID) || !/@fire\.qld\.gov\.au$/i.test(text(feed.senderID)) || feed.distributionStatus !== "Actual" ||
      feed.distributionType !== "Report" || generated == null || generated > now + 5*MIN)
    throw Error("Unrecognised or invalid QLD CAP distribution");
  if (now - generated > qldFireSource.freshForMinutes * MIN)
    return result(now, "stale", generated);

  const objects = list(feed.contentObject);
  if (objects.length > MAX_ALERTS) throw Error("Too many QLD CAP records");
  const envelopes = new Map();
  let skipped = 0;
  for (const obj of objects) {
    const alert = obj?.xmlContent?.embeddedXMLContent?.alert;
    if (!alert || Array.isArray(alert)) throw Error("Unexpected QLD CAP content");
    const id = text(alert.identifier), sender = text(alert.sender), sent = date(alert.sent);
    if (!id || sender !== text(feed.senderID) || sent == null || sent > now + 5*MIN ||
        alert.status !== "Actual" || alert.scope !== "Public" ||
        !["Alert","Update","Cancel"].includes(alert.msgType)) {
      if (alert.status === "Actual" && alert.scope === "Public" &&
          sender === text(feed.senderID) && ["Update","Cancel"].includes(alert.msgType))
        throw Error("Invalid QLD CAP update or cancellation");
      skipped++; continue;
    }
    const refs = references(alert.references);
    if (!refs || (alert.msgType !== "Alert" && !refs.length) ||
        refs.some(r => r.sender !== sender || r.sent > sent)) {
      throw Error("Invalid QLD CAP reference");
    }
    const key = identity(sender,id,sent);
    // Reject contradictory duplicate identities, rather than choose one.
    if (envelopes.has(key) && JSON.stringify(envelopes.get(key).alert) !== JSON.stringify(alert))
      throw Error("Contradictory duplicate QLD CAP record");
    envelopes.set(key,{alert,id,sender,sent,refs});
  }

  // References cancel/supersede precisely the old message, not a location,
  // and even an expired update must not cause the older alert to reappear.
  const suppressed = new Set();
  for (const envelope of envelopes.values())
    if (envelope.alert.msgType !== "Alert")
      for (const r of envelope.refs) suppressed.add(identity(r.sender,r.id,r.sent));
  const records = [], cancellations = [];
  for (const [key, {alert,id,sent,refs}] of envelopes) {
    const common = {
      id, messageType: alert.msgType, sentAt: iso(sent),
      references: refs.map(r => ({id:r.id,sentAt:iso(r.sent)})),
      country: "AU", region:"Queensland",
    };
    if (alert.msgType === "Cancel") { cancellations.push(common); continue; }
    if (suppressed.has(key)) {skipped++; continue;}
    const infos = list(alert.info).filter(i => !i.language || /^en(?:-|$)/i.test(i.language));
    // The publisher currently supplies one English info record. Reject an
    // ambiguous multi-info record rather than silently discard a smaller area.
    if (infos.length !== 1) {skipped++; continue;}
    const info = infos[0], expiry = date(info.expires);
    const effective = info.effective ? date(info.effective) : sent;
    const onset = info.onset ? date(info.onset) : null;
    if (expiry == null || effective == null || (info.onset && onset == null) ||
        expiry <= now || expiry <= sent || effective > now) {
      skipped++; continue;
    }
    const params = new Map(list(info.parameter).map(p=>[text(p?.valueName),text(p?.value)]));
    const eventCodes = list(info.eventCode).map(p=>text(p?.value)).filter(Boolean);
    const event = text(info.event), incidentType = params.get("IncidentType") || null;
    const area = list(info.area).map(a=>text(a?.areaDesc)).filter(Boolean);
    if (!event || !area.length || !text(info.headline)) {skipped++; continue;}
    const publisherLevel = params.get("AlertLevel") || null;
    const warningLevel = warningLevels.get((publisherLevel || "").toLowerCase()) || null;
    const permitted = /\bPERMITTED BURN\b/i.test(incidentType || "");
    const response = list(info.responseType).map(text).filter(Boolean);
    const resolved = response.includes("AllClear");
    const category = resolved ? "resolution" :
      permitted && warningLevel ? "unclassified" :
      permitted ? "permitted-burn" :
      warningLevel ? "public-warning" :
      ["information","notification"].includes((publisherLevel || "").toLowerCase()) ? "incident-information" :
      "unclassified";
    records.push({
      ...common,
      category, warningLevel: category === "public-warning" ? warningLevel : null,
      publisherLevel, incidentType, hazard: event, eventCodes,
      severity: severityLevels.has(info.severity) ? info.severity : null,
      urgency: text(info.urgency) || null, certainty: text(info.certainty) || null,
      responseTypes: response,
      areas: [...new Set(area)],
      // Publisher copy; render as plain text, not trusted HTML or instructions.
      headline: text(info.headline), officialAction: text(info.instruction) || null,
      effectiveAt: iso(effective), onsetAt: iso(onset), expiresAt: iso(expiry),
      sourceUrl: safeLink(info.web), source: qldFireSource.name,
    });
  }
  return result(now,"read",generated,records,cancellations,{received:objects.length,skipped});
}
export async function readQldFireCap({now = Date.now(), fetcher = fetch} = {}) {
  try {
    const r = await fetcher(qldFireSource.url, {
      redirect:"error", signal:AbortSignal.timeout(12000),
      headers:{Accept:"application/xml, text/xml, application/octet-stream", "User-Agent":"ClearSkiesPrototype/0.3 (+https://github.com/BlueAuraDev/Clear-Skies)"},
    });
    if (!r.ok) throw Error("QLD CAP not available");
    const advertised = Number(r.headers.get("content-length"));
    if (advertised > MAX_BYTES) { await r.body?.cancel(); throw Error("Oversized QLD CAP"); }
    return parseQldFireCap(await boundedText(r, MAX_BYTES),now);
  } catch {
    return result(now,"unavailable");
  }
}
