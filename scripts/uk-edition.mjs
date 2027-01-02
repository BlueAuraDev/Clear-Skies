// Offline only. Never fetch a publisher or submit a release.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { isBriefingFiller } from "../shared/briefing-copy.mjs";
import { regions } from "../shared/onboarding.mjs";
import publishers from "../shared/uk-publishers.json" with { type: "json" };

const file = "shared/uk-edition.json";
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const day = (t) => calendar.format(t);
const stamp = z.iso.datetime({ precision: 0 });
const copy = (max) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine(
      (t) => t === t.trim() && !/[<>\p{Cc}\p{Cf}]|https?:|www\./iu.test(t),
      "Use plain text",
    );
const story = z.strictObject({
  topic: z.enum([
    "money",
    "weather",
    "government",
    "world",
    "transport",
    "scams",
    "positive",
    "food",
  ]),
  publisher: z.enum(Object.keys(publishers)),
  scope: copy(155),
  headline: copy(95),
  fact: copy(225),
  action: z.union([copy(145), z.literal("")]).optional(),
  actionSource: z
    .strictObject({
      publisher: z.literal("TfL"),
      url: z.url().max(400),
      date: copy(75),
    })
    .optional(),
  url: z.url().max(400),
  date: copy(75),
  expiresAt: stamp,
  regions: z
    .array(z.enum(Object.keys(regions.GB)))
    .min(1)
    .optional(),
  pair: z.literal("energy").optional(),
  context: z.boolean().optional(),
});
const fingerprints = z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(9);
const schema = z.strictObject({
  comparison: z.strictObject({
    forDay: z.iso.date(),
    headlines: fingerprints,
    facts: fingerprints,
  }),
  day: z.iso.date(),
  checkedAt: stamp,
  stories: z.array(story).min(1).max(9),
});
const key = (title) =>
  title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
function requireCheck(ok, message) {
  if (!ok) throw new Error(message);
}

// Keep comparison data in the draft so the existing shallow CI checkout
// can also reject recycled text. These are content fingerprints, not proof
// of editorial approval. Local verification checks against the real base.
const fingerprint = (text) =>
  createHash("sha256").update(key(text)).digest("hex");
function comparison(forDay, previous) {
  if (previous?.day === forDay && previous.comparison)
    return previous.comparison;
  const stories = previous && previous.day !== forDay ? previous.stories : [];
  return {
    forDay,
    headlines: stories.map((s) => fingerprint(s.headline)),
    facts: stories.map((s) => fingerprint(s.fact)),
  };
}

export function prepare(now = Date.now(), previous) {
  return {
    day: day(now),
    comparison: comparison(day(now), previous),
    checkedAt: "",
    stories: [
      {
        topic: "",
        publisher: "",
        scope: "",
        headline: "",
        fact: "",
        url: "",
        date: "",
        expiresAt: "",
      },
    ],
  };
}

// Validate the file even after expiry. Freshness against the wall clock is
// mandatory when preparing a change, never a reason to block unrelated fixes.
export function validateEdition(
  input,
  { now = Date.now(), previous, renew = false } = {},
) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new Error(
      "Check edition fields: " +
        result.error.issues
          .map((i) => i.path.join(".") + " (" + i.code + ")")
          .join(", "),
    );
  const e = result.data,
    checked = Date.parse(e.checkedAt);
  requireCheck(
    day(checked) === e.day && checked <= now,
    "Review must be on the stated UK day and cannot be in the future",
  );
  if (renew) {
    requireCheck(e.day === day(now), "Prepare today's UK edition");
    if (previous)
      requireCheck(
        checked > Date.parse(previous.checkedAt),
        "Recheck all sources and record the new review time",
      );
  }
  const baseline = e.comparison;
  requireCheck(
    baseline.forDay === e.day &&
      baseline.headlines.length === baseline.facts.length,
    "Prepare a new comparison for the UK day",
  );
  if (previous)
    requireCheck(
      JSON.stringify(baseline) === JSON.stringify(comparison(e.day, previous)),
      "Draft does not match the previous edition. Prepare again from latest main.",
    );
  const titles = new Set(baseline.headlines),
    urls = new Set(),
    pairs = new Set();
  let main = 0;
  for (const [index, s] of e.stories.entries()) {
    const check = (ok, message) =>
      requireCheck(ok, "Story " + (index + 1) + " — " + message);
    const expiry = Date.parse(s.expiresAt);
    check(
      expiry > checked && day(expiry - 1) === e.day && (!renew || expiry > now),
      "Expiry must be after review and no later than UK midnight. Remove expired items before renewal.",
    );
    const title = fingerprint(s.headline);
    check(
      key(s.headline) && !titles.has(title),
      "Duplicate or previous-day headline",
    );
    check(
      !baseline.facts.includes(fingerprint(s.fact)),
      "Recheck the story and write a current summary",
    );
    titles.add(title);
    check(
      ![s.headline, s.fact, s.action].some(isBriefingFiller),
      "Give the specific finding instead of a generic instruction",
    );
    if (s.action)
      check(
        ![s.headline, s.fact].some(
          (t) => fingerprint(t) === fingerprint(s.action),
        ),
        "Omit advice that repeats the finding",
      );
    check(
      !s.context || ["positive", "scams"].includes(s.topic),
      "Keep actionable stories in the main briefing",
    );
    check(
      !s.regions || new Set(s.regions).size === s.regions.length,
      "Duplicate region",
    );
    check(
      !["weather", "transport"].includes(s.topic) ||
        s.regions ||
        s.scope === "United Kingdom",
      "Supply affected regions or verified UK-wide scope",
    );
    check(
      s.publisher !== "Bassetlaw District Council" ||
        (s.context && s.regions?.length === 1 && s.regions[0] === "EM"),
      "Keep council evidence local",
    );
    if (s.actionSource)
      check(
        s.action &&
          s.topic === "transport" &&
          s.publisher === "National Rail" &&
          s.regions?.length === 1 &&
          s.regions[0] === "LON",
        "The extra TfL source requires a specific London rail alternative",
      );
    for (const ref of s.actionSource ? [s, s.actionSource] : [s]) {
      const url = new URL(ref.url);
      const permittedQuery =
        !url.search ||
        ref.url ===
          "https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings?areaName=uk";
      check(
        url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          url.host === publishers[ref.publisher].host &&
          url.pathname !== "/" &&
          !url.hash &&
          permittedQuery,
        "Use the publisher’s direct HTTPS link without credentials or tracking",
      );
      check(!urls.has(url.origin + url.pathname), "Duplicate source link");
      urls.add(url.origin + url.pathname);
      const when = ref.date.match(/\b(\d{1,2}) ([A-Z][a-z]{2}) (20\d{2})\b/);
      check(when, "Include the original date, e.g. 2 Jan 2027");
      const month =
        "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"
          .split(" ")
          .indexOf(when[2]) + 1;
      const original =
        when[3] +
        "-" +
        String(month).padStart(2, "0") +
        "-" +
        when[1].padStart(2, "0");
      check(
        z.iso.date().safeParse(original).success && original <= e.day,
        "Check the original date",
      );
    }
    if (s.pair) {
      check(
        (s.topic === "money" && s.publisher === "Ofgem") ||
          (s.topic === "government" && s.publisher === "GOV.UK"),
        "Unexpected household source",
      );
      check(!pairs.has(s.topic), "Duplicate household source");
      pairs.add(s.topic);
    }
    if (!s.context && s.topic !== "positive") main++;
  }
  requireCheck(
    main >= 1 && main - (pairs.size === 2 ? 1 : 0) <= 5,
    "Include one to five main cards. Never pad a quiet edition.",
  );
  return e;
}

function run() {
  const [command, draft] = process.argv.slice(2);
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  if (command === "prepare") {
    console.log(JSON.stringify(prepare(Date.now(), read(file)), null, 2));
    return;
  }
  if (command !== "verify" || !draft)
    throw Error("Use prepare or verify <draft.json>");
  const previous =
    resolve(draft) === resolve(file)
      ? JSON.parse(
          execFileSync("git", ["show", "HEAD:" + file], { encoding: "utf8" }),
        )
      : read(file);
  const e = validateEdition(read(draft), { previous, renew: true });
  console.log(
    e.day,
    e.stories.length,
    "items. Renewal checks passed. Confirm facts and rights before opening the PR.",
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    run();
  } catch (err) {
    console.error(err instanceof SyntaxError ? "Invalid JSON" : err.message);
    process.exitCode = 1;
  }
}
