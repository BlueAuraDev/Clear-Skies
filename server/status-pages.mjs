import { parseHTML } from "linkedom/worker";
import { royalMailPage } from "./royal-mail.mjs";

// Only extract the publisher's named service fields. Surrounding navigation,
// help text and page availability do not describe an operational state.
const bankCards = {
  card: ".promo-box-v3 .content",
  label: "h3.heading",
  value: ".c-103-rich-text",
  select:
    /^(mobile (banking )?app|online banking|debit cards|credit cards|cash machines|cashpoints®?)$/i,
};
const natwestCards = {
  card: ".single-content",
  label: ".title-wrapper h3",
  value: ".text-wrapper",
};
const layouts = {
  "GB:bank-of-scotland": bankCards,
  "GB:lloyds": bankCards,
  "GB:halifax": bankCards,
  "GB:barclays": {
    card: ".c-alert:has(.c-alert__head #error-hd)",
    fixed: "Service status",
    value: ".c-alert__head",
  },
  "GB:hsbc": {
    card: ".cc-column:has(.advanced-list .text-container)",
    label: "h2",
    value: ".advanced-list .text-container",
  },
  "GB:natwest": natwestCards,
  "GB:rbs": natwestCards,
  "GB:santander-uk": {
    card: ".service-status--content",
    label: "h3",
    value: ".field--name-bp-service-status-item-text",
  },
  "GB:tsb": {
    card: "table tr",
    label: "td:first-child",
    value: "td:nth-child(2)",
    select: /banking|TSB Smart Agent/i,
  },
  "GB:evri": {
    card: "#an-update-on-our-service + section",
    fixed: "Delivery and collection update",
    value: ".card__text",
  },
  "AU:best-practice": {
    card: ".status__each-toprow",
    label: ".each__title",
    value: ".each__status",
    omit: ".each__date",
  },
};
const text = (node) => node?.textContent.replace(/\s+/g, " ").trim() || "";
export function publishedPage(source, html, now = Date.now()) {
  if (source.owners.includes("GB:royal-mail")) return royalMailPage(html, now);
  const doc = parseHTML(html).document;
  const uid = source.owners[0].includes(":")
    ? source.owners[0]
    : "GB:" + source.owners[0];
  let bulletins = [];
  if (uid === "AU:ptv") {
    for (const line of doc.querySelectorAll(
      '[id="planned-disruptions-main"]',
    )) {
      const label = text(line.querySelector("h2"));
      if (!label) continue;
      const notices = [
        ...line.querySelectorAll(
          'li:has(h4 a[href^="/Service-Changes/planned-disruptions/"])',
        ),
      ];
      for (const n of notices) {
        const title = text(n.querySelector("h4")),
          period = text(n.querySelector(".caption"));
        if (title && period)
          bulletins.push({ label, detail: title + " · " + period });
      }
      if (
        !notices.length &&
        text(line).replace(label, "").trim() === "No planned disruptions"
      )
        bulletins.push({
          label,
          detail: "V/Line lists no planned disruptions for this line.",
        });
    }
  } else if (uid === "AU:telstra") {
    const heading = [...doc.querySelectorAll("main h3")].find(
      (h) =>
        text(h) === "Active Locations:" &&
        /Temporary Disaster Roaming currently active/.test(
          text(h.previousElementSibling),
        ),
    );
    const list = heading?.nextElementSibling;
    if (list?.tagName === "UL")
      bulletins = [...list.querySelectorAll("li")].map((li) => ({
        label: "Temporary Disaster Roaming",
        detail: text(li),
      }));
    // Telstra also publishes dated activations as paragraphs before its history.
    for (
      let line = list;
      line?.tagName === "P";
      line = line.nextElementSibling
    ) {
      const location = text(line.querySelector("strong"));
      const detail = text(line);
      if (
        !location ||
        !detail.startsWith(location) ||
        !/^\s*[-–—]\s*since\s+.+\d{1,2}\/\d{1,2}\/\d{2,4}$/i.test(
          detail.slice(location.length),
        )
      )
        break;
      bulletins.push({ label: "Temporary Disaster Roaming", detail });
    }
  } else if (uid === "AU:aussie-broadband") {
    const current = [...doc.querySelectorAll("h2")].find(
      (h) => text(h) === "Current Outages",
    );
    const register = current?.parentElement?.nextElementSibling?.querySelector(
      ".tr-wrap.w-dyn-list",
    );
    if (
      register &&
      text(register.querySelector(":scope > .w-dyn-empty")) ===
        "No items found."
    )
      bulletins = [
        {
          label: "Symbio major outages",
          detail:
            "Symbio lists no current entries in its major outage register.",
        },
      ];
    else if (register)
      bulletins = [...register.querySelectorAll(".tr-title")]
        .filter((n) => text(n))
        .map((n) => ({
          label: "Symbio major outage register",
          detail: text(n),
        }));
  } else if (uid === "GB:national-rail") {
    const notices = [], disruptedSummaries = [], summaries = [], seen = new Set();
    for (const list of doc.querySelectorAll("main ul[aria-label]")) {
      const category = list.getAttribute("aria-label");
      if (
        ![
          "Disruptions on these operators",
          "Good service for all other operators",
        ].includes(category)
      )
        continue;
      for (const group of list.querySelectorAll(
        'li [role="group"][aria-label]',
      )) {
        const summary = group.getAttribute("aria-label").replace(/\s+/g, " ").trim();
        const operator = text(group.querySelector("p"));
        if (!summary) continue;
        const disrupted = category === "Disruptions on these operators";
        let count = 0;
        for (const link of group.querySelectorAll("ul li a[href]")) {
          let url;
          try {
            url = new URL(link.getAttribute("href"), source.url);
          } catch {
            continue;
          }
          if (
            url.origin !== new URL(source.url).origin ||
            url.protocol !== "https:" || url.username || url.password ||
            !/^\/disruptions\/[^/]+\/?$/.test(url.pathname)
          )
            continue;
          const detail = [...(link.closest("li")?.querySelectorAll("p") || [])]
            .map(text).filter(Boolean).join(" · ");
          if (!detail || !operator) continue;
          count++;
          const key = operator + "\n" + url.href;
          if (seen.has(key)) continue;
          seen.add(key);
          notices.push({
            label: operator + (disrupted ? " · disruption notice" : " · published notice"),
            detail,
            url: url.href,
          });
        }
        if (count && operator)
          (disrupted ? disruptedSummaries : summaries).push({
            label: "Publisher's operator status · " + operator,
            detail: summary,
          });
        else
          (disrupted ? disruptedSummaries : summaries).push({ label: category, detail: summary });
      }
    }
    // Keep route-specific notices ahead of routine operator summaries. A
    // publisher's "good service" label may coexist with future notices.
    bulletins = [...notices, ...disruptedSummaries, ...summaries];
  } else if (uid === "GB:national-highways") {
    const categories = new Map();
    for (const card of doc.querySelectorAll("li.traffic-search-result")) {
      const title = text(card.querySelector(".traffic-search-result__heading"));
      const label = text(card.querySelector("span.bg-grey-5"));
      if (!title || !label) continue;
      if (!categories.has(label)) categories.set(label, new Set());
      categories.get(label).add(title);
    }
    bulletins = [...categories].map(([label, titles]) => ({
      label,
      detail: titles.size + " distinct notice headings on the published list.",
    }));
  } else if (uid === "AU:auspost") {
    for (const h of doc.querySelectorAll(
      "main .cmp-text h2,main .cmp-text h3",
    )) {
      const date = h.nextElementSibling;
      if (!/^\d{1,2} [A-Za-z]+ \d{4}$/.test(text(date))) continue;
      bulletins.push({
        label: text(h),
        detail: text(date) + " · " + text(date.nextElementSibling),
      });
    }
  } else if (uid === "GB:octopus") {
    const h = [...doc.querySelectorAll("h2")].find(
      (e) => text(e) === "Known problems",
    );
    for (const card of h?.parentElement?.nextElementSibling?.querySelectorAll(
      '[data-part="card-root"]',
    ) || []) {
      bulletins.push({
        label: text(card.querySelector('[data-part="card-headerTitle"]')),
        detail: text(card.querySelector('[data-part="card-body"]')),
      });
    }
  } else if (uid === "GB:companies-house") {
    let n = doc.querySelector(
      "#service-availability-and-planned-maintenance",
    )?.nextElementSibling;
    while (n && n.tagName !== "H2") {
      if (n.tagName === "H3" && n.nextElementSibling?.tagName === "P")
        bulletins.push({ label: text(n), detail: text(n.nextElementSibling) });
      n = n.nextElementSibling;
    }
  } else if (uid === "GB:co-op-bank") {
    let section = "";
    for (const n of doc.querySelectorAll(
      "#layout__body h2, #layout__body .highlight-container__content",
    )) {
      if (n.tagName === "H2") {
        section = /banking service status/i.test(text(n)) ? text(n) : "";
        const note = n.parentElement?.querySelector(":scope > p");
        if (section && text(note))
          bulletins.push({ label: section, detail: text(note) });
      } else if (section) {
        const title = n.querySelector("strong");
        if (!title) continue;
        const label = text(title);
        title.remove();
        bulletins.push({ label: section + " · " + label, detail: text(n) });
      }
    }
  } else if (uid === "GB:metro-bank") {
    for (const cell of doc.querySelectorAll(".individual-services__item")) {
      const icon =
        cell
          .querySelector('img[data-epi-property-name="Status"]')
          ?.getAttribute("src") || "";
      const state =
        /\/servicestatus_(good|warning|bad|poor|down)\.png(?:\?|$)/i.exec(icon);
      bulletins.push({
        label: text(cell.querySelector("p")),
        detail: state ? "Provider status icon · " + state[1] : "",
      });
    }
  } else if (uid === "GB:talktalk") {
    for (const cell of doc.querySelectorAll(".service-grid .service-data")) {
      bulletins.push({
        label: text(cell.previousElementSibling?.querySelector("h3")),
        detail: text(cell),
      });
    }
  } else if (uid === "ZA:afrihost") {
    for (const section of doc.querySelectorAll(
      "section:has(> .status-header)",
    )) {
      const heading = text(section.querySelector(".status-header h2"));
      const cards = [...section.querySelectorAll(".card-notice.--outage")];
      if (/^outages\b/i.test(heading) && cards.length) {
        bulletins.push({
          label: heading,
          detail: cards.length + " outage notices on the published list; local impact only.",
        });
        const localities = new Set(cards.map(c => text(c.querySelector(".card-header dt")))
          .filter(x => /^[A-Za-z][A-Za-z .'-]{0,70}$/.test(x) &&
            !/\b(?:road|rd|street|st|avenue|ave|lane|drive|place|crescent)\b/i.test(x)));
        for (const locality of localities)
          bulletins.push({
            label: heading + " · " + locality,
            detail: "Afrihost lists an outage notice for this locality; see the provider page for the affected network or address.",
          });
      }
    }
  } else {
    const layout = layouts[uid];
    if (!layout) throw Error("Unknown status page");
    for (const cell of doc.querySelectorAll(layout.card)) {
      if (layout.omit) cell.querySelector(layout.omit)?.remove();
      const label = layout.fixed || text(cell.querySelector(layout.label));
      if (!layout.select || layout.select.test(label))
        bulletins.push({
          label,
          detail: text(cell.querySelector(layout.value)),
        });
    }
  }
  if (!bulletins.length || bulletins.some((b) => !b.label || !b.detail))
    throw Error("Status fields unavailable");
  return {
    items: [],
    bulletins: [
      ...bulletins.slice(0, uid === "GB:national-rail" ? 50 : 20).map(({ label, detail, url }) => ({
        label: label.slice(0, 90),
        detail: detail.length > 220 ? detail.slice(0, 217) + "…" : detail,
        ...(url ? { url } : {}),
      })),
      ...(uid === "GB:national-rail" && bulletins.length > 50
        ? [{ label: "Additional operator notices", detail: "Read the publisher's full list for more entries." }]
        : []),
    ],
  };
}
