import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { publishedPage } from "./status-pages.mjs";

const statusSchema = z.object({
  status: z.object({
    indicator: z.enum(["none", "minor", "major", "critical", "maintenance"]),
  }),
  incidents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      updated_at: z.iso.datetime({ offset: true }),
      shortlink: z.string(),
      status: z.string(),
      incident_updates: z.array(z.object({ body: z.string() })),
    }),
  ),
});
const xml = new XMLParser({
  ignoreAttributes: false,
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  parseTagValue: false,
});
const list = (value) =>
  value == null ? [] : Array.isArray(value) ? value : [value];
const clean = (value) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const secure = (url) => {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
};

export async function readFeed(source, fetcher = fetch) {
  const r = await fetcher(source.url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      "User-Agent":
        "ClearSkiesPrototype/0.3 (+https://github.com/BlueAuraDev/Clear-Skies)",
      Accept:
        source.format === "status-html"
          ? "text/html"
          : source.kind === "status" || source.format === "json-api"
            ? "application/json"
            : "application/rss+xml, application/atom+xml, application/xml, text/xml",
    },
  });
  if (!r.ok) {
    const error = Error("Source returned " + r.status);
    if (r.status === 429 || r.status === 503) {
      const retry = r.headers.get("Retry-After");
      const retryAt =
        retry && /^\d+$/.test(retry)
          ? Date.now() + Number(retry) * 1000
          : Date.parse(retry);
      error.retryAt = Math.max(
        Date.now() + 600000,
        Number.isFinite(retryAt) ? retryAt : 0,
      );
    }
    throw error;
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let size = 0,
    body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (
      size > (source.owners?.includes("GB:northern") ? 6_000_000 : 2_000_000)
    ) {
      await reader.cancel();
      throw Error("Feed too large");
    }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  return parseFeed(source, body);
}
export function parseFeed(s, body) {
  if (s.format === "status-html") return publishedPage(s, body);
  if (s.format === "json-api") {
    const data = JSON.parse(body);
    if (s.owners.some((id) => ["GB:ukpn", "GB:npg"].includes(id))) {
      const { total_count: count } = z
        .object({
          total_count: z.number().int().nonnegative(),
          results: z.array(z.unknown()).length(0),
        })
        .parse(data);
      return {
        indicator: "advisory",
        advisory: count
          ? "The network lists local power-cut records. Check its map for current and restored services."
          : "The network lists no power-cut records in this feed.",
        items: [],
      };
    }
    if (s.owners.includes("ZA:rsaweb")) {
      const page = z
        .object({
          name: z.literal("RSAWEB Consumer Notices"),
          status: z.enum(["UP", "HASISSUES", "UNDERMAINTENANCE"]),
        })
        .parse(data.page);
      return {
        indicator: {
          UP: "none",
          HASISSUES: "minor",
          UNDERMAINTENANCE: "maintenance",
        }[page.status],
        items: [],
      };
    }
    if (s.owners.includes("WW:replicate")) {
      const c = z
        .object({
          id: z.literal("fvgfcmy66tdr"),
          name: z.literal("Replicate"),
          status: z.enum([
            "operational",
            "degraded_performance",
            "partial_outage",
            "major_outage",
            "under_maintenance",
          ]),
        })
        .parse(data.component);
      return {
        indicator: {
          operational: "none",
          degraded_performance: "minor",
          partial_outage: "minor",
          major_outage: "major",
          under_maintenance: "maintenance",
        }[c.status],
        items: [],
      };
    }
    if (s.owners.includes("WW:salesforce")) {
      const incidents = z
        .array(
          z.object({
            id: z.number().int().positive(),
            status: z.literal("Active"),
            updatedAt: z.iso.datetime({ offset: true }),
          }),
        )
        .parse(data);
      return {
        indicator: incidents.length ? "minor" : "none",
        items: incidents.map((i) => ({
          title: "Salesforce incident " + i.id,
          url: "https://status.salesforce.com/incidents/" + i.id,
          date: i.updatedAt,
          excerpt: "",
        })),
      };
    }
    if (
      s.owners.some(
        (id) => id.endsWith(":apple-services") || id === "WW:apple-inc",
      )
    ) {
      const event = z.object({
        eventStatus: z.enum(["ongoing", "resolved", "completed"]),
        message: z.string().nullish(),
        epochStartDate: z.number().finite(),
      });
      const page = z
        .object({
          drMessage: z.null(),
          services: z
            .array(
              z.object({
                serviceName: z.string().min(1),
                events: z.array(event),
              }),
            )
            .min(1),
        })
        .parse(data);
      const active = page.services.flatMap((svc) =>
        svc.events
          .filter((e) => e.eventStatus === "ongoing")
          .map((e) => ({
            title: svc.serviceName + " service update",
            url: s.home,
            date: new Date(e.epochStartDate).toISOString(),
            excerpt: clean(e.message),
          })),
      );
      return { indicator: active.length ? "minor" : "none", items: active };
    }
    if (s.owners.includes("ZA:eskom")) {
      if (!/^[1-9]$/.test(String(data))) throw Error("Unknown Eskom status");
      const stage = Number(data) - 1;
      return {
        indicator: stage ? "minor" : "none",
        serviceText: stage
          ? "Eskom lists Stage " +
            stage +
            " load shedding. Local power times may vary."
          : "Eskom lists no national load shedding. Local power conditions may vary.",
        items: [],
      };
    }
    if (
      s.owners.some((id) => ["AU:nsw-rfs", "AU:vic-emergency"].includes(id))
    ) {
      if (
        data.type !== "FeatureCollection" ||
        !Array.isArray(data.features) ||
        data.features.some((f) => f?.type !== "Feature")
      )
        throw Error("Unknown public notice format");
      return {
        indicator: "advisory",
        advisory:
          s.name +
          (data.features.length
            ? " lists local notices. Check its official map for your area."
            : " lists no current notices."),
        items: [],
      };
    }
    if (s.owners.includes("GB:tfl")) {
      if (
        !Array.isArray(data) ||
        !data.length ||
        !data.every(
          (l) =>
            Array.isArray(l.lineStatuses) &&
            l.lineStatuses.length &&
            l.lineStatuses.every((x) => Number.isInteger(x.statusSeverity)),
        )
      )
        throw Error("Invalid transport status");
      const current = data
        .flatMap((l) => l.lineStatuses)
        .filter(
          (x) =>
            !x.validityPeriods?.length ||
            x.validityPeriods.some(
              (v) =>
                (!v.fromDate || Date.parse(v.fromDate) <= Date.now()) &&
                (!v.toDate || Date.parse(v.toDate) >= Date.now()),
            ),
        );
      if (!current.length || current.some((x) => x.statusSeverity === 0))
        throw Error("No current transport status");
      return {
        indicator: current.some((x) => x.statusSeverity !== 10)
          ? "minor"
          : "none",
        items: [],
      };
    }
    if (!Array.isArray(data.items)) throw Error("Invalid advisory feed");
    if (s.owners.includes("GB:fsa")) {
      return {
        items: data.items
          .map((i) => ({
            title: clean(i.title),
            date: i.modified || i.created,
            url: i["@id"]?.replace(/^http:/, "https:"),
            excerpt: "",
          }))
          .filter(
            (i) =>
              i.title && secure(i.url) && Number.isFinite(Date.parse(i.date)),
          ),
      };
    }
    if (data.items.some((i) => typeof i.severityLevel !== "number"))
      throw Error("Invalid flood update");
    return {
      indicator: "advisory",
      advisory: data.items.length
        ? "The Environment Agency lists local flood notices. Check its map for your area."
        : "The Environment Agency lists no current flood notices.",
      items: [],
    };
  }
  if (s.kind === "status") {
    const page = statusSchema.parse(JSON.parse(body));
    const items = page.incidents
      .filter((i) => !["resolved", "postmortem"].includes(i.status))
      .map((i) => ({
        title: i.name,
        url: secure(i.shortlink) ? i.shortlink : s.home,
        date: i.updated_at,
        excerpt: clean(i.incident_updates[0]?.body).slice(0, 750),
      }));
    return { indicator: page.status.indicator, items };
  }
  // Some publisher templates emit diagnostic comments before the XML declaration.
  body = body.replace(/^(?:\s|<!--[^]*?-->)+(?=<\?xml\b)/, "");
  if (/<!DOCTYPE/i.test(body) || XMLValidator.validate(body) !== true)
    throw Error("Unexpected feed");
  const doc = xml.parse(body);
  if (!doc.rss?.channel && !doc.feed && !doc["rdf:RDF"])
    throw Error("Unexpected feed");
  if (s.format === "translink-rss") {
    // Translink dates the channel, not each notice. Do not assign that date to individual reports.
    const channel = doc.rss?.channel;
    const notices = list(channel?.item);
    if (
      !channel ||
      !secure(channel.link) ||
      new URL(channel.link).hostname !== "translink.com.au" ||
      notices.some(
        (i) =>
          !clean(i.title) ||
          !secure(i.link) ||
          new URL(i.link).hostname !== "translink.com.au",
      )
    )
      throw Error("Unexpected Translink notice format");
    return {
      indicator: "advisory",
      advisory: notices.length
        ? "Translink lists service notices. Check its updates for the routes and dates involved."
        : "Translink lists no notices in this feed. Check your route before travelling.",
      items: [],
    };
  }
  const items = list(
    doc.rss?.channel?.item ?? doc.feed?.entry ?? doc["rdf:RDF"]?.item,
  )
    .map((i) => {
      const link =
        typeof i.link === "string"
          ? i.link
          : list(i.link).find(
              (l) => !l["@_rel"] || l["@_rel"] === "alternate",
            )?.["@_href"];
      return {
        title: clean(i.title?.["#text"] ?? i.title),
        url: link,
        date: i.pubDate ?? i.updated ?? i.published ?? i["dc:date"],
        excerpt: clean(
          i.description ?? i.summary?.["#text"] ?? i.summary,
        ).slice(0, 750),
      };
    })
    .filter(
      (i) => i.title && secure(i.url) && Number.isFinite(Date.parse(i.date)),
    );
  // The ECB MID channel also publishes exchange rates and monetary policy notices.
  return {
    items:
      s.format === "ecb-mid"
        ? items.filter((i) =>
            /\b(?:T2|T2S|TIPS|TARGET2?|TARGET2-Securities)\b/i.test(i.title),
          )
        : items,
  };
}
