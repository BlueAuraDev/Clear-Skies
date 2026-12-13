import countries from "../shared/countries.json";
import sectors from "../shared/sectors.json";
import { Weather } from "./icons";
import { clockText, statusName } from "./types";
import type { Place, Row } from "./types";
const symbols: Record<string, string> = {
  energy: "ϟ",
  water: "≈",
  finance: "£",
  government: "⚖",
  health: "✚",
  communications: "◉",
  transport: "⇄",
  food: "♧",
  emergency: "✦",
  nuclear: "⚛",
  chemicals: "⬡",
  defence: "⛨",
  space: "✧",
  retail: "▤",
};
export function CountryOverview({
  code,
  members,
  rows,
  now,
  drill,
  select,
}: {
  code: string;
  members: Place[];
  rows: Map<string, Row>;
  now: number;
  drill: string;
  select: (sector: string) => void;
}) {
  const country = countries.find((c) => c.code === code)!;
  const values = members.map((p) => rows.get(p.id)!.level);
  const overall = values.some((v) => v >= 0)
    ? Math.max(...values)
    : values.includes(-1)
      ? -1
      : values.includes(-3)
        ? -3
        : values.includes(-2)
          ? -2
          : -4;
  const direct = members.filter((p) =>
    ["Service feed and news", "Official page and news"].includes(p.coverage),
  ).length;
  return (
    <article className="country-card" data-country={code}>
      <div className="country-header">
        <div>
          <h2>{country.name}</h2>
          <time>Local time · {clockText(now, country.timezone)}</time>
        </div>
        <Weather level={overall} size={32} />
      </div>
      <div className={"pill p" + overall}>
        {overall === 0 ? "Clear in checked services" : statusName(overall)}
      </div>
      <p className="scope-count">
        {direct} with a service feed or official page ·{" "}
        {members.filter((p) => p.coverage === "News only").length} news only
      </p>
      <div className="sector-grid">
        {sectors
          .filter(
            (s) => s.id !== "retail" || members.some((p) => p.sector === s.id),
          )
          .map((s) => {
            const ps = members.filter((p) => p.sector === s.id),
              vs = ps.map((p) => rows.get(p.id)!.level),
              counts = [4, 3, 2, 1].flatMap((l) =>
                vs.includes(l)
                  ? [vs.filter((v) => v === l).length + " " + statusName(l)]
                  : [],
              );
            const pending = vs.filter((x) => x === -1).length,
              notes = vs.filter((x) => x === -3).length;
            const detail = counts.length
              ? counts.join(" · ")
              : !ps.length
                ? "0 places"
                : ps.length +
                  (ps.length === 1 ? " place · " : " places · ") +
                  (notes
                    ? notes + " with notices"
                    : pending
                      ? pending + " awaiting checks"
                      : vs.every((v) => v === -4)
                        ? "information only"
                        : "no recent reports");
            return (
              <button
                key={s.id}
                className={counts.length ? "has-reports" : ""}
                aria-controls="places"
                aria-expanded={drill === code + ":" + s.id}
                aria-pressed={drill === code + ":" + s.id}
                onClick={() => select(s.id)}
              >
                <span aria-hidden="true">{symbols[s.id]}</span>
                <strong>{s.name}</strong>
                <small>{detail}</small>
              </button>
            );
          })}
      </div>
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
