import { matchesProvider } from "./service-directory";
import { Ask, Checked, Highlight, Horizon } from "./BriefingPanel";
import { highlights } from "./briefing";
import { regions } from "../shared/onboarding.mjs";
import { companyMatchesCountries } from "./company-regions";
import { useMemo, useState } from "react";
import { UKBriefing } from "./UKBriefing";
import type { Place, Row, UKNotice } from "./types";
import { Weather } from "./icons";
import { morningBriefing } from "./morning-briefing";
import { capeTownTrip, placeLabel, rankHome } from "./watchlist";
import {
  isTflLineStatus,
  cardSentence,
  clearCount,
  minutesAgo,
  weatherName,
} from "./place-copy";
import { themes, type ThemeId } from "./theme";

// Only use levels already checked against each publisher's own expiry window.
// A late collection can retain a still-relevant warning, never a live verdict.
export function LastReport({ row }: { row: Row }) {
  const report =
    row.level === 4
      ? "Possible customer data exposure reported"
      : row.level === 3
        ? "Possible security issue reported"
        : row.level === 2
          ? "Service change reported"
          : row.level === 1
            ? "Unconfirmed problems reported"
            : row.level === -3
              ? "Local notice recorded"
              : "Current status unknown";
  return (
    <>
      <p className="place-level">{report}</p>
      {row.level > 0 && <p>{row.source} · Check the latest notice</p>}
      {row.checkedAt && Number.isFinite(Date.parse(row.checkedAt)) && (
        <p className="place-checked">
          Last check{" "}
          <time dateTime={row.checkedAt}>
            {new Date(row.checkedAt).toUTCString()}
          </time>
        </p>
      )}
    </>
  );
}

function SavedCard({ place, row }: { place: Place; row: Row }) {
  return (
    <a
      className="place-card unconfirmed"
      href={"#place/" + place.id}
      data-place={place.id}
    >
      <Weather level={-1} size={42} />
      <span>
        <h2>{placeLabel(place)}</h2>
        <LastReport row={row} />
      </span>
    </a>
  );
}

export function YourPlaces({
  notices,
  collectionCurrent,
  collectedAt,
  country,
  places,
  rows,
  pins,
  region,
  now,
  theme,
  onTheme,
  onCountry,
  onRegion,
  onTogglePin,
}: {
  notices?: UKNotice[];
  collectionCurrent: boolean;
  collectedAt: string;
  country: string;
  places: Place[];
  rows: Map<string, Row>;
  pins: string[];
  region: string;
  now: number;
  theme: ThemeId;
  onTheme: (id: ThemeId) => void;
  onRegion: (code: string) => void;
  onCountry: (code: string) => void;
  onTogglePin: (id: string) => void;
}) {
  const ranked = useMemo(
    () => rankHome({ places, rows, pins, country, region }),
    [places, rows, pins, country, region],
  );
  const counts = clearCount(ranked.yours, rows);
  const catalogue = places.filter(
    (p) =>
      p.country === country ||
      (p.country === "WW" &&
        (p.sector !== "companies" ||
          companyMatchesCountries(p.id, [country]) ||
          pins.includes(p.id))),
  );
  const brief = morningBriefing({
    country,
    selectedRegion: region,
    region: catalogue,
    saved: ranked.yours,
    rows,
    now,
    collectedAt,
    online: collectionCurrent,
  });
  const allItems = brief.sections.flatMap((s) =>
    s.groups.flatMap((g) => g.items),
  );
  const fire = allItems.find((i) => i.fireDistricts);
  const relevant = brief.relevantGroups.flatMap((g) => g.items);
  if (
    fire &&
    (!region || pins.includes(fire.providerId)) &&
    !relevant.includes(fire)
  )
    relevant.push(fire);
  const updates = highlights(relevant);
  const featuredTfl = updates
    .slice(0, 3)
    .some((i) => i.providerId === "GB:tfl");
  const localMap = brief.references.find(
    (i) =>
      i.saved &&
      i.providerId === "GB:ukpn" &&
      (!region || ["LON", "EE", "SE"].includes(region)),
  );
  const incomplete = ranked.yours.filter(
    (p) => (rows.get(p.id)?.level ?? -1) < 0,
  ).length;
  const showFireLink =
    !fire &&
    country === "AU" &&
    (region === "SA" || pins.includes("AU:sa-cfs")) &&
    catalogue.some((p) => p.id === "AU:sa-cfs");
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const matchesQuery = (p: Place) =>
    matchesProvider(query, placeLabel(p), p.name, ...p.news_aliases);
  const savedMatches = ranked.yours.filter(matchesQuery);
  const matches = catalogue
    .filter((p) => !p.local && !pins.includes(p.id) && matchesQuery(p))
    .slice(0, 8);

  const urgentFirst =
    country === "GB" && updates.some((item) => item.group === "act");
  const coverage = (
    <p className="weather-affect">
      {!counts.total
        ? "Add your services to personalise this briefing."
        : incomplete
          ? "We can’t confirm " +
            incomplete +
            " of " +
            counts.total +
            " service checks."
          : counts.clear === counts.total
            ? "No incidents reported by the checked services on your list."
            : "See your saved services for the full list of checks."}
    </p>
  );
  const uk = country === "GB" && (
    <UKBriefing
      focusHeading={!urgentFirst}
      updateCount={urgentFirst ? 0 : updates.length}
      unconfirmed={incomplete}
      total={counts.total}
      country={country}
      region={region}
      current={collectionCurrent}
      at={collectedAt}
      now={now}
      rows={rows}
      notices={notices}
      personalLinks={updates.map((item) => item.sourceUrl)}
    />
  );
  function savedCard(p: Place) {
    const row = rows.get(p.id);
    if (!row) return null;
    if (!collectionCurrent) return <SavedCard key={p.id} place={p} row={row} />;
    const featured = p.id === "GB:tfl" && featuredTfl;
    return (
      <a
        key={p.id}
        className={
          (featured ? "saved-row " : "place-card ") +
          (row.level < 0 ? "unconfirmed" : "level-" + row.level)
        }
        href={"#place/" + p.id}
        data-place={featured ? undefined : p.id}
      >
        <Weather level={row.level} size={42} />
        <span>
          <h2>{placeLabel(p)}</h2>
          <p className="place-level">
            {row.level === 0
              ? "No incident reported"
              : row.level === 1
                ? "Unconfirmed report"
                : row.level === 2
                  ? "Service change"
                  : row.level === 3
                    ? "Security notice"
                    : row.level === 4
                      ? "Possible data exposure"
                      : row.level === -3
                        ? "Local notices"
                        : "Status unconfirmed"}
          </p>
          {!featured && isTflLineStatus(row) && row.level === 2 && (
            <p className="place-sentence">{cardSentence(p, row)}</p>
          )}
          <p className="place-checked">{minutesAgo(row.checkedAt, now)}</p>
        </span>
      </a>
    );
  }
  return (
    <section
      className="weather-home daily"
      data-country={country}
      aria-labelledby="home-title"
    >
      <div className="brief-banner">
        <Horizon />
        <p>
          {new Date(now).toLocaleDateString("en-GB", {
            ...(country === "GB" ? { timeZone: "Europe/London" } : {}),
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </p>
        <h1 id="home-title" tabIndex={-1}>
          Your daily brief
        </h1>
        {collectionCurrent && (
          <span>
            Updated <Checked at={collectedAt} />
          </span>
        )}
      </div>
      <div className="brief-location">
        <div className="country-pills" role="group" aria-label="Country">
          {[
            ["GB", "United Kingdom"],
            ["ZA", "South Africa"],
            ["AU", "Australia"],
          ].map(([code, name]) => (
            <button
              key={code}
              type="button"
              aria-label={name}
              aria-pressed={country === code}
              onClick={() => onCountry(code)}
            >
              <span>{name}</span>
              <abbr>{code === "GB" ? "UK" : code}</abbr>
            </button>
          ))}
        </div>

        <select
          aria-label="Region"
          value={region}
          onChange={(e) => onRegion(e.target.value)}
        >
          <option value="">National view</option>
          {Object.entries(regions[country] || {}).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="brief-layout">
        <div className="brief-main">
          {!collectionCurrent ? (
            <div className="forecast-delay">
              <strong>Forecast out of date</strong>
              <p>
                We can’t confirm current conditions. Open a place to check its
                official source.
              </p>
              {Date.parse(collectedAt) <= now && (
                <p>
                  Last forecast{" "}
                  <time dateTime={collectedAt}>
                    {new Date(collectedAt).toUTCString()}
                  </time>
                </p>
              )}
            </div>
          ) : (
            <>
              {!urgentFirst && uk}
              {(country !== "GB" || updates.length > 0 || localMap) && (
                <section
                  aria-labelledby={
                    country === "GB" && !urgentFirst
                      ? "uk-personal"
                      : "briefing-heading"
                  }
                  className="brief-headlines"
                >
                  <h2
                    tabIndex={-1}
                    id={
                      country === "GB" && !urgentFirst
                        ? "uk-personal"
                        : "briefing-heading"
                    }
                  >
                    {country === "GB"
                      ? "What affects me?"
                      : "Is anything affecting you right now?"}
                  </h2>
                  {country !== "GB" && coverage}
                  {updates.slice(0, 3).map((i) => (
                    <Highlight
                      key={i.providerId + i.sourceUrl + i.detail}
                      item={i}
                    />
                  ))}
                  {updates.length > 3 && (
                    <details>
                      <summary>
                        {updates.length - 3} more updates ·{" "}
                        {
                          updates.slice(3).filter((i) => i.group === "act")
                            .length
                        }{" "}
                        urgent
                      </summary>
                      {updates.slice(3).map((i) => (
                        <Highlight
                          key={i.providerId + i.sourceUrl + i.detail}
                          item={i}
                        />
                      ))}
                    </details>
                  )}
                  {!updates.length && localMap && (
                    <p className="brief-local">
                      <strong>Checking a power cut?</strong> UK Power Networks
                      lists current and restored supplies.{" "}
                      <a
                        target="_blank"
                        rel="noopener noreferrer"
                        href={localMap.sourceUrl}
                      >
                        Look up your postcode on the map ↗
                      </a>
                      <span className="brief-source">
                        Checked <Checked at={localMap.checkedAt} />
                      </span>
                    </p>
                  )}
                  {showFireLink && (
                    <p>
                      <a href="#place/AU:sa-cfs">
                        Check South Australian fire danger and restrictions with
                        CFS
                      </a>
                    </p>
                  )}
                </section>
              )}
              {urgentFirst && uk}
              <Ask
                country={country}
                current={collectionCurrent}
                at={collectedAt}
                saved={ranked.yours}
                places={catalogue}
                rows={rows}
                items={allItems.filter(
                  (i) => !i.emergencyAlertArea || i.group === "act",
                )}
                region={region}
                now={now}
              />
            </>
          )}
          <div className="brief-links">
            <a href="#personal">Am I affected?</a>
            <a href="#useful">Useful today</a>
            <a href="#emergency">Emergency contacts</a>
          </div>
        </div>
        <section className="brief-saved" aria-label="Saved services">
          <div className="brief-row">
            <h2 tabIndex={-1}>Your places</h2>
            <button
              type="button"
              aria-expanded={editing}
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? "Done editing" : "Edit your places"}
            </button>
          </div>
          {country === "GB" && collectionCurrent && coverage}
          {country === "ZA" && (
            <p className="trip-note">{capeTownTrip.label}</p>
          )}
          {editing && (
            <div className="watch-edit home-fold">
              <label>
                Find a place to add
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search a bank, shop or service"
                />
              </label>
              <ul>
                {savedMatches.map((p) => (
                  <li key={p.id}>
                    <span>
                      {placeLabel(p)}
                      {query.trim() && " · Already saved"}
                    </span>
                    <button type="button" onClick={() => onTogglePin(p.id)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {query.trim() && !matches.length && !savedMatches.length && (
                <p role="status">No matching places in this country.</p>
              )}
              {query.trim() && (
                <ul>
                  {matches.map((p) => (
                    <li key={p.id}>
                      <span>{placeLabel(p)}</span>
                      <button type="button" onClick={() => onTogglePin(p.id)}>
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="place-list">
            {ranked.yours.slice(0, 4).map(savedCard)}
            {ranked.yours.length > 4 && (
              <details>
                <summary>
                  Show the other {ranked.yours.length - 4} saved services
                </summary>
                {ranked.yours.slice(4).map(savedCard)}
              </details>
            )}
          </div>

          <a className="brief-add" href="#places">
            + Add a place
          </a>
        </section>
      </div>
      {ranked.nationwide.length > 0 && (
        <details className="home-fold">
          <summary>
            {collectionCurrent
              ? "Nationwide reports that may affect lots of people"
              : "Earlier nationwide reports"}{" "}
            ({ranked.nationwide.length})
          </summary>
          <div className="place-list">
            {ranked.nationwide.map((p) => {
              const row = rows.get(p.id)!;
              if (!collectionCurrent)
                return <SavedCard key={p.id} place={p} row={row} />;
              return (
                <a
                  key={p.id}
                  className={"place-card level-" + row.level}
                  href={"#place/" + p.id}
                  data-place={p.id}
                >
                  <Weather level={row.level} size={36} />
                  <span>
                    <h2>{placeLabel(p)}</h2>
                    <p className="place-level">{weatherName(row.level)}</p>

                    <p className="place-checked">
                      {minutesAgo(row.checkedAt, now)}
                    </p>
                  </span>
                </a>
              );
            })}
          </div>
        </details>
      )}

      {ranked.hidden.length > 0 && (
        <details className="home-fold">
          <summary>
            Other reports, including places far from you ({ranked.hidden.length}
            )
          </summary>
          <p>
            These are not on your list. Regional items, such as a northern rail
            line, stay here unless they look nationwide.
          </p>
          <div className="place-list">
            {ranked.hidden.slice(0, 8).map((p) => {
              const row = rows.get(p.id)!;
              if (!collectionCurrent)
                return <SavedCard key={p.id} place={p} row={row} />;
              return (
                <a
                  key={p.id}
                  className={"place-card level-" + row.level}
                  href={"#place/" + p.id}
                  data-place={p.id}
                >
                  <Weather level={row.level} size={36} />
                  <span>
                    <h2>{placeLabel(p)}</h2>
                  </span>
                </a>
              );
            })}
          </div>
        </details>
      )}
      <div className="theme-pills" role="group" aria-label="Look">
        {themes.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={theme === item.id}
            onClick={() => onTheme(item.id)}
          >
            {item.name}
          </button>
        ))}
      </div>
    </section>
  );
}
