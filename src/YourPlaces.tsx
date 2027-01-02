import { useMemo, useState } from "react";
import type { Place, Row } from "./types";
import { Weather } from "./icons";
import { cfsPreparation } from "./morning-briefing";
import {
  affectingLine,
  capeTownTrip,
  placeLabel,
  rankHome,
} from "./watchlist";
import {
  askFoodShop,
  cardSentence,
  clearCount,
  latestCheck,
  minutesAgo,
  weatherDescription,
  weatherName,
} from "./place-copy";
import { themes, type ThemeId } from "./theme";

// Only use levels already checked against each publisher's own expiry window.
// A late collection can retain a still-relevant warning, never a live verdict.
export function LastReport({ row }: { row: Row }) {
  const report = row.level === 4 ? "Possible customer data exposure reported"
    : row.level === 3 ? "Possible security issue reported"
    : row.level === 2 ? "Service change reported"
    : row.level === 1 ? "Unconfirmed problems reported"
    : row.level === -3 ? "Local notice recorded"
    : "Current status unknown";
  return (
    <>
      <p className="place-level">{report}</p>
      {row.level > 0 && <p>{row.source} · Check the latest notice</p>}
      {row.checkedAt && Number.isFinite(Date.parse(row.checkedAt)) && (
        <p className="place-checked">Last check <time dateTime={row.checkedAt}>{new Date(row.checkedAt).toUTCString()}</time></p>
      )}
    </>
  );
}

function SavedCard({ place, row }: { place: Place; row: Row }) {
  return (
    <a className="place-card unconfirmed" href={"#place/" + place.id} data-place={place.id}>
      <Weather level={-1} size={42} />
      <span>
        <h2>{placeLabel(place)}</h2>
        <LastReport row={row} />
      </span>
    </a>
  );
}

export function YourPlaces({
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
  onTogglePin,
}: {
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
  onCountry: (code: string) => void;
  onTogglePin: (id: string) => void;
}) {
  const ranked = useMemo(
    () => rankHome({ places, rows, pins, country, region }),
    [places, rows, pins, country, region],
  );
  const counts = clearCount(ranked.yours, rows);
  // District schedules are regional notices, separate from service incidents
  // and the user's saved-place count. Respect an explicitly hidden provider.
  const cfs = country === "AU" ? places.find((p) => p.id === "AU:sa-cfs") : undefined;
  const cfsRow = cfs && rows.get(cfs.id);
  const fire = collectionCurrent && cfs && cfsRow
    ? cfsPreparation(cfs, cfsRow, now, pins.includes(cfs.id), region)
    : undefined;
  const checked = latestCheck(ranked.yours, rows);
  const [askOpen, setAskOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const matches = places
    .filter(
      (p) =>
        !p.local &&
        (p.country === country || p.country === "WW") &&
        (!query.trim() ||
          (placeLabel(p) + " " + p.name)
            .toLowerCase()
            .includes(query.trim().toLowerCase())),
    )
    .slice(0, 8);

  return (
    <section className="weather-home" aria-labelledby="home-title">
      <div className="weather-hero">
        <p className="weather-kicker">Clear Skies</p>
        <h1 id="home-title" tabIndex={-1}>
          Your places
        </h1>
        {!collectionCurrent ? (
          <div className="forecast-delay">
            <strong>Forecast out of date</strong>
            <p>We can’t confirm current conditions. Open a place to check its official source.</p>
            {Date.parse(collectedAt) <= now && (
              <p>Last forecast <time dateTime={collectedAt}>{new Date(collectedAt).toUTCString()}</time></p>
            )}
          </div>
        ) : <>
          <p className="weather-summary">
            {counts.total
              ? counts.clear +
                " of " +
                counts.total +
                " are clear. " +
                (checked
                  ? minutesAgo(new Date(checked).toISOString(), now).replace(
                      "Checked",
                      "Last checked",
                    )
                  : "Last checked time unknown") +
                "."
              : "Add the places you use. Your list stays on this device."}
          </p>
          <p className="weather-affect">
            Is anything affecting you right now? {affectingLine(ranked.yours, rows)}
          </p>
        </>}
        {fire?.fireDistricts ? (
          <section className="district-schedule" aria-label="South Australia fire danger">
            <strong>South Australia · CFS fire danger</strong>
            <p>{fire.fireSummary}</p>
            <p>South Australian local date, until midnight. Ratings describe potential fire danger. Check your district for local restrictions and live warnings.</p>
            <details>
              <summary>Check the {fire.fireDistricts.length} listed districts</summary>
              <ul>{fire.fireDistricts.map((line) => <li key={line}>{line}</li>)}</ul>
              <p>Checked <time dateTime={fire.checkedAt}>{new Date(fire.checkedAt).toUTCString()}</time></p>
              {fire.fireAttribution && <small>{fire.fireAttribution}</small>}
            </details>
            <a href={fire.sourceUrl} target="_blank" rel="noopener noreferrer">Check current CFS ratings and bans</a>
          </section>
        ) : cfs && (region === "SA" || pins.includes(cfs.id)) && (
          <p><a href="#place/AU:sa-cfs">Check South Australian fire danger and restrictions with CFS</a></p>
        )}
        {country === "ZA" && <p className="trip-note">{capeTownTrip.label}</p>}
        {collectionCurrent && <>
          <button
            type="button"
            className="ask-line"
            aria-expanded={askOpen}
            onClick={() => setAskOpen((v) => !v)}
          >
            Ask: can I do my food shop online today?
          </button>
          {askOpen && (
            <p className="ask-answer" role="status">
              {askFoodShop(ranked.yours, rows)} We'll tell you when that changes.
            </p>
          )}
        </>}
        <div className="country-pills" role="group" aria-label="Country">
          {[
            ["GB", "United Kingdom"],
            ["ZA", "South Africa"],
            ["AU", "Australia"],
          ].map(([code, name]) => (
            <button
              key={code}
              type="button"
              aria-pressed={country === code}
              onClick={() => onCountry(code)}
            >
              {name}
            </button>
          ))}
        </div>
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
        <div className="home-actions">
          <button type="button" onClick={() => setEditing((v) => !v)}>
            {editing ? "Done editing" : "Edit your places"}
          </button>
          <a href="#personal">Am I affected?</a>
          <a href="#places">Add a place</a>
        </div>
      </div>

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
            {ranked.yours.map((p) => (
              <li key={p.id}>
                <span>{placeLabel(p)}</span>
                <button type="button" onClick={() => onTogglePin(p.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {query.trim() && (
            <ul>
              {matches
                .filter((p) => !pins.includes(p.id))
                .map((p) => (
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
        {ranked.yours.map((p) => {
          const row = rows.get(p.id);
          if (!row) return null;
          if (!collectionCurrent) return <SavedCard key={p.id} place={p} row={row} />;
          return (
            <a
              key={p.id}
              className={"place-card " + (row.level < 0 ? "unconfirmed" : "level-" + row.level)}
              href={"#place/" + p.id}
              data-place={p.id}
            >
              <Weather level={row.level} size={42} />
              <span>
                <h2>{placeLabel(p)}</h2>
                <p className="place-level">
                  {weatherName(row.level)} · {weatherDescription(row.level, row)}
                </p>
                <p className="place-sentence">{cardSentence(p, row)}</p>
                <p className="place-checked">{minutesAgo(row.checkedAt, now)}</p>
              </span>
            </a>
          );
        })}
      </div>

      {ranked.nationwide.length > 0 && (
        <details className="home-fold">
          <summary>
            {collectionCurrent ? "Nationwide reports that may affect lots of people" : "Earlier nationwide reports"} (
            {ranked.nationwide.length})
          </summary>
          <div className="place-list">
            {ranked.nationwide.map((p) => {
              const row = rows.get(p.id)!;
              if (!collectionCurrent) return <SavedCard key={p.id} place={p} row={row} />;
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
                    <p className="place-sentence">{cardSentence(p, row)}</p>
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
            Other reports, including places far from you ({ranked.hidden.length})
          </summary>
          <p>
            These are not on your list. Regional items, such as a northern rail
            line, stay here unless they look nationwide.
          </p>
          <div className="place-list">
            {ranked.hidden.slice(0, 8).map((p) => {
              const row = rows.get(p.id)!;
              if (!collectionCurrent) return <SavedCard key={p.id} place={p} row={row} />;
              return (
                <a
                  key={p.id}
                  className={"place-card level-" + Math.max(0, row.level)}
                  href={"#place/" + p.id}
                  data-place={p.id}
                >
                  <Weather level={row.level} size={36} />
                  <span>
                    <h2>{placeLabel(p)}</h2>
                    <p className="place-sentence">{cardSentence(p, row)}</p>
                  </span>
                </a>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}
