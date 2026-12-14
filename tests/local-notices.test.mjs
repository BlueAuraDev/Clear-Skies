import test from "node:test";
import assert from "node:assert/strict";
import { localDB } from "../server/local-db.mjs";
import { localItems, localNotices } from "../server/local-notices.mjs";
import areas from "../shared/local-areas.json" with { type: "json" };
const now = Date.parse("2026-12-14T08:00:00Z");
const [uk, za] = areas;
const [met, fire, roads] = uk.sources;
const [police, municipality, district] = za.sources;
const card = (
  headline,
  url = "/news-and-events/check",
  date = "8 December 2026",
) =>
  `<div><p>${date} • News</p><h3>Water supply update</h3><p>${headline}</p><a href="${url}">View</a></div>`;
test("Darling utility notices require a town match on the card and a recent official link", () => {
  const good = card("Malmesbury, Darling, Riebeek Valley");
  const bad = [
    card("Darling Street in Cape Town"),
    card("Spokesperson Chris Darling confirmed repairs"),
    card("In Darling", "https://other.test/news-and-events/check"),
    card("In Darling", "/news-and-events/old", "1 January 2026"),
  ].join("");
  assert.equal(
    localItems(
      za.id,
      municipality,
      "<nav>Darling</nav>" + good + good + bad,
      now,
    ).length,
    1,
  );
});
test("Darling police and district emergency notices use dated public statements", () => {
  const row = (title, date) =>
    `<tr><td><a href="/newsroom/msspeechdetail.php?nid=1">${title}</a></td><td>${date}</td></tr>`;
  assert.equal(
    localItems(
      za.id,
      police,
      "<table>" +
        row("Darling police statement", "2026/12/10") +
        row("In Darling Street", "2026/12/11") +
        row("In Darling", "2026/01/01") +
        "</table>",
      now,
    )[0].date,
    "2026-12-10",
  );
  const feed =
    '<rss version="2.0"><channel><title>West Coast</title><item><title>Flood warning in Darling</title><link>https://westcoastdm.co.za/notice</link><pubDate>Fri, 11 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>';
  assert.equal(localItems(za.id, district, feed, now).length, 1);
});
test("Streatham Hill police and fire reports exclude wider borough stories", () => {
  const news = (area) =>
    `<div class="panel__body"><h2><a href="/story">Public appeal</a></h2><time datetime="2026-12-10 12:00:00"></time><p>In ${area}</p></div>`;
  assert.equal(localItems(uk.id, met, news("Streatham Hill"), now).length, 1);
  assert.equal(
    localItems(uk.id, met, news("Streatham, Lambeth SW2"), now).length,
    0,
  );
  const incident =
    '<div class="article-card"><h2 class="article-card__title"><a href="/incidents/2026/report">Streatham Hill fire</a></h2><span class="article-card__date">11/12/2026</span></div>';
  assert.equal(localItems(uk.id, fire, incident, now)[0].date, "2026-12-11");
});
test("Road services require an active disruption at the named location", () => {
  const road = {
    status: "Active Long Term",
    location: "[A23] STREATHAM HILL",
    category: "Works",
    startDateTime: "2026-10-01",
    endDateTime: "2026-12-18",
    id: "a",
  };
  const rows = [
    road,
    {
      ...road,
      id: "b",
      location: "Brixton Hill (SW2)",
      comments: "Streatham Hill",
    },
    { ...road, id: "c", endDateTime: "2026-12-01" },
  ];
  assert.equal(localItems(uk.id, roads, JSON.stringify(rows), now).length, 1);
});
test("Area caching retains dated results when a source fails and expires old notices", async () => {
  const db = localDB(":memory:");
  try {
    let calls = 0;
    const read = (url) => {
      calls++;
      return new Response(
        url === municipality.url ? card("In Darling") : "unavailable",
      );
    };
    assert.equal(await localNotices("cape-town", db, read, now), null);
    const first = await localNotices(za.id, db, read, now);
    assert.deepEqual(
      first.sources.map((s) => s.ok),
      [false, true, false],
    );
    assert.equal(first.sources[1].items.length, 1);
    await localNotices(za.id, db, read, now + 599999);
    assert.equal(calls, 3);
    const down = () => new Response("", { status: 503 });
    const stale = await localNotices(za.id, db, down, now + 600001);
    assert.equal(stale.sources[1].ok, false);
    assert.equal(stale.sources[1].checkedAt, now);
    assert.equal(stale.sources[1].items.length, 1);
    assert.equal(
      (await localNotices(za.id, db, down, now + 31 * 86400000)).sources[1]
        .items.length,
      0,
    );
  } finally {
    db.close();
  }
});
