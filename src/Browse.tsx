import { browseSelection, browseListingMatches, browseCompanyLists } from "./browse-selection";
import type { Setup } from "../shared/onboarding.mjs";
import { displayCategory } from "./service-directory";
import { companyMatchesCountries, pinsForLists } from "./company-regions";
import { listingScope } from "./provider-scope";
import { useState } from "react";
import countries from "../shared/countries.json";
import sectors from "../shared/sectors.json";
import { findCompanies } from "./CompanyWatchlists";
import { SourceSummary } from "./SourceSummary";
import { ListingStatus } from "./ListingStatus";
import { Icon } from "./icons";
import { checked, statusName, type Place, type Row } from "./types";
import type { SharedIncident } from "./forecast-view";

const regions = [...countries, { code: "WW", name: "Worldwide" }];
const categories = [...sectors, { id: "companies", name: "Companies & AI" }];
const pageSize = 24;

export function UpcomingPlaces({ places }: { places: Place[] }) {
  if (!places.length) return null;
  return (
    <details className="coming">
      <summary>Coming soon · {places.length} local entries</summary>
      <ul>
        {places.map((p) => (
          <li key={p.id}>
            {p.country} · {p.name}
            {p.info ? " · information only" : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Browse({
  storedPins,
  togglePin,
  selectedCountries,
  setup,
  places,
  upcoming,
  rows,
  incidents,
  hash,
  onFilter,
  now,
}: {
  storedPins: string[];
  togglePin: (id: string, lists: string[]) => void;
  selectedCountries: string[];
  setup: Setup;
  places: Place[];
  upcoming: Place[];
  rows: Map<string, Row>;
  incidents: SharedIncident[];
  hash: string;
  onFilter: (hash: string) => void;
  now: number;
}) {
  const filters = new URLSearchParams(hash.split("?")[1]);
  const query = filters.get("q") || "",
    term = query.trim().toLowerCase();
  const selection = browseSelection(filters.get("country"), selectedCountries[0], setup, places);
  const country = selection.country,
    sector = filters.get("sector") || "",
    level = filters.get("level") || "";
  const [companyPinList,setCompanyPinList]=useState<Record<string,string>>({});
  const [limit, setLimit] = useState(pageSize);
  const filtered = Boolean(query || filters.has("country") || sector || level);
  const issuers = new Set(
    term ? findCompanies(term).map((c) => "WW:" + c.id) : [],
  );
  const shared = new Set(incidents.flatMap((i) => i.ids));
  const matches = places
    .filter(
      (p) =>
        browseListingMatches(p,country,companyMatchesCountries) &&
        (!sector || p.sector === sector) &&
        (!level || level === String(rows.get(p.id)?.level)) &&
        (!term ||
          issuers.has(p.id) ||
          [p.name, ...p.news_aliases].some((n) =>
            n.toLowerCase().includes(term),
          )),
    )
    .sort(
      (a, b) =>
        Number(selection.essentials.has(b.id)) - Number(selection.essentials.has(a.id)) || a.name.localeCompare(b.name) || a.country.localeCompare(b.country),
    );
  const upcomingMatches = level
    ? []
    : upcoming.filter(
        (p) =>
          (!country || p.country === country) &&
          (!sector || p.sector === sector) &&
          (!term ||
            [p.name, ...p.news_aliases].some((n) =>
              n.toLowerCase().includes(term),
            )),
      );
  function update(key: string, value: string) {
    if (value) filters.set(key, value);
    else filters.delete(key);
    setLimit(pageSize);
    onFilter("#places" + (filters.size ? "?" + filters.toString() : ""));
  }
  function clear() {
    setLimit(pageSize);
    onFilter("#places");
  }
  return (
    <section className="browse-page" aria-labelledby="browse-title">
      <div className="directory-heading">
        <h1 id="browse-title" tabIndex={-1}>
          Browse
        </h1>
        <p>
          Save providers to a country or Worldwide list. Tap a name to read its report.
        </p>
      </div>
        <p className="setup-note">{selection.regionName ? "Your saved area: " + selection.regionName + ". Suggested national and regional essentials appear first; other services are still listed." : "Browse does not change your saved forecast location."}</p>
      <div className="directory-tools browse-filters">
        <label>
          Find a place
          <input
            type="search"
            placeholder="Name, product or ticker"
            value={query}
            onChange={(e) => update("q", e.target.value)}
          />
        </label>
        <label>
          Country or coverage
          <select
            value={selection.value}
            onChange={(e) => update("country", e.target.value)}
          >
            <option value="all">All countries (browse only)</option>
            {regions.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sector
          <select
            value={sector}
            onChange={(e) => update("sector", e.target.value)}
          >
            <option value="">All sectors</option>
            {categories.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Provider status
          <select
            value={level}
            onChange={(e) => update("level", e.target.value)}
          >
            <option value="">All statuses</option>
            {[0, 1, 2, 3, 4, -1, -2, -3, -4].map((l) => (
              <option key={l} value={l}>
                {l === 0
                  ? "Official status lists no current problems"
                  : l === -2
                    ? "No matching news shown"
                    : statusName(l)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="browse-heading">
        <h2 aria-live="polite" aria-atomic="true">
          {matches.length} {matches.length === 1 ? "provider" : "providers"}
        </h2>
        <a className="out" href="#my-places">
          View my selections on Home <Icon name="arrow" />
        </a>
        {filtered && (
          <button className="text-button" onClick={clear}>
            Clear filters
          </button>
        )}
        <a
          className="out"
          href={
            country
              ? "#companies/all?list=" + encodeURIComponent(country)
              : "#companies"
          }
        >
          Company watchlists <Icon name="arrow" />
        </a>
      </div>
      {matches.length === 0 ? (
        <div className="places-panel">
          <h3>No matching providers</h3>
          <p>Try another name or clear the filters to see more providers.</p>
        </div>
      ) : (
        <ul className="browse-results">
          {matches.slice(0, limit).map((p) => {
            const row = rows.get(p.id);
            const company=p.sector==="companies";
            const allowedLists=company?browseCompanyLists(p,companyMatchesCountries):[];
            const explicitList=company && !country ? companyPinList[p.id] : country || p.country;
            const lists=company ? (explicitList&&allowedLists.includes(explicitList)?[explicitList]:[]) : [p.country];
            const canPin=!company||lists.length>0;
            const pinName=regions.find(r=>r.code===lists[0])?.name||"selected list";
            const pins=pinsForLists(storedPins,lists);
            return (
              <li key={p.id}>
                <a href={"#place/" + p.id} data-place={p.id}>
                  <div className="browse-identity">
                    <h3>{p.name}</h3>
                    <p>
                      {regions.find((r) => r.code === p.country)?.name} ·{" "}
                      {displayCategory(p.category)}
                    </p>
                    {selection.essentials.has(p.id) && <small>Suggested for your country or area</small>}
                    <small>{listingScope(p)}</small>
                    <SourceSummary row={row} />
                  </div>
                  <Icon name="arrow" size={18} />
                  <div className="browse-status">
                    <ListingStatus row={row} />
                    {shared.has(p.id) && <small>Shared report</small>}
                  </div>
                  <small className="browse-check">
                    {checked(row?.checkedAt ?? null, now, p.timezone)}
                  </small>
                </a>
                {company&&!country&&<label className="browse-company-list">
                  Choose a list for {p.name}
                  <select aria-label={"Choose a list for "+p.name} value={explicitList||""} onChange={e=>setCompanyPinList(old=>({...old,[p.id]:e.target.value}))}>
                    <option value="">Choose a country or Worldwide</option>
                    {allowedLists.map(code=><option key={code} value={code}>{regions.find(r=>r.code===code)?.name}</option>)}
                  </select>
                </label>}
                <label className="browse-pin">
                  <input
                    type="checkbox"
                    aria-label={"Save " + p.name + " to " + pinName}
                    checked={canPin&&pins.includes(p.id)}
                    disabled={!canPin}
                    onChange={() => {if(canPin)togglePin(p.id, lists);}}
                  />
                  {canPin?"Save to "+pinName:"Choose a list first"}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {matches.length > limit && (
        <button
          className="browse-more"
          onClick={() => {
            setLimit(limit + pageSize);
            requestAnimationFrame(() =>
              document
                .querySelectorAll<HTMLElement>(".browse-results a")
                [limit]?.focus(),
            );
          }}
        >
          Show {Math.min(pageSize, matches.length - limit)} more providers
        </button>
      )}
      <UpcomingPlaces places={upcomingMatches} />
    </section>
  );
}
