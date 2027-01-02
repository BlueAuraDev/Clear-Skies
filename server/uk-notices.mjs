// A small projection of data already collected. No additional requests,
// classification, provider status changes or copies of article bodies.
import { banned } from "./public-copy.mjs";

const departments = new Map([
  ["desnz-publisher", "Department for Energy Security and Net Zero"],
  ["hmt-publisher", "HM Treasury"],
  ["hmrc-publisher", "HMRC"],
  ["dwp-publisher", "Department for Work and Pensions"],
  ["cabinet-office-publisher", "Cabinet Office"],
  ["home-office-publisher", "Home Office"],
  ["dft-publisher", "Department for Transport"],
  ["dvla-publisher", "DVLA"],
  ["dvsa-publisher", "DVSA"],
  ["ukhsa-publisher", "UK Health Security Agency"],
  ["environment-agency-publisher", "Environment Agency"],
]);

// The API also returns withdrawn notices (4). Count distinct active areas,
// not properties. Withhold a partial, ambiguous or unfamiliar breakdown.
export function floodAreas(items) {
  const ids = new Set(),
    counts = [0, 0, 0];
  for (const { floodAreaID: id, severityLevel: level } of items) {
    if (
      typeof id !== "string" ||
      !id.trim() ||
      ids.has(id) ||
      ![1, 2, 3, 4].includes(level)
    )
      return;
    ids.add(id);
    if (level < 4) counts[level - 1]++;
  }
  if (counts.some(Boolean)) return counts;
}

export function ukNotices(checks, now, dayOf) {
  const notices = [];
  const today = dayOf(now);
  for (const { source, success, ok, data } of checks) {
    const department = departments.get(source.id);
    if (
      !department ||
      !ok ||
      !source.verified ||
      source.role !== "publisher" ||
      source.format !== "atom" ||
      !source.licence?.startsWith("Open Government Licence v3") ||
      !/^https:\/\/www\.gov\.uk\/government\/organisations\/[a-z0-9-]+\.atom$/.test(
        source.url,
      ) ||
      !success ||
      success > now ||
      dayOf(success) !== today
    )
      continue;
    for (const { title, url, date } of data.items) {
      const updated = Date.parse(date);
      if (
        !Number.isFinite(updated) ||
        updated > success ||
        dayOf(updated) !== today ||
        typeof title !== "string" ||
        !title.trim() ||
        title.length > 165 ||
        banned.test(title) ||
        /[<>]|https?:|www\.|@/i.test(title) ||
        !/^https:\/\/www\.gov\.uk\/government\/news\/[a-z0-9-]+\/?$/.test(url)
      )
        continue;
      // Atom supplies the last update, which can differ from first publication.
      const topic = /\b(scam[s]?|phishing|fraud|cyber security)\b/i.test(title)
        ? "scams"
        : /\b(energy bills?|price cap|cost of living|pensions?|tax credits?|universal credit|child benefit|tax return[s]?)\b/i.test(
              title,
            )
          ? "money"
          : /\b(rail fares?|bus fares?|driving tests?|train tickets?)\b/i.test(
                title,
              )
            ? "transport"
            : /\b(households?|council tax|passports?|school meals?|vaccinations?)\b/i.test(
                  title,
                )
              ? "government"
              : null;
      if (topic)
        notices.push({
          topic,
          department,
          providerId: source.owners[0],
          name: source.name,
          headline: title,
          url,
          updated: new Date(updated).toISOString(),
          checkedAt: new Date(success).toISOString(),
        });
    }
  }
  const seen = new Set();
  return notices
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .filter((n) => {
      if (seen.has(n.url) || seen.has(n.headline)) return false;
      seen.add(n.url);
      seen.add(n.headline);
      return true;
    })
    .slice(0, 8);
}
