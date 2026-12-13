import { parseHTML } from "linkedom/worker";

const text = (n) => n?.textContent.replace(/\s+/g, " ").trim() || "";
const cells = (row) => Array.from(row.children, text);
const percentage = (value) =>
  /^\d+(?:\.\d+)?%?$/.test(value) && parseFloat(value) <= 100;

function upReport(doc) {
  const table = doc.querySelector('[class*="up-time__AvailabilityTable"]');
  const header = text(table?.querySelector('[class*="DesktopTableHead"]'));
  const period = /^Service availability % \(([A-Za-z ,&]+ \d{4})\)$/.exec(
    header,
  )?.[1];
  if (!period) return [];
  return [...table.querySelectorAll('[class*="__RowContainer"]')].flatMap(
    (row) => {
      const value = text(
        row.querySelector('[class*="__StatsContainer"] > div'),
      );
      const label = text(row.querySelector('[class*="__RowTitle"]'));
      return label && value.endsWith("%") && percentage(value)
        ? [{ label, detail: period + " · " + value + " availability" }]
        : [];
    },
  );
}

function rbaReport(doc) {
  const table = [...doc.querySelectorAll("table")].find((t) =>
    /^System Availability: \d{4}$/.test(text(t.querySelector("caption"))),
  );
  if (!table) return [];
  const headers = [...table.querySelectorAll("thead th")].map(text);
  const quarter = /^(March|June|September|December) quarter Per cent$/i.exec(
    headers.at(-1),
  );
  if (headers[0] !== "System" || !quarter) return [];
  const period =
    quarter[1] + " quarter " + text(table.querySelector("caption")).slice(-4);
  return [...table.querySelectorAll("tbody tr")].flatMap((row) => {
    const name = row.querySelector('th[scope="row"]');
    name?.querySelector("sup")?.remove();
    const value = text(row.lastElementChild);
    return text(name) &&
      row.children.length === headers.length &&
      percentage(value)
      ? [
          {
            label: text(name),
            detail: period + " · " + value + "% availability",
          },
        ]
      : [];
  });
}

function revolutReport(doc) {
  let n = doc.querySelector("h2#uptime")?.nextElementSibling;
  while (n && n.tagName !== "H2" && n.tagName !== "DETAILS")
    n = n.nextElementSibling;
  if (n?.tagName !== "DETAILS") return [];
  const table = n.querySelector("table");
  if (
    !table ||
    cells(table.querySelector("thead tr")).join("|") !==
      "Date|Open Banking API|Retail|Business"
  )
    return [];
  const latest = [...table.querySelectorAll("tbody tr")]
    .map(cells)
    .filter(
      ([day, percent]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        percentage(percent) &&
        percent.endsWith("%"),
    )
    .sort((a, b) => b[0].localeCompare(a[0]))[0];
  return latest
    ? [
        {
          label: "Open Banking API",
          detail: latest[0] + " · " + latest[1] + " published daily uptime",
        },
      ]
    : [];
}

function nbnRegister(doc) {
  const table = [...doc.querySelectorAll("table")].find(
    (t) => text(t.querySelector("caption")) === "ACMA outage register",
  );
  if (!table) return [];
  const headers = [...table.querySelectorAll("thead th")].map(text);
  const type = headers.indexOf("Outage type"),
    published = headers.indexOf("Date entry first published");
  if (type < 0 || published < 0) return [];
  const months = new Map();
  for (const row of table.querySelectorAll("tbody tr")) {
    const category = text(row.children[type]);
    const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(
      text(row.children[published]),
    );
    if (!date || !/^(?:major|significant local) outage$/i.test(category))
      continue;
    const month = date[3] + "-" + date[2];
    if (!months.has(month)) months.set(month, new Map());
    const counts = months.get(month);
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  const month = [...months.keys()].sort().at(-1);
  return month
    ? [...months.get(month)].map(([label, count]) => ({
        label,
        detail: count + " register entries first published in " + month,
      }))
    : [];
}

const reports = {
  "AU:up-bank": upReport,
  "AU:rba": rbaReport,
  "GB:revolut": revolutReport,
  "AU:nbn": nbnRegister,
};
export function availabilityReport(source, body) {
  const owner = source.owners[0];
  const bulletins = reports[owner.includes(":") ? owner : "GB:" + owner]?.(
    parseHTML(body).document,
  );
  if (!bulletins?.length) throw Error("Published report fields unavailable");
  return { items: [], bulletins };
}

export function uberNewsroom(source, body) {
  const path =
    new URL(source.url).pathname.split("/").slice(0, 4).join("/") + "/";
  const items = new Map();
  for (const tag of parseHTML(body).document.querySelectorAll(
    '[data-baseweb="tag"] [title="Uber Eats"]',
  )) {
    const card = tag.closest('div[data-baseweb="block"]');
    const container = card?.closest(
      '[data-testid="newsroom-article-feed-card"]',
    );
    const link =
      card?.querySelector("a[href]") ||
      container?.querySelector(":scope > a[href]");
    const url = link?.getAttribute("href");
    const heading =
      text(link) ||
      text(container?.querySelector("h2,h3")) ||
      "Uber Eats newsroom announcement";
    const day = text(card?.lastElementChild);
    if (
      !url?.startsWith("https://www.uber.com" + path) ||
      !heading ||
      !/^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(day) ||
      !Number.isFinite(Date.parse(day + " UTC"))
    )
      continue;
    items.set(url, {
      title: heading.slice(0, 240),
      url,
      date: new Date(day + " UTC").toISOString().slice(0, 10),
      excerpt: "",
    });
  }
  if (!items.size) throw Error("Regional Uber Eats announcements unavailable");
  return {
    items: [...items.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20),
  };
}
