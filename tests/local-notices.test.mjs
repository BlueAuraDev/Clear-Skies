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

const brisbane = areas.find((a) => a.id === "brisbane");
const melbourne = areas.find((a) => a.id === "melbourne");
test("both Australian cities have distinct local coverage and public source pages", () => {
  assert.deepEqual(
    areas.filter((a) => a.country === "AU").map((a) => a.name),
    ["Brisbane", "Melbourne"],
  );
  assert.equal(
    new Set([...brisbane.sources, ...melbourne.sources].map((s) => s.id)).size,
    6,
  );
});
test("Brisbane keeps local police releases and excludes statewide or unrelated headlines", () => {
  const stories = [
    "Traffic update, Wavell Heights",
    "Brisbane road closure, Cairns",
    "Traffic change, Townsville",
    "Queensland safety campaign",
  ];
  const rss =
    '<rss version="2.0"><channel><title>News</title>' +
    stories
      .map(
        (title, i) =>
          "<item><title>" +
          title +
          "</title><link>https://mypolice.qld.gov.au/story-" +
          i +
          "</link><pubDate>Sun, 13 Dec 2026 20:00:00 GMT</pubDate></item>",
      )
      .join("") +
    "</channel></rss>";
  const items = localItems("brisbane", brisbane.sources[0], rss, now);
  assert.equal(items.length, 1);
  assert.equal(items[0].date, "2026-12-14");
});
test("Queensland fire warnings use the city's name and a dated public warning", () => {
  const warn = (name) =>
    "<entry><id>" +
    name +
    "</id><title>Smoke advisory - " +
    name +
    "</title><updated>2026-12-13T15:00:00Z</updated></entry>";
  const feed =
    '<feed xmlns="http://www.w3.org/2005/Atom"><title>Warnings</title><updated>2026-12-14</updated>' +
    warn("Brisbane") +
    warn("Cairns") +
    warn("Brisbane Valley") +
    "</feed>";
  assert.equal(
    localItems("brisbane", brisbane.sources[1], feed, now).length,
    1,
  );
});
test("Brisbane outages use only the affected local suburbs", () => {
  const b = JSON.stringify({
    features: [
      { attributes: { SUBURBS: "TOOWONG, CAIRNS", START: now - 900000 } },
      { attributes: { SUBURBS: "TOOWONG", START: now - 600000 } },
    ],
  });
  const items = localItems("brisbane", brisbane.sources[2], b, now);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Unplanned power outage · Toowong");
});
test("Melbourne police and fire exclude unrelated Victorian towns and road names", () => {
  const titles = [
    "Update from Docklands",
    "New notice for Geelong",
    "Closure on Melbourne Road in Geelong",
  ];
  const hits = titles.map((title, i) => ({
    _source: {
      title: [title],
      url: ["/site-4/news-" + i],
      field_news_date: ["2026-12-12T09:00:00+11:00"],
    },
  }));
  const news = localItems(
    "melbourne",
    melbourne.sources[0],
    JSON.stringify({ hits: { hits } }),
    now,
  );
  assert.deepEqual(
    news.map((n) => n.url),
    ["https://www.police.vic.gov.au/news-0"],
  );
  assert.equal(news[0].date, "2026-12-12");
  const html = titles
    .map(
      (title, i) =>
        '<div class="rpl-card"><span data-cy="date">12 Dec 2026</span><h3 data-cy="title"><a href="/info-' +
        i +
        '">' +
        title +
        "</a></h3></div>",
    )
    .join("");
  assert.equal(
    localItems("melbourne", melbourne.sources[1], html, now).length,
    1,
  );
});
test("Metro works retain the published schedule, using Melbourne dates and exclusive end dates", () => {
  const work = (start, end) => ({
    start,
    end,
    titleHTML: "<strong>Line</strong> Works",
    dateTimeText: "Monday night",
    extendedProps: { link: "/planned-works/" + start },
  });
  const result = localItems(
    "melbourne",
    melbourne.sources[2],
    JSON.stringify([
      work("2026-12-14", "2026-12-16"),
      work("2026-12-09", "2026-12-14"),
      work("2026-12-28", "2026-12-30"),
    ]),
    Date.parse("2026-12-13T15:00:00Z"),
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].date, "2026-12-14");
  assert.equal(result[0].schedule, "Monday night");
});
