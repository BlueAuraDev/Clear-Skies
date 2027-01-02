import { displayCategory } from "./service-directory";
import {
  companyMatchesCountries,
  companyLists,
  pinsForLists,
} from "./company-regions";
import sectors from "../shared/sectors.json";
import { listingScope } from "./provider-scope";
import { useEffect, useState } from "react";
import { SourceSummary } from "./SourceSummary";
import { ListingStatus } from "./ListingStatus";
import type { SharedIncident } from "./forecast-view";
import type { Place, Row } from "./types";

const regions = {
  GB: "United Kingdom",
  ZA: "South Africa",
  AU: "Australia",
  WW: "Worldwide",
};
export const hiddenPreference = "clear-skies.hidden-providers";
export function readHidden(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(hiddenPreference) || "[]");
    return Array.isArray(v) ? v.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
export function saveHidden(ids: string[]) {
  localStorage.setItem(hiddenPreference, JSON.stringify(ids));
}

export function FeedSettings({
  selectedCountries,
  sector,
  setSector,
  requestFocus,
  places,
  rows,
  incidents,
  hidden,
  toggle,
  storedPins,
  togglePin,
}: {
  selectedCountries: string[];
  sector: string;
  setSector: (sector: string) => void;
  requestFocus: boolean;
  places: Place[];
  rows: Map<string, Row>;
  incidents: SharedIncident[];
  hidden: string[];
  toggle: (id: string) => void;
  storedPins: string[];
  togglePin: (id: string, lists: string[]) => void;
}) {
  const [query, setQuery] = useState(""),
    [name, setName] = useState(""),
    [country, setCountry] = useState(""),
    [website, setWebsite] = useState(""),
    [updateUrl, setUpdateUrl] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (requestFocus) document.getElementById("new-provider-name")?.focus();
  }, [requestFocus]);
  const search = query.trim().toLowerCase();
  const [region, setRegion] = useState("selected");
  const [limit, setLimit] = useState(50);
  const lists =
    region === "all"
      ? companyLists
      : region === "selected"
        ? selectedCountries
        : [region];
  const pins = pinsForLists(storedPins, lists);
  const regional = places.filter(
    (p) =>
      region === "all" ||
      (p.sector === "companies"
        ? region === "WW" || companyMatchesCountries(p.id, lists)
        : region === "selected"
          ? selectedCountries.includes(p.country) ||
            (p.country === "WW" && pins.includes(p.id))
          : p.country === region),
  );
  const saved = regional.filter(
    (p) => pins.includes(p.id) && !hidden.includes(p.id),
  );
  const choosing = Boolean(search || sector);
  const matches = regional.filter(
    (p) =>
      (!sector || p.sector === sector) &&
      (choosing
        ? [p.name, ...p.news_aliases].some((n) =>
            n.toLowerCase().includes(search),
          )
        : hidden.includes(p.id)),
  );
  function identity(p: Place) {
    return (
      <div className="place-identity">
        {hidden.includes(p.id) ? (
          <strong>{p.name}</strong>
        ) : (
          <a href={"#place/" + p.id}>{p.name}</a>
        )}
        <small>
          {regions[p.country as keyof typeof regions] || p.country} ·{" "}
          {displayCategory(p.category)}
        </small>
        <small>{listingScope(p)}</small>
      </div>
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setResult("");
    setBusy(true);
    try {
      const res = await fetch("/api/provider-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, country, website, updateUrl }),
      });
      if (res.status === 429) {
        setResult("Several requests arrived at once. Try again in a minute.");
        return;
      }
      if (!res.ok) throw Error();
      setResult("Request received for " + name.trim() + ".");
      setName("");
      setWebsite("");
      setUpdateUrl("");
      setCountry("");
    } catch {
      setResult(
        "Could not confirm your request. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="places-page" aria-labelledby="my-places-title">
      <div className="directory-heading">
        <h1 id="my-places-title" tabIndex={-1}>
          My places
        </h1>
        <p>Your pins and hidden providers are saved on this device.</p>
      </div>
      <div className="directory-tools places-search">
        <label className="provider-field">
          Find a provider
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(50);
            }}
            placeholder="Provider name"
          />
        </label>
        <label className="provider-field">
          Region
          <select
            aria-label="Region"
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              setLimit(50);
            }}
          >
            <option value="selected">
              Forecast countries ·{" "}
              {selectedCountries
                .map((code) => regions[code as keyof typeof regions])
                .join(", ")}
            </option>
            <option value="all">All regions</option>
            {Object.entries(regions).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="provider-field">
          Sector
          <select
            aria-label="Sector"
            value={sector}
            onChange={(e) => {
              setSector(e.target.value);
              setLimit(50);
            }}
          >
            <option value="">All sectors</option>
            {[...sectors, { id: "companies", name: "Companies & AI" }].map(
              (s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ),
            )}
          </select>
        </label>
        {sector === "companies" && (
          <a
            href={"#companies/all?list=" + (region === "all" ? "WW" : lists[0])}
          >
            Browse companies A–Z and pin several
          </a>
        )}
        {sector === "energy" && (
          <p>
            Energy includes individual suppliers, regional networks and system
            operators. Each listing shows its coverage.
          </p>
        )}
        <p>
          Pin a provider to your forecast, hide it from your feed, or restore
          it. Open a provider report to request a monitoring review when an operational feed is not configured. Pinning does not request monitoring.
        </p>
      </div>
      <div className="places-columns">
        <div className="places-lists">
          {!choosing && (
            <section className="places-panel">
              <div className="list-heading">
                <h2>Pinned places</h2>
                <span>{saved.length} pinned</span>
              </div>
              {!saved.length && (
                <p className="directory-empty">
                  Search for a provider above to add your first place.
                </p>
              )}
              <ul className="saved-places">
                {saved.map((p) => (
                  <li key={p.id}>
                    {identity(p)}
                    <div className="saved-status">
                      <ListingStatus row={rows.get(p.id)} />
                      <SourceSummary row={rows.get(p.id)} />
                      {incidents.some((i) => i.ids.includes(p.id)) && (
                        <small>Shared report</small>
                      )}
                    </div>
                    <button
                      className="pin"
                      onClick={() => togglePin(p.id, lists)}
                      aria-label={"Unpin " + p.name + " · " + p.country}
                    >
                      Unpin
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="places-panel">
            <div className="list-heading">
              <h2>{choosing ? "Matching providers" : "Hidden providers"}</h2>
              <span role="status">
                {matches.length} {choosing ? "found" : "hidden"}
              </span>
            </div>
            {!matches.length && (
              <p className="directory-empty">
                {choosing
                  ? "No matching providers. You can request a new provider below."
                  : "All providers are visible in your feed."}
              </p>
            )}
            <ul className="saved-places">
              {(choosing ? matches.slice(0, limit) : matches).map((p) => {
                const isHidden = hidden.includes(p.id),
                  isPinned = pins.includes(p.id);
                return (
                  <li key={p.id}>
                    {identity(p)}
                    <div className="place-actions">
                      {!isHidden && (
                        <button
                          className="pin"
                          aria-pressed={isPinned}
                          aria-label={
                            (isPinned ? "Unpin " : "Pin ") +
                            p.name +
                            " · " +
                            p.country
                          }
                          onClick={() => togglePin(p.id, lists)}
                        >
                          {isPinned ? "Unpin" : "Pin"}
                        </button>
                      )}
                      <button
                        className="pin"
                        aria-label={
                          (isHidden ? "Restore " : "Hide ") +
                          p.name +
                          " · " +
                          p.country
                        }
                        onClick={() => {
                          toggle(p.id);
                          setNotice(
                            p.name +
                              (isHidden
                                ? " restored to your feed."
                                : " hidden from your feed."),
                          );
                        }}
                      >
                        {isHidden ? "Restore" : "Hide"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {choosing && matches.length > limit && (
              <button className="pin" onClick={() => setLimit((n) => n + 50)}>
                Show more providers
              </button>
            )}
            <p role="status">{notice}</p>
          </section>
        </div>
        <section className="places-panel request-panel">
          <h2>Request a new provider</h2>
          {location.protocol === "file:" ? (
            <p>
              Open the hosted or locally running app to submit a provider
              request.
            </p>
          ) : (
            <form className="provider-request" onSubmit={submit}>
              <label>
                Provider name
                <input
                  required
                  id="new-provider-name"
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Country or coverage
                <select
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  <option value="">Select coverage</option>
                  {Object.entries(regions).map(([code, n]) => (
                    <option key={code} value={code}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Official website (optional)
                <input
                  type="url"
                  maxLength={500}
                  pattern="https?://.+"
                  placeholder="https://"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </label>
              <label>
                Suggested update link (optional)
                <input
                  type="url"
                  pattern="https?://.+"
                  maxLength={2000}
                  placeholder="Status page, feed or official notices"
                  value={updateUrl}
                  onChange={(e) => setUpdateUrl(e.target.value)}
                />
              </label>
              <small>
                The review team checks the service and any proposed update
                source.
              </small>
              <button
                className="primary"
                disabled={busy || !name.trim() || !country}
              >
                {busy ? "Submitting…" : "Submit provider request"}
              </button>
              <p role="status">{result}</p>
            </form>
          )}
        </section>
      </div>
    </section>
  );
}
