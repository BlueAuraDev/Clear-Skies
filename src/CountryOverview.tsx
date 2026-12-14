import countries from "../shared/countries.json";
import sectors from "../shared/sectors.json";
import { Weather } from "./icons";
import { clockText, statusName } from "./types";
import type { Place, Row } from "./types";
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
}: {
  code: string;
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
      const levels = places.map((p) => rows.get(p.id)!.level);
      const shared = incidents.filter((i) =>
        places.some((p) => i.ids.includes(p.id)),
      );
      const own = places.filter(
        (p) =>
          rows.get(p.id)!.level > 0 &&
          !shared.some(
            (i) => i.ids.includes(p.id) && i.url === rows.get(p.id)!.evidence,
          ),
      );
      const reports = own.length + shared.length;
      const level = Math.max(-4, ...levels, ...shared.map((i) => i.level));
      const pending = levels.filter((n) => n === -1).length;
      return {
        id: s.id,
        name: s.name,
        count: places.length,
        level,
        active: reports > 0 || levels.includes(-3),
        detail: reports
          ? reports + (reports === 1 ? " report" : " reports")
          : levels.includes(-3)
            ? "Local notices"
            : pending
              ? pending + " awaiting checks"
              : levels.includes(0)
                ? "Checked clear"
                : levels.includes(-2)
                  ? "Quiet news coverage"
                  : "Information only",
      };
    })
    .filter((s) => s.count);
  const maximum = Math.max(-4, ...tiles.map((t) => t.level));
  const highest =
    maximum <= 0 && members.some((p) => rows.get(p.id)?.level === -3)
      ? -3
      : maximum;
  const active = tiles.filter((t) => t.active);
  const counts = [
    ["checked clear", 0],
    ["quiet news coverage", -2],
    ["awaiting checks", -1],
    ["local notices", -3],
    ["information only", -4],
  ] as const;
  const breakdown = counts
    .map(([label, level]) => ({
      label,
      count: members.filter((p) => rows.get(p.id)?.level === level).length,
    }))
    .filter((x) => x.count)
    .map((x) => x.count + " " + x.label)
    .join(" · ");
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
        {highest === 0 ? "Clear in checked services" : statusName(highest)}
      </div>
      <p className="scope-count">
        {breakdown || members.length + " listed places"}
      </p>
      <div className="sector-grid">
        {tiles.map((s) => (
          <button
            key={s.id}
            className={s.active ? "has-reports" : "other-sector"}
            aria-controls="places"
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
export function About() {
  return (
    <>
      <h2 id="dialog-title">About these sources</h2>
      <p>
        Clear Skies summarises public reports. Each place links to its sources
        and shows the last successful check. A quiet news feed cannot confirm
        that a service is working.
      </p>
      <section>
        <h3>United Kingdom</h3>
        <p>
          GOV.UK and Environment Agency information is licensed under the Open
          Government Licence v3.0. Transport for London information is powered
          by TfL Data. BBC feeds are for this non-commercial prototype.
        </p>
      </section>
      <section>
        <h3>South Africa</h3>
        <p>
          The directory records no general open licence for government sites. We
          show the headline and link to the publisher. Eskom’s official status
          covers national load shedding. Local arrangements may differ.
        </p>
      </section>
      <section>
        <h3>Australia</h3>
        <p>
          Australian Government material is generally available under CC BY 4.0
          with attribution. Check each publisher’s terms. Bureau of Meteorology
          RSS is for personal and non-commercial use only.
        </p>
      </section>
      <section>
        <h3>Search and shared providers</h3>
        <p>
          Google News searches are labelled prototype fallbacks. Shared provider
          notices can describe a wider network. Check the linked source for the
          areas involved. A shared cause is only a possibility.
        </p>
      </section>
    </>
  );
}
