import { CommunityReports } from "./CommunityReports";
import { ListingStatus } from "./ListingStatus";
import { Icon } from "./icons";
import directory from "../shared/company-watchlists.json";
import verified from "../shared/ai-status-feeds.json";
import { clockText } from "./types";
import type { Row } from "./types";

type Market = keyof typeof directory.sources;
const labels = {
  all: "All companies",
  global: "Global top 100",
  GB: "London top 100",
  ZA: "Johannesburg top 100",
  AU: "Australia top 100",
  ai: "AI providers",
  tech: "Big tech",
  pharma: "Big Pharma",
  ...directory.operatorGroups,
};
type Group = keyof typeof labels;
type Membership = { rank: number; ticker: string; source: string };
type Company = {
  id: string;
  name: string;
  memberships: Partial<Record<Market, Membership>>;
  ai?: { provider: string; products: string; home: string; status?: string };
  technology?: string[];
  newsroom?: string;
  sectorWatch?: {
    group: string;
    description: string;
    page: string;
    role: string;
  };
};
const alphabet = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
const companies: Company[] = directory.companies;
const feedInfo: Record<string, { scope: string; page: string }> = verified;
export function findCompanies(query: string) {
  const term = query.trim().toLowerCase();
  return companies.filter((c) =>
    [
      c.name,
      c.sectorWatch?.description,
      c.ai?.provider,
      c.ai?.products,
      ...(c.technology || []),
      ...Object.values(c.memberships).map((m) => m.ticker),
    ].some((s) => s?.toLowerCase().includes(term)),
  );
}
export function CompanyWatchlists({
  hash,
  onSearch,
  rows,
  pins,
  hidden,
  togglePin,
}: {
  hash: string;
  onSearch: (hash: string) => void;
  rows: Map<string, Row>;
  pins: string[];
  hidden: string[];
  togglePin: (id: string) => void;
}) {
  const [path, params] = hash.split("?");
  const filters = new URLSearchParams(params);
  const query = filters.get("q") || "";
  const initial = filters.get("letter") || "";
  const letter = alphabet.includes(initial) ? initial : "";
  function companyHash(nextGroup: string, term: string, prefix: string) {
    const next = new URLSearchParams();
    if (term) next.set("q", term);
    if (prefix) next.set("letter", prefix);
    return "#companies/" + nextGroup + (next.size ? "?" + next : "");
  }
  const value = path.split("/")[1] || "all";
  const group: Group = Object.hasOwn(labels, value) ? (value as Group) : "all";
  const inGroup = (c: Company) =>
    group === "all" ||
    (group in directory.operatorGroups
      ? c.sectorWatch?.group === group
      : group === "ai"
        ? !!c.ai
        : group === "tech"
          ? !!c.technology
          : !!c.memberships[group as Market]);
  const shown = findCompanies(query).filter(
    (c) =>
      inGroup(c) &&
      c.name.toUpperCase().startsWith(letter) &&
      !hidden.includes("WW:" + c.id),
  );
  const market = group in directory.sources ? (group as Market) : undefined;
  shown.sort((a, b) =>
    market && !letter
      ? a.memberships[market]!.rank - b.memberships[market]!.rank
      : a.name.localeCompare(b.name),
  );
  return (
    <section className="company-watch" aria-labelledby="companies-title">
      <div className="directory-heading">
        <h1 id="companies-title" tabIndex={-1}>
          Companies &amp; AI
        </h1>
        <p>
          Tick any companies you want in My places. Each choice is saved on this
          device.
        </p>
      </div>
      <div className="directory-tools watch-controls">
        <label>
          Watchlist
          <select
            value={group}
            onChange={(e) => {
              location.hash = companyHash(e.target.value, query, letter);
            }}
          >
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Find a company or product
          <input
            type="search"
            value={query}
            onChange={(e) =>
              onSearch(companyHash(group, e.target.value, letter))
            }
            placeholder="Name, product or ticker"
          />
        </label>
        <label>
          Browse A–Z
          <select
            value={letter}
            onChange={(e) =>
              onSearch(companyHash(group, query, e.target.value))
            }
          >
            <option value="">All letters</option>
            {alphabet.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="watch-context">
        {market && (
          <p>
            {group === "pharma"
              ? "30 large listed drugmakers by market value. The list excludes pharmacy retail and contract-only services."
              : "100 distinct listed companies by market value. Each issuer counts once per list. Exchange lists include cross-listings."}{" "}
            Snapshot of {directory.asOf}.{" "}
            <a
              href={directory.sources[market]}
              target="_blank"
              rel="noreferrer"
            >
              Ranking source
            </a>
          </p>
        )}
        {group === "ai" && (
          <p>
            Major public model and API providers. Cloud-wide notices can cover
            products beyond AI.
          </p>
        )}
        {group === "tech" && (
          <p>
            Selected large computing, cloud, semiconductor and consumer
            technology companies.
          </p>
        )}
        {group === "distribution" && (
          <p>
            These distributors publish dated company announcements. For medicine
            availability or an individual delivery, check with your pharmacy or
            supplier.
          </p>
        )}
        {group === "pharma" && (
          <p>
            Check medicine availability and recalls by product and country.{" "}
            <a href="https://www.gov.uk/guidance/medicine-supply-management">
              UK supply guidance
            </a>{" "}
            ·{" "}
            <a href="https://www.sahpra.org.za/product-recalls/">
              South African recalls
            </a>{" "}
            ·{" "}
            <a href="https://www.tga.gov.au/safety/shortages-and-supply-disruptions/medicine-shortages">
              Australian shortages
            </a>
          </p>
        )}
      </div>
      <div className="list-heading">
        <h2>{labels[group]}</h2>
        <p role="status">
          {shown.length} {shown.length === 1 ? "company" : "companies"}
        </p>
      </div>
      {!shown.length && (
        <p className="directory-empty">
          No matching companies. Try another letter, watchlist or search term.
        </p>
      )}
      <div className="company-results">
        {shown.map((c) => {
          const row = rows.get("WW:" + c.id),
            service = row?.sources.find((s) => s.feedUrl),
            news = row?.sources.find((s) => s.kind === "news" && !s.feedUrl),
            press = row?.sources.find(
              (s) => s.kind === "company" && !s.feedUrl,
            );
          const coverage = service
            ? feedInfo[c.id]?.scope === "Cloud platform"
              ? "Cloud status feed"
              : "Official status feed"
            : press
              ? "Company announcements"
              : news
                ? "News search"
                : c.ai?.status
                  ? "Status page link"
                  : "Directory listing";
          const pinned = pins.includes("WW:" + c.id);
          return (
            <div className="company-choice" key={c.id}>
              <label className="company-check">
                <input
                  type="checkbox"
                  checked={pinned}
                  aria-label={"Pin " + c.name + " to My places"}
                  onChange={() => togglePin("WW:" + c.id)}
                />
              </label>
              <details className="company-entry">
                <summary>
                  <div className="issuer-identity">
                    {market && (
                      <span className="market-rank">
                        #{c.memberships[market]!.rank}
                      </span>
                    )}
                    <div>
                      <strong>{c.name}</strong>
                      <span className="watch-coverage">
                        {coverage}
                        {pinned && " · Pinned"}
                      </span>
                    </div>
                  </div>
                  <ListingStatus row={row} />
                  <Icon name="down" size={18} />
                </summary>
                <div className="watch-body">
                  <div className="issuer-actions">
                    <button
                      className="pin"
                      aria-pressed={pinned}
                      onClick={() => togglePin("WW:" + c.id)}
                    >
                      {pinned ? "Remove from My places" : "Pin to My places"}
                    </button>
                    <a className="out" href={"#place/WW:" + c.id}>
                      Provider details and source timeline <Icon name="arrow" />
                    </a>
                  </div>
                  <CommunityReports id={"WW:" + c.id} timezone="UTC" />
                  {c.sectorWatch && (
                    <p>
                      {c.sectorWatch.description}{" "}
                      <a
                        href={c.sectorWatch.page}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {c.sectorWatch.role === "service"
                          ? "Official service page"
                          : "Publisher website"}
                      </a>
                    </p>
                  )}
                  {!!c.technology?.length && <p>{c.technology.join(" · ")}</p>}
                  {c.ai && (
                    <p>
                      <a href={c.ai.home} target="_blank" rel="noreferrer">
                        {c.ai.provider}
                      </a>{" "}
                      · {c.ai.products}
                    </p>
                  )}
                  {c.newsroom && !press && (
                    <p>
                      <a href={c.newsroom} target="_blank" rel="noreferrer">
                        Company newsroom
                      </a>
                    </p>
                  )}
                  <div className="issuer-lists">
                    {Object.entries(c.memberships).map(([key, m]) => (
                      <a
                        href={m.source}
                        key={key}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {labels[key as Market]} #{m.rank} · {m.ticker}
                      </a>
                    ))}
                  </div>
                  {service && (
                    <p>
                      <a
                        href={service.feedUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {coverage}
                      </a>{" "}
                      ·{" "}
                      {service.ok
                        ? service.indicator === "none"
                          ? "Provider lists no current change"
                          : service.indicator
                            ? "Provider lists a service change"
                            : "Publisher feed available"
                        : "Latest read unavailable"}
                      .{" "}
                      {service.checkedAt &&
                        "Last successful read " +
                          clockText(service.checkedAt, "UTC", true)}
                      .
                    </p>
                  )}
                  {service?.scope && <p>{service.scope}</p>}
                  {c.ai?.status && (
                    <p>
                      <a
                        href={feedInfo[c.id]?.page || c.ai.status}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Provider status page
                      </a>
                    </p>
                  )}
                  {service?.updates?.map((n) => (
                    <p key={n.url}>
                      <a href={n.url} target="_blank" rel="noreferrer">
                        {n.title}
                      </a>{" "}
                      · {clockText(n.date, "UTC", true)}
                    </p>
                  ))}
                  {press?.scope && <p>{press.scope}</p>}
                  {press && (
                    <p>
                      <a href={press.url} target="_blank" rel="noreferrer">
                        Official company announcements
                      </a>{" "}
                      · {press.ok ? "Feed checked" : "Awaiting a fresh check"}
                      {press.checkedAt &&
                        " · " + clockText(press.checkedAt, "UTC", true)}
                    </p>
                  )}
                  {news && (
                    <p>
                      <a href={news.url} target="_blank" rel="noreferrer">
                        Google News search
                      </a>{" "}
                      · {news.ok ? "Feed checked" : "Awaiting a fresh check"}
                      {news.checkedAt &&
                        " · " + clockText(news.checkedAt, "UTC", true)}
                    </p>
                  )}
                  {row?.news.map((n) => (
                    <p key={n.url}>
                      <a href={n.url} target="_blank" rel="noreferrer">
                        {n.title}
                      </a>{" "}
                      · {n.source} · {clockText(n.date, "UTC", true)}
                    </p>
                  ))}
                  {!service && <p>Service availability is unconfirmed.</p>}
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </section>
  );
}
