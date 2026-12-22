import areas from "../shared/local-areas.json";
import countries from "../shared/countries.json";
import sectors from "../shared/sectors.json";
import { Icon, Weather } from "./icons";
import replay from "../shared/replay.json";
import { clockText, statusName, levels } from "./types";
import type { Place, Row } from "./types";
import { countryLevel } from "../shared/incidents.mjs";
import { useState } from "react";
import type { SharedIncident } from "./forecast-view";
export function CountryOverview({
  code,
  members,
  rows,
  now,
  drill,
  select,
  incidents,
  localReports,
}: {
  code: string;
  localReports: boolean;
  members: Place[];
  rows: Map<string, Row>;
  now: number;
  drill: string;
  select: (sector: string) => void;
  incidents: SharedIncident[];
}) {
  const [expanded, setExpanded] = useState(false);
  const country = countries.find((c) => c.code === code)!;
  const tiles = sectors
    .map((s) => {
      const places = members.filter((p) => p.sector === s.id);
      const levels = places.map((p) => countryLevel(rows.get(p.id)!));
      const shared = incidents.filter((i) =>
        places.some((p) => i.ids.includes(p.id)),
      );
      const own = places.filter(
        (p) =>
          countryLevel(rows.get(p.id)!) > 0 &&
          !shared.some(
            (i) => i.ids.includes(p.id) && i.url === rows.get(p.id)!.evidence,
          ),
      );
      const reports = own.length + shared.length;
      const level = Math.max(-4, ...levels, ...shared.map((i) => i.level));
      const pending = levels.filter((n) => n === -1).length;
      const mixedCoverage = levels.includes(0) && levels.some((n) => n < 0);
      return {
        id: s.id,
        name: s.name,
        count: places.length,
        level,
        active: reports > 0 || levels.includes(-3),
        detail: reports
          ? statusName(level) + " · " + reports + (reports === 1 ? " report" : " reports")
          : levels.includes(-3)
            ? "Local notices"
            : pending || mixedCoverage
              ? "Source coverage incomplete"
              : levels.includes(0)
                ? "Official status checked"
                : levels.includes(-2)
                  ? "No matching news shown"
                  : "Not a service status rating",
      };
    })
    .filter((s) => s.count);
  const maximum = Math.max(-4, ...tiles.map((t) => t.level));
  const highest =
    maximum <= 0 && members.some((p) => rows.get(p.id)?.level === -3)
      ? -3
      : maximum === 0 &&
          members.some((p) => countryLevel(rows.get(p.id)!) < 0)
        ? -1
        : maximum;
  const active = tiles.filter((t) => t.active);
  const localAreas = localReports
    ? areas.filter((a) => a.country === code)
    : [];
  return (
    <article
      className={"country-card" + (expanded ? " sectors-expanded" : "")}
      data-country={code}
    >
      <div className="country-header">
        <div>
          <h2>{country.name}</h2>
          <time>Local time · {clockText(now, country.timezone)}</time>
        </div>
        <Weather level={highest} size={32} />
      </div>
      <div className={"pill p" + highest}>
        {highest === 0 ? "Official feeds list no current problems" : highest === -1 ? "Service coverage unconfirmed" : statusName(highest)}
      </div>
      {localReports &&
        members
          .filter(
            (p) =>
              countryLevel(rows.get(p.id)!) > 0 &&
              !incidents.some(
                (i) =>
                  i.ids.includes(p.id) && i.url === rows.get(p.id)?.evidence,
              ),
          )
          .map((p) => (
            <a key={p.id} className="local-area-link" href={"#place/" + p.id}>
              {p.name} service report
            </a>
          ))}
      {localAreas.map((localArea) => (
        <a
          key={localArea.id}
          className="local-area-link"
          href={"#local/" + localArea.id}
        >
          {localArea.name} local reports
        </a>
      ))}
      <div className="sector-grid">
        {tiles.map((s) => (
          <button
            key={s.id}
            className={(s.active ? "has-reports" : "other-sector") + " sector-level-" + s.level}
            aria-pressed={drill === code + ":" + s.id}
            onClick={() => select(s.id)}
          >
            <strong>{s.name}</strong>
            <small>{s.detail}</small>
          </button>
        ))}
      </div>
      {tiles.length > active.length && (
        <button
          className="sector-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? "Show reported sectors"
            : "View all " + tiles.length + " sectors"}
        </button>
      )}
    </article>
  );
}
export function CoverageKey() {
  return (
    <dl className="source-key">
      <dt>Official feed: no current problems listed</dt>
      <dd>
        A recent service check found no current problem in the services covered
        by that source.
      </dd>
      <dt>No matching news reports · status unconfirmed</dt>
      <dd>
        No matching reports are shown from the news checked. News silence
        does not confirm that the service is working.
      </dd>
      <dt>Source check incomplete</dt>
      <dd>
        One or more sources have not been read successfully or need a fresh
        check. Each service report identifies the sources and their last successful reads.
      </dd>
      <dt>Local notices</dt>
      <dd>
        A source has published an advisory. Open the notice to see the areas it
        covers.
      </dd>
      <dt>Not a live service availability rating</dt>
      <dd>
        The listing offers background, contacts or publisher updates. Service
        availability is unconfirmed.
      </dd>
    </dl>
  );
}
export function About() {
  const [exampleLevel, setExampleLevel] = useState(0);
  const provider = replay.places[0];
  const report = replay.frames[exampleLevel].rows.find(
    (row) => row.id === provider.id,
  )!;
  return (
    <section className="about-page" aria-labelledby="about-title">
      <div className="directory-heading">
        <h1 id="about-title" tabIndex={-1}>
          About these sources
        </h1>
        <p>
          Clear Skies brings provider notices and public reports into one
          service forecast.
        </p>
      </div>
      <section className="about-intro">
        <div>
          <h2>How to read a forecast</h2>
          <p>
            Open a provider’s source timeline to see what was published, who
            reported it, and when Clear Skies last checked.
          </p>
        </div>
        <a className="verdict-link" href="#guide">
          Open the weather guide <Icon name="arrow" />
        </a>
      </section>
      <details className="places-panel forecast-example">
        <summary>What do the forecast levels look like?</summary>
        <p>
          Try the five levels with {provider.name}, a made-up payment service.
        </p>
        <label className="provider-field">
          Forecast level
          <select
            aria-label="Forecast level"
            value={exampleLevel}
            onChange={(e) => setExampleLevel(Number(e.target.value))}
          >
            {levels.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="incident-title" aria-live="polite">
          <Weather level={exampleLevel} size={32} />
          <div>
            <strong>
              {provider.name} · {levels[exampleLevel]}
            </strong>
            <p>{report.summary}</p>
          </div>
        </div>
      </details>
      <div className="about-method">
        <section className="places-panel">
          <h2>What the labels mean</h2>
          <CoverageKey />
        </section>
        <section className="places-panel">
          <h2>Search and shared providers</h2>
          <p>
            Google News searches are labelled prototype fallbacks. A shared
            report can cover several providers on the same network. Each
            provider’s own status appears separately.
          </p>
          <p>
            Community reports have their own history on each provider page.
            Follow the publisher’s link to check which services and areas an
            official notice covers.
          </p>
          <a className="out" href="#places">
            Browse providers <Icon name="arrow" />
          </a>
        </section>
      </div>
      <h2 className="about-regions-title">Sources by country</h2>
      <div className="about-regions">
        <section className="places-panel">
          <h3>United Kingdom</h3>
          <p>
            GOV.UK and Environment Agency information is licensed under the Open
            Government Licence v3.0. Transport for London information is powered
            by TfL Data. BBC feeds are for this non-commercial prototype.
          </p>
        </section>
        <section className="places-panel">
          <h3>South Africa</h3>
          <p>
            The directory records no general open licence for government sites.
            We show the headline and link to the publisher. Eskom’s official
            status covers national load shedding. Local arrangements may differ.
          </p>
        </section>
        <section className="places-panel">
          <h3>Australia</h3>
          <p>
            Australian Government material is generally available under CC BY
            4.0 with attribution. Check each publisher’s terms. Bureau of
            Meteorology RSS is for personal and non-commercial use only.
          </p>
        </section>
      </div>
    </section>
  );
}
