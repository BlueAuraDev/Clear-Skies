import { floodAreas } from "./uk-notices.mjs";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { cfsCurrentBanSchedule } from "./cfs-fire-ban.mjs";
import { tflLines } from "./tfl-lines.mjs";
import { publishedPage } from "./status-pages.mjs";

import { availabilityReport, uberNewsroom } from "./official-updates.mjs";

import { actIncidents } from "./act-incidents.mjs";
import { parseFsa } from "./useful-today.mjs";
import { govukCurrentAlerts, govukCacheValidity } from "./govuk-alerts.mjs";
import { publisherPage } from "./publisher-pages.mjs";
import { ofgemPortalNotice } from "./ofgem-portal-notices.mjs";
const publisherPages = new Set([
  "ausgrid-news",
  "nie-news",
  "endeavour-news",
  "vuma-news",
  "adobe-bulletin-index",
]);
export const historicalFormats = new Set([
  "availability-report",
  "pdf-report",
  "catalogue-report",
]);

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

export class RequestBudgetReached extends Error {}

// Categories are internal to the existing collector diagnostic callback. No raw
// message, response, source identifier, credential or per-user value is emitted.
const failureCategories = new WeakMap();
function failure(error, category) {
  if (error && (typeof error === "object" || typeof error === "function"))
    failureCategories.set(error, category);
  return error;
}
export function feedFailureCategory(error) {
  if (error && (typeof error === "object" || typeof error === "function"))
    return failureCategories.get(error) || "other";
  return "other";
}
function transportFailure(error) {
  if (error instanceof RequestBudgetReached) return error;
  return failure(error, ["TimeoutError","AbortError"].includes(error?.name) ? "timeout" : "network");
}
function httpFailure(status) {
  if (status === 429) return "rateLimited";
  if (status === 401 || status === 403) return "accessDenied";
  if (status === 404 || status === 410) return "notFound";
  if (status >= 500) return "upstream";
  return "otherHttp";
}


// Workers count each redirect as another outbound request. All four pollers
// share this counter so concurrent requests cannot spend the same last slot.
export function budgetedFeedFetch(maxRequests, fetcher = fetch) {
  let remaining = maxRequests;
  return async (url, options) => {
    for (let redirects = 0; ; redirects++) {
      if (remaining === 0) throw new RequestBudgetReached();
      remaining--;
      const response = await fetcher(url, { ...options, redirect: "manual" });
      const location = response.headers.get("Location");
      if (!location || ![301, 302, 303, 307, 308].includes(response.status))
        return response;
      await response.body?.cancel();
      if (redirects >= 20) throw failure(Error("Too many feed redirects"), "redirectLimit");
      const next = new URL(location, url);
      // A publisher API key must never follow a redirect to another host.
      if (options?.headers?.app_key && next.host !== new URL(url).host) {
        const { app_key, ...headers } = options.headers;
        options = { ...options, headers };
      }
      url = next.href;
    }
  };
}

export async function boundedText(r, limit = 2_000_000) {
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let size = 0,
    body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw failure(Error("Feed too large"), "bodyLimit");
    }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  return body;
}

// TfL limits requests that carry no key. Send the operator's registered
// key, when one is configured, only to the registered TfL endpoint.
const tflKey = /^[A-Za-z0-9]{16,64}$/;
export function publisherKeyHeaders(source, keys = {}) {
  return source.id === "tfl-service" && new URL(source.url).host === "api.tfl.gov.uk" &&
    typeof keys.tflAppKey === "string" && tflKey.test(keys.tflAppKey)
    ? { app_key: keys.tflAppKey } : {};
}

export async function readFeed(source, fetcher = fetch, keys = {}) {
  let r;
  try { r = await fetcher(source.url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      ...publisherKeyHeaders(source, keys),
      "User-Agent":
        "ClearSkiesPrototype/0.3 (+https://github.com/BlueAuraDev/Clear-Skies)",
      Accept:
        source.format === "pdf-report"
          ? "application/pdf"
          : publisherPages.has(source.format) ||
              ["status-html", "availability-report", "uber-newsroom", "ofgem-portal-notice", "govuk-current-alerts"].includes(
                source.format,
              )
            ? "text/html"
            : source.kind === "status" ||
                [
                  "json-api",
                  "adyen-incidents",
                  "asx-notices",
                  "catalogue-report",
                  "scoped-statuspage",
                ].includes(source.format)
              ? "application/json"
              : "application/rss+xml, application/atom+xml, application/xml, text/xml",
    },
  }); } catch (error) { throw failureCategories.has(error) ? error : transportFailure(error); }
  if (!r.ok) {
    const error = Error("Source returned " + r.status);
    if (r.status === 429 || r.status === 503) {
      const retry = r.headers.get("Retry-After");
      const retryAt =
        retry && /^\d+$/.test(retry)
          ? Date.now() + Number(retry) * 1000
          : Date.parse(retry);
      // Preserve an explicit publisher deadline separately from our local
      // minimum retry delay, including for direct service feeds.
      if (Number.isSafeInteger(retryAt) && retryAt > Date.now())
        error.publisherUntil = retryAt;
      error.retryAt = Math.max(
        Date.now() + 600000,
        error.publisherUntil || 0,
      );
    }
    throw failure(error, httpFailure(r.status));
  }
  let body;
  try { body = await boundedText(
    r,
    source.owners?.includes("GB:northern") ? 6_000_000 : 2_000_000,
  ); } catch (error) { throw failureCategories.has(error) ? error : transportFailure(error); }
  try {
  if (source.format === "pdf-report") {
    const modified = Date.parse(r.headers.get("last-modified"));
    if (
      r.headers.get("content-type")?.split(";")[0] !== "application/pdf" ||
      !body.startsWith("%PDF-") ||
      !body.trimEnd().endsWith("%%EOF") ||
      !Number.isFinite(modified)
    )
      throw Error("Report document unavailable");
    return {
      items: [],
      bulletins: [
        {
          label: "Open Banking performance report",
          detail:
            "Document last modified " +
            new Date(modified).toISOString().slice(0, 10) +
            ". Open the PDF for its reporting period and figures.",
        },
      ],
    };
  }
  if (source.format === "govuk-current-alerts") {
    const now = Date.now();
    const parsed = parseFeed(source, body, now);
    parsed.validUntil = govukCacheValidity(r.headers, now);
    return parsed;
  }
  return parseFeed(source, body);
  } catch (error) { throw failure(error, "parseOrShape"); }
}
export function parseFeed(s, body, now = Date.now()) {
  if (s.format === "govuk-current-alerts") return govukCurrentAlerts(body, now);
  if (s.format === "cfs-fire-ban") return cfsCurrentBanSchedule(body, now);
  if (s.format === "act-response-rss") return actIncidents(body, now);
  if (s.format === "ofgem-portal-notice") return ofgemPortalNotice(s,body,now);
  if (publisherPages.has(s.format)) return publisherPage(s, body);
  if (s.format === "catalogue-report") {
    const {
      metas: { default: meta },
    } = z
      .object({
        dataset_id: z.literal("all-lv-faults-spd-spm"),
        metas: z.object({
          default: z.object({
            records_count: z.number().int().nonnegative(),
            data_processed: z.iso.datetime({ offset: true }),
          }),
        }),
      })
      .parse(JSON.parse(body));
    return {
      items: [],
      bulletins: [
        {
          label: "Historic low-voltage fault register",
          detail:
            meta.records_count.toLocaleString("en-GB") +
            " records in the published catalogue. Data processed " +
            meta.data_processed.slice(0, 10) +
            ".",
        },
      ],
    };
  }
  if (s.format === "scoped-statuspage") {
    const page = z
      .object({
        page: z.object({
          id: z.literal("q3vx3n2yhxf2"),
          url: z.literal("https://status.sms.optus.com.au"),
        }),
        status: z.object({ description: z.string().trim().min(1) }),
      })
      .parse(JSON.parse(body));
    return {
      items: [],
      bulletins: [
        {
          label: "Optus business SMS platform",
          detail: page.status.description,
        },
      ],
    };
  }
  if (s.format === "availability-report") return availabilityReport(s, body);
  if (s.format === "uber-newsroom") return uberNewsroom(s, body);
  if (s.format === "asx-notices") {
    const payload = z
      .object({
        status: z.literal("success"),
        data: z
          .array(
            z.object({
              system: z.string().trim().min(1),
              start: z.string(),
              title: z.string(),
            }),
          )
          .nonempty(),
      })
      .parse(JSON.parse(body));
    const latest = new Map();
    for (const item of payload.data) {
      if (
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(item.start) ||
        !clean(item.title)
      )
        continue;
      if (
        !latest.has(item.system) ||
        latest.get(item.system).start < item.start
      )
        latest.set(item.system, item);
    }
    if (!latest.size) throw Error("ASX notice fields unavailable");
    return {
      items: [],
      bulletins: [...latest.values()]
        .sort((a, b) => b.start.localeCompare(a.start))
        .slice(0, 20)
        .map((i) => ({
          label: i.system,
          detail: i.start.slice(0, 10) + " · " + clean(i.title).slice(0, 180),
        })),
    };
  }
  if (s.format === "adyen-incidents") {
    const { items } = z
      .object({
        items: z.array(
          z.object({
            title: z.string().trim().min(1),
            date: z.iso.datetime({ offset: true }),
            resolved: z.boolean(),
          }),
        ),
      })
      .parse(JSON.parse(body).incidentMessageCollection);
    const active = items.filter((i) => !i.resolved);
    return {
      items: [],
      bulletins: active.length
        ? active.slice(0, 20).map((i) => ({
            label: "Active incident",
            detail: i.date.slice(0, 10) + " · " + i.title.slice(0, 190),
          }))
        : [
            {
              label: "Active incidents",
              detail: "Adyen lists no active incident messages.",
            },
          ],
    };
  }
  if (s.format === "status-html") return publishedPage(s, body, now);
  if (s.format === "json-api") {
    const data = JSON.parse(body);
    if (s.owners.includes("AU:energex")) {
      const page = z
        .object({
          fields: z.array(z.object({ name: z.string() })),
          exceededTransferLimit: z.literal(false).optional(),
          features: z.array(
            z.object({
              attributes: z.object({
                TYPE: z.enum(["PLANNED", "UNPLANNED"]),
                STATUS: z.enum([
                  "Scheduled",
                  "Awaiting",
                  "In Progress",
                  "Completed",
                  "Cancelled",
                ]),
              }),
            }),
          ),
        })
        .parse(data);
      if (
        !["TYPE", "STATUS"].every((name) =>
          page.fields.some((f) => f.name === name),
        )
      )
        throw Error("Missing Energex outage fields");
      const active = new Set(
        page.features
          .filter((f) => f.attributes.STATUS === "In Progress")
          .map((f) => f.attributes.TYPE),
      );
      const types = ["UNPLANNED", "PLANNED"]
        .filter((t) => active.has(t))
        .map((t) => t.toLowerCase())
        .join(" and ");
      const awaiting = page.features.some(
        (f) => f.attributes.STATUS === "Awaiting",
      );
      const summary = types
        ? "Energex lists " +
          types +
          " outages in progress in South East Queensland."
        : "Energex lists no outage areas marked in progress.";
      return {
        indicator: "advisory",
        advisory:
          summary +
          (awaiting ? " Some entries are marked “Awaiting”." : "") +
          " Check Outage Finder for your address.",
        items: [],
      };
    }
    if (s.owners.includes("WW:meta-platforms-inc")) {
      const api = z
        .object({
          is_alive: z.boolean(),
          service_status: z.enum([
            "operational",
            "degraded",
            "outage",
            "maintenance",
          ]),
          model_statuses: z.array(z.unknown()),
        })
        .parse(data);
      if (!api.is_alive && api.service_status === "operational")
        throw Error("Inconsistent Model API status");
      return {
        items: [],
        indicator: {
          operational: "none",
          degraded: "minor",
          outage: "major",
          maintenance: "maintenance",
        }[api.service_status],
      };
    }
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
    if (s.id === "tfl-service") return tflLines(data, now);
    if (!Array.isArray(data.items)) throw Error("Invalid advisory feed");
    if (s.owners.includes("GB:fsa")) {
      // Use precisely the same validated, deduplicated official alert facts
      // as Useful today. Neither surface treats a recall as provider health.
      const alerts = parseFsa(data, now);
      return {
        indicator: "advisory",
        advisory: "The Food Standards Agency publishes dated allergy and recall notices. Check the exact product, area and official advice; these notices are not a retailer availability check.",
        items: alerts.map(a => ({
          title: a.title,
          date: a.updated,
          url: a.url,
          excerpt: "",
          foodAlert: {
            scope: a.scope, published: a.published, updated: a.updated,
            kind: a.kind, action: a.action,
          },
        })),
      };
    }
    if (data.items.some((i) => typeof i.severityLevel !== "number"))
      throw Error("Invalid flood update");
    return {
      indicator: "advisory",
      ...(s.id==="environment-agency-service" ? {floodAreas:floodAreas(data.items)} : {}),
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
  if (
    s.format === "alibaba-ai-rss" &&
    (doc.rss?.channel?.title !==
      "Aliyun Platform for AI (cn-shanghai) Service Status" ||
      doc.rss.channel.link !== "https://status.alibabacloud.com")
  )
    throw Error("Unexpected Alibaba Cloud product or region");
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
