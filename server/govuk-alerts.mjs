import { parseHTML } from "linkedom/worker";

export const currentAlertsUrl = "https://www.gov.uk/alerts/current-alerts";
const origin = "https://www.gov.uk";
const text = (n) => n?.textContent.replace(/\s+/g, " ").trim() || "";
const fail = () => { throw Error("Unverified GOV.UK current alerts listing"); };
const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const dayInUK = (now) => new Intl.DateTimeFormat("en-CA", {
  timeZone:"Europe/London", year:"numeric", month:"2-digit", day:"2-digit",
}).format(now);

function alertDate(path, now) {
  // Publisher's get_url_for_alert derives this date from the local broadcast
  // start day. It is not a publication/update timestamp or an expiry time.
  const match = /^\/alerts\/(\d{1,2})-([a-z]{3})-(20\d{2})(?:-[2-9]\d*|-[1-9]\d+)?$/.exec(path);
  if (!match) fail();
  const d = Number(match[1]), m = months.indexOf(match[2]), y = Number(match[3]);
  const date = new Date(Date.UTC(y,m,d));
  if (m < 0 || date.getUTCMonth() !== m || date.getUTCDate() !== d ||
      date.toISOString().slice(0,10) > dayInUK(now)) fail();
  return new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"}).format(date);
}

export function govukCurrentAlerts(html, now = Date.now()) {
  // /alerts is delegated separately from GOV.UK Content API; the linked
  // Atom feed contains past notices and is capped at 20 entries. Only the
  // current-list page explicitly declares which public broadcasts are current.
  const { document: doc } = parseHTML(html);
  const main = doc.querySelector("main#main-content");
  if (!main || text(main.querySelector("h1")) !== "Current alerts" ||
      doc.querySelector('meta[property="og:url"]')?.getAttribute("content") !== currentAlertsUrl ||
      ![...doc.querySelectorAll("a[href]")].some(a =>
        text(a) === "Open Government Licence v3.0" &&
        /^https?:\/\/www\.nationalarchives\.gov\.uk\/doc\/open-government-licence\/version\/3\/?$/.test(a.getAttribute("href")))) fail();
  const columns = main.querySelectorAll(":scope > .govuk-grid-row > .govuk-grid-column-two-thirds");
  if (columns.length !== 2 || !columns[0].querySelector("h1")) fail();
  const content = columns[1];
  const children = [...content.children];
  const empty = children.length === 1 && children[0].tagName === "P" &&
    text(children[0]) === "There are no current alerts.";
  const validUntil = new Date(now + 20 * 60000).toISOString();
  if (empty) return {
    items:[], indicator:"advisory", validUntil,
    advisory:"GOV.UK lists no current emergency phone alerts. This checks only the public phone-alert list, not all hazards or local emergencies.",
    bulletins:[],
  };
  const cards = children.filter(c => c.matches(".govuk-grid-row"));
  if (!cards.length || cards.length > 20 || children.some(c =>
    !c.matches(".govuk-grid-row,hr.govuk-section-break"))) fail();
  const bulletins = [], urls = new Set();
  for (const card of cards) {
    const body = card.querySelector(".govuk-grid-column-full > .alerts-icon__container");
    const heading = body?.querySelector(".alerts-alert__title");
    if (!body || !heading) fail();
    let scope, date, url;
    if (text(heading) === "Emergency Alert") {
      // Single-alert extended template has the exact sent timestamp and
      // explicit named area. Do not infer the alert's area from UK language.
      if (cards.length !== 1) fail();
      const sent = body.querySelector("p > time[datetime]");
      const stamp = sent?.getAttribute("datetime");
      if (!stamp || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(stamp) ||
          !/(?:Z|[+-]\d{2}:\d{2})$/.test(stamp) ||
          !Number.isFinite(Date.parse(stamp)) ||
          new Date(stamp.slice(0,10)+"T00:00:00Z").toISOString().slice(0,10) !== stamp.slice(0,10) ||
          Date.parse(stamp) > now + 60000 ||
          !text(sent.parentElement).startsWith("Sent by the UK government ")) fail();
      const areas = [...body.querySelectorAll("p.govuk-body")].map(text)
        .filter(p => /^This alert was sent to .+\.$/.test(p));
      if (areas.length !== 1) fail();
      scope = areas[0].slice("This alert was sent to ".length,-1);
      date = "Sent " + new Date(stamp).toISOString().replace("T"," ").slice(0,16) + " UTC";
      url = currentAlertsUrl;
    } else {
      // Multiple-alert cards contain named area and canonical per-alert
      // URL, whose date is the publisher's UK broadcast start day.
      const hidden = heading.querySelector(".govuk-visually-hidden");
      if (text(hidden) !== "Emergency alert sent to") fail();
      scope = text(heading).slice(text(hidden).length).trim();
      const links = [...body.querySelectorAll("a[href]")].filter(a =>
        text(a).startsWith("More information about this alert"));
      if (links.length !== 1) fail();
      let parsed;
      try { parsed = new URL(links[0].getAttribute("href"),origin); } catch { fail(); }
      if (parsed.origin !== origin || parsed.search || parsed.hash ||
          parsed.username || parsed.password) fail();
      date = "Alert date (UK): " + alertDate(parsed.pathname,now);
      url = parsed.href;
    }
    if (!scope || scope.length > 1000 || urls.has(url)) fail();
    urls.add(url);
    bulletins.push({
      label:"Emergency phone alert",
      emergencyAlert:{scope, broadcastDate:date, testNotice: [...body.querySelectorAll("p")].some(p=>/\b(?:this is a test|the UK government is testing Emergency Alerts|Prawf o wasanaeth Rhybuddion Argyfwng)\b/i.test(text(p)))},
      detail:scope+" · "+date+". Read the official alert and follow its instructions if relevant to your area.",
      url,
    });
  }
  return {
    items:[], indicator:"advisory", validUntil, bulletins,
    advisory:"GOV.UK lists "+bulletins.length+" current public emergency phone "+(bulletins.length === 1 ? "alert" : "alerts")+". Check the named areas and official instructions; the list alone does not establish whether your area is affected or rule out other hazards.",
  };
}

// GOV.UK serves the delegated site through a CDN (observed s-maxage=1800,
// stale-if-error=1800). Never extend a cached response beyond its shared TTL;
// request success is not proof that an aged response is still current.
export function govukCacheValidity(headers, now) {
  const readAge = headers.get("age");
  if (readAge !== null && !/^\d+$/.test(readAge)) fail();
  const age = Number(readAge || 0);
  const cc = headers.get("cache-control") || "";
  const shared = /(?:^|,)\s*s-maxage\s*=\s*(\d+)\s*(?:,|$)/i.exec(cc);
  const ordinary = /(?:^|,)\s*max-age\s*=\s*(\d+)\s*(?:,|$)/i.exec(cc);
  const ttl = Math.min(1800, Number(shared?.[1] ?? ordinary?.[1] ?? 1800));
  const date = headers.get("date");
  if (readAge === null && !date) fail();
  const responseAge = date ? Math.max(0,(now - Date.parse(date))/1000) : 0;
  if (!Number.isFinite(responseAge) || !Number.isSafeInteger(age) ||
      !Number.isFinite(ttl) || Math.max(responseAge,age) >= ttl ||
      /(?:^|,)\s*11[01]\s/.test(headers.get("warning")||"")) fail();
  return new Date(now + Math.min(1200,ttl-Math.max(responseAge,age))*1000).toISOString();
}
