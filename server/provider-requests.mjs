import { saveSuggestion } from "./source-suggestions.mjs";
import { readSubmission, reply, validWebsite } from "./submissions.mjs";

export async function providerRequest(req, db) {
  if (req.method !== "POST") return reply({}, 405, { Allow: "POST" });
  const input = await readSubmission(req, 3600);
  if (input instanceof Response) return input;
  const { body } = input;
  if (
    typeof body?.name !== "string" ||
    !["GB", "ZA", "AU", "WW"].includes(body.country) ||
    typeof body.website !== "string"
  )
    return reply({}, 400);
  const name = body.name.trim().replace(/\s+/g, " "),
    website = body.website.trim();
  if (!name || name.length > 120 || website.length > 500) return reply({}, 400);
  if (website && !validWebsite(website)) return reply({}, 400);
  if (body.updateUrl !== undefined && body.updateUrl !== "")
    return saveSuggestion(db, {
      target: "new:" + body.country + ":" + name.toLowerCase(),
      name,
      country: body.country,
      website,
      kind: "new",
      proposed: body.updateUrl,
      reason: "",
    });
  const now = Date.now();
  const result = await db.run(
    "INSERT INTO provider_requests(name,country,website,created) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM provider_requests WHERE created>?) < 10 ON CONFLICT(name,country) DO NOTHING",
    name,
    body.country,
    website,
    now,
    now - 60000,
  );
  if (result.changes) return reply({ received: true }, 201);
  if (
    await db.get(
      "SELECT 1 FROM provider_requests WHERE name=? AND country=?",
      name,
      body.country,
    )
  )
    return reply({ received: true });
  return reply({}, 429, { "Retry-After": "60" });
}
