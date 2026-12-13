import { parseHTML } from "linkedom/worker";

const text = (node) => node?.textContent.replace(/\s+/g, " ").trim() || "";
function dateOnly(raw) {
  const numeric = /^(\d{2})-(\d{2})-(\d{4})$/.exec(raw);
  if (numeric) raw = numeric[3] + "-" + numeric[2] + "-" + numeric[1];
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const stamp = Date.parse(raw);
    return Number.isFinite(stamp) &&
      new Date(stamp).toISOString().startsWith(raw)
      ? raw
      : "";
  }
  if (!/^(?:\d{1,2} [A-Za-z]+ \d{4}|[A-Za-z]+ \d{1,2}, \d{4})$/.test(raw))
    return "";
  const stamp = Date.parse(raw + " UTC");
  return Number.isFinite(stamp)
    ? new Date(stamp).toISOString().slice(0, 10)
    : "";
}
function ausgridArticles(doc) {
  const state = JSON.parse(
    doc.querySelector("#__NEXT_DATA__")?.textContent || "{}",
  );
  const root = state.props?.pageProps?.page?.layout?.sitecore?.route;
  const articles = [];
  function visit(block) {
    if (block.componentName === "FeaturedNewsPanel")
      for (const article of block.fields?.Articles || []) {
        articles.push([
          article.fields?.Title?.value?.trim(),
          article.url,
          article.fields?.Date?.value?.slice(0, 10),
        ]);
      }
    for (const children of Object.values(block.placeholders || {}))
      children.forEach(visit);
  }
  if (root) visit(root);
  return articles;
}

export function publisherPage(source, html) {
  const doc = parseHTML(html).document;
  let rows;
  let prefix;
  if (source.format === "ausgrid-news") {
    prefix = "/about-us/newsroom/";
    rows = ausgridArticles(doc);
  } else if (source.format === "nie-news") {
    prefix = "/news/article/";
    rows = [...doc.querySelectorAll("a.feature-article[href]")].map((a) => [
      text(a.querySelector(".title")),
      a.getAttribute("href"),
      text(a.querySelector(".date")),
    ]);
  } else if (source.format === "endeavour-news") {
    prefix = "/about-us/newsroom/";
    rows = [...doc.querySelectorAll(".article-card-content")]
      .filter((c) =>
        [...c.querySelectorAll(".article-tag")].some(
          (t) => text(t) === "Major incident updates",
        ),
      )
      .map((c) => [
        text(c.querySelector(".ee-typography--h4")),
        c.querySelector("a[href]")?.getAttribute("href"),
        /^Published (\d{1,2} \w+ \d{4}),/.exec(
          text(c.querySelector(".article-date")),
        )?.[1],
      ]);
  } else if (source.format === "vuma-news") {
    prefix = "/news/";
    rows = [...doc.querySelectorAll('[class*="styles_newsCard__"]')].map(
      (card) => {
        const day = card.querySelector('[class*="styles_date__"]');
        return [
          text(day?.nextElementSibling),
          card.querySelector("a[href]")?.getAttribute("href"),
          text(day),
        ];
      },
    );
  } else if (source.format === "adobe-bulletin-index") {
    if (
      text(doc.querySelector("main h1")) !==
      "Adobe Security Bulletins and Advisories"
    )
      throw Error("Unexpected Adobe index");
    prefix = "/trust/security/";
    const heading = [...doc.querySelectorAll("main h2")]
      .map(text)
      .find((s) => s.startsWith("Last Updated: "));
    rows = [
      [
        "Adobe updated its security bulletin index",
        source.url,
        heading?.slice(14),
      ],
    ];
  } else throw Error("Unknown publisher page");
  const items = new Map(),
    origin = new URL(source.url).origin;
  for (const [title, href, day] of rows) {
    const date = dateOnly(day || "");
    if (!title || !href || !date) continue;
    const url = new URL(href, source.url);
    if (url.origin === origin && url.pathname.startsWith(prefix))
      items.set(url.href, {
        title: title.slice(0, 240),
        url: url.href,
        date,
        excerpt: "",
      });
  }
  if (!items.size) throw Error("Dated publisher updates unavailable");
  return {
    items: [...items.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30),
  };
}
