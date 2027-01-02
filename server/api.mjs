import { adminSources } from "./source-checks.mjs";
import { usefulToday } from "./useful-today.mjs";
import { suggestSource, reviewSources } from "./source-suggestions.mjs";
import { localNotices } from "./local-notices.mjs";
import { support } from "./support.mjs";
import { operations } from "./operations.mjs";
import { feedbackStatus, submitFeedback, reviewFeedback } from "./feedback.mjs";
import {
  providerReviews,
  additions,
  isPublished,
} from "./provider-reviews.mjs";
import { providerRequest } from "./provider-requests.mjs";
import { communityReports } from "./community-reports.mjs";
import places from "../shared/places.json" with { type: "json" };
import { readSnapshot } from "./collect.mjs";
export async function api(req, db, env = {}) {
  const path = new URL(req.url).pathname;
  const reply = (body, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (path === "/api/useful-today" && req.method === "GET") {
    const country = new URL(req.url).searchParams.get("country");
    return ["GB", "ZA", "AU"].includes(country) ? reply(await usefulToday(country)) : reply({}, 400);
  }
  if (path.startsWith("/api/local/") && req.method === "GET") {
    const data = await localNotices(path.slice("/api/local/".length), db);
    return data ? reply(data) : reply({}, 404);
  }
  if (path === "/api/source-suggestions") return suggestSource(req, db);
  if (path === "/api/admin/source-suggestions")
    return reviewSources(req, db, env.CLEAR_SKIES_ADMIN_TOKEN);
  if (path === "/api/support" || path === "/api/admin/support")
    return support(
      req,
      db,
      env.CLEAR_SKIES_ADMIN_TOKEN,
      path === "/api/admin/support",
    );
  if (path === "/api/admin/sources/check" || path === "/api/admin/sources")
    return adminSources(req, db, env);
  if (path === "/api/admin/operations")
    return operations(req, db, env.CLEAR_SKIES_ADMIN_TOKEN);
  if (path === "/api/feedback/status") return feedbackStatus(req, db);
  if (path === "/api/feedback") return submitFeedback(req, db);
  if (path === "/api/admin/feedback")
    return reviewFeedback(req, db, env.CLEAR_SKIES_ADMIN_TOKEN);
  if (path === "/api/admin/provider-requests")
    return providerReviews(req, db, env.CLEAR_SKIES_ADMIN_TOKEN);
  if (path === "/api/provider-requests") return providerRequest(req, db);
  if (path.startsWith("/api/community-reports/"))
    return communityReports(req, db);
  if (path === "/api/forecast" && req.method === "GET") {
    const [stored, approved] = await Promise.all([
      readSnapshot(db),
      additions(db),
    ]);
    // Until the first complete collection, keep the existing no-forecast
    // response. Older clients append its approved rows to their offline copy.
    const snapshot = stored?.at ? stored : null;
    return reply({
      ...snapshot,
      at: snapshot?.at ?? null,
      approvedPlaces: approved.approvedPlaces,
      rows: [...(snapshot?.rows || []), ...approved.rows],
    });
  }
  if (path.startsWith("/api/history/") && req.method === "GET") {
    const raw = decodeURIComponent(path.slice("/api/history/".length));
    const id =
      places.find(
        (p) =>
          p.id === raw ||
          p.uid === raw ||
          (p.country === "GB" && p.oldId === raw),
      )?.id ?? raw;
    if (!(await isPublished(db, id))) return reply({}, 404);
    return reply(
      (
        await db.all(
          "SELECT data FROM events WHERE organisation=? ORDER BY observed DESC LIMIT 12",
          id,
        )
      ).map((r) => JSON.parse(r.data)),
    );
  }
  if (path === "/api/corrections" && req.method === "POST") {
    if (new URL(req.url).origin !== req.headers.get("origin"))
      return reply({}, 403);
    if (req.headers.get("content-type") !== "application/json")
      return reply({}, 415);
    const body = await req.text();
    if (body.length > 1800) return reply({}, 413);
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return reply({}, 400);
    }
    if (
      (!places.some((p) => p.id === data?.id) &&
        !(await isPublished(db, data?.id))) ||
      typeof data.message !== "string" ||
      !data.message.trim() ||
      data.message.length > 500
    )
      return reply({}, 400);
    const now = Date.now();
    const saved = await db.run(
      "INSERT INTO corrections SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM corrections WHERE created>?) < 10",
      crypto.randomUUID(),
      data.id,
      data.message.trim(),
      now,
      now - 60000,
    );
    if (!saved.changes)
      return Response.json(
        { saved: false },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    return reply({ saved: true }, 201);
  }
  return reply({}, 404);
}
