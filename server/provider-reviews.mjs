import places from "../shared/places.json" with { type: "json" };
import sectors from "../shared/sectors.json" with { type: "json" };
import countries from "../shared/countries.json" with { type: "json" };
import { blank } from "./public-copy.mjs";
import { readSubmission, reply, validWebsite } from "./submissions.mjs";

const listed = places.filter((p) => !p.local);
const registered = new Set(listed.map((p) => p.id));
export async function isPublished(db, id) {
  if (typeof id !== "string") return false;
  if (registered.has(id)) return true;
  return (
    /^(GB|AU|ZA|WW):submitted-[0-9a-f-]{36}$/.test(id) &&
    !!(await db.get(
      "SELECT 1 FROM provider_reviews WHERE provider_id=? AND decision='approved'",
      id,
    ))
  );
}
export async function additions(db) {
  const reviews = await db.all(
    "SELECT name,country,provider_id,sector,website FROM provider_reviews WHERE decision='approved' ORDER BY name,country",
  );
  const approvedPlaces = reviews
    .filter((r) => !registered.has(r.provider_id))
    .map((r) => ({
      id: r.provider_id,
      name: r.name,
      country: r.country,
      sector: r.sector,
      category:
        sectors.find((s) => s.id === r.sector)?.name || "Worldwide provider",
      timezone: countries.find((c) => c.code === r.country)?.timezone || "UTC",
      website: r.website,
      coverage: "Community reports",
      info: false,
      local: false,
      watch: false,
      groups: [],
      news_aliases: [],
      status: "",
      newsroom: "",
    }));
  return {
    approvedPlaces,
    rows: approvedPlaces.map((p) => ({
      ...blank(p),
      partial: false,
      summary:
        "Community reports are open. An official update source has yet to be connected.",
      action: p.website
        ? "Visit the provider’s website for service updates."
        : "Check recent community reports for this provider.",
    })),
  };
}
export async function authorised(req, token) {
  if (!token) return false;
  const value = req.headers.get("Authorization");
  if (!value?.startsWith("Bearer ")) return false;
  const hash = async (s) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    );
  const [a, b] = await Promise.all([hash(token), hash(value.slice(7))]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}
export async function providerReviews(req, db, token) {
  if (!token)
    return reply(
      { error: "Admin access has not been configured on this server." },
      503,
    );
  if (!(await authorised(req, token)))
    return reply({ error: "Enter a valid admin key." }, 401);
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams;
    const status = params.get("status") || "pending";
    const page = Number(params.get("page") || 0);
    if (
      !["pending", "approved", "declined"].includes(status) ||
      !Number.isSafeInteger(page) ||
      page < 0 ||
      page > 1000000
    )
      return reply({}, 400);
    const records = await db.all(
      `SELECT r.name,r.country,r.website,r.created,v.reviewed,v.sector,v.website AS publishedWebsite,v.provider_id,
      (SELECT json_group_array(DISTINCT s.proposed_url) FROM source_suggestions s WHERE s.kind='new' AND s.name=r.name COLLATE NOCASE AND s.country=r.country) AS suggestedLinks
      FROM provider_requests r LEFT JOIN provider_reviews v USING(name,country)
      WHERE coalesce(v.decision,'pending')=? ORDER BY coalesce(v.reviewed,r.created) DESC,r.name,r.country LIMIT 26 OFFSET ?`,
      status,
      page * 25,
    );
    return reply({
      requests: records
        .slice(0, 25)
        .map((r) => ({ ...r, suggestedLinks: JSON.parse(r.suggestedLinks) })),
      more: records.length > 25,
    });
  }
  if (req.method !== "POST") return reply({}, 405, { Allow: "GET, POST" });
  const input = await readSubmission(req, 2200);
  if (input instanceof Response) return input;
  const { name, country, decision, sector, website } = input.body || {};
  if (
    typeof name !== "string" ||
    typeof country !== "string" ||
    !["approved", "declined"].includes(decision)
  )
    return reply({}, 400);
  const request = await db.get(
    "SELECT name FROM provider_requests WHERE name=? AND country=?",
    name,
    country,
  );
  if (!request) return reply({}, 404);
  const approved = decision === "approved";
  if (
    approved &&
    (!sectors.some((s) => s.id === sector) ||
      typeof website !== "string" ||
      website.length > 500 ||
      (website && !validWebsite(website)))
  )
    return reply(
      { error: "Choose a sector and enter a valid website or leave it blank." },
      400,
    );
  const existing = listed.find(
    (p) =>
      p.country === country &&
      p.name.toLowerCase() === request.name.toLowerCase(),
  );
  const id = approved
    ? existing?.id || country + ":submitted-" + crypto.randomUUID()
    : null;
  await db.run(
    "INSERT INTO provider_reviews(name,country,decision,reviewed,provider_id,sector,website) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name,country) DO NOTHING",
    request.name,
    country,
    decision,
    Date.now(),
    id,
    approved ? sector : null,
    approved ? website : null,
  );
  const saved = await db.get(
    "SELECT decision,provider_id FROM provider_reviews WHERE name=? AND country=?",
    name,
    country,
  );
  if (saved.decision !== decision)
    return reply(
      { error: "Another reviewer already decided this request." },
      409,
    );
  return reply(saved);
}
