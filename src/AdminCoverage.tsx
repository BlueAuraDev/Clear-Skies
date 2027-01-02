import { AdminSourceCheck } from "./AdminSourceCheck";
import { useState } from "react";
import countries from "../shared/countries.json";
import type { Place, Row } from "./types";

const categories = [
  ["Checked clear", 0],
  ["Quiet news coverage", -2],
  ["Awaiting checks", -1],
  ["Local notices", -3],
  ["Information only", -4],
] as const;

export function AdminCoverage({
  token,
  onChecked,
  places,
  rows,
  snapshot,
  online,
}: {
  token: string;
  onChecked: () => void;
  places: Place[];
  rows: Map<string, Row>;
  snapshot: string;
  online: boolean;
}) {
  const [country, setCountry] = useState("GB");
  const levels = places
    .filter((p) => p.country === country)
    .map((p) => rows.get(p.id)?.level ?? -1);
  return (
    <section
      className="places-panel admin-coverage"
      aria-labelledby="coverage-title"
    >
      <h2 id="coverage-title">Feed coverage</h2>
      <label>
        Coverage region
        <select value={country} onChange={(e) => setCountry(e.target.value)}>
          {[...countries, { code: "WW", name: "Worldwide" }].map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <p>
        {online ? "Latest collection" : "Saved collection"} ·{" "}
        {new Date(snapshot).toLocaleString()}
      </p>
      <dl>
        {categories.map(([label, level]) => (
          <div key={level}>
            <dt>{label}</dt>
            <dd>{levels.filter((n) => n === level).length}</dd>
          </div>
        ))}
      </dl>
      <AdminSourceCheck token={token} places={places} rows={rows} onChecked={onChecked} />
    </section>
  );
}
