import { useState } from "react";
import type { Place, Row } from "./types";
import { listingScope } from "./provider-scope";
import { SourceSummary } from "./SourceSummary";
import { ListingStatus } from "./ListingStatus";
import { Icon } from "./icons";
import { TransportReferences } from "./TransportReferences";
import { searchKey, serviceInfo } from "./service-directory";

export type DirectoryFilters = {
  query: string;
  sector: string;
  letter: string;
};
export const emptyDirectoryFilters: DirectoryFilters = {
  query: "",
  sector: "",
  letter: "",
};
const pageSize = 12;
export function ServiceDirectory({
  country,
  places,
  pins,
  rows,
  toggle,
  filters,
  change,
}: {
  country: string;
  places: Place[];
  pins: string[];
  rows: Map<string, Row>;
  toggle: (id: string) => void;
  filters: DirectoryFilters;
  change: (value: DirectoryFilters) => void;
}) {
  const [limit, setLimit] = useState(pageSize);
  const entries = places.map((place) => ({ place, ...serviceInfo(place) }));
  const sectors = [...new Map(entries.map((s) => [s.sector, s.category]))].sort(
    (a, b) => a[1].localeCompare(b[1]),
  );
  const term = searchKey(filters.query);
  const termSector = ["bank", "banks"].includes(term)
    ? "banking"
    : sectors.find(
        ([id, label]) => id === term || searchKey(label) === term,
      )?.[0];
  const matches = entries
    .filter((s) => {
      if (filters.query.trim() && !term) return false;
      const first = searchKey(s.name).charAt(0);
      return (
        (!filters.sector || s.sector === filters.sector) &&
        (!filters.letter ||
          (filters.letter === "#"
            ? /\d/.test(first)
            : first === filters.letter.toLowerCase())) &&
        (!term ||
          (termSector
            ? s.sector === termSector
            : s.keywords.some((word) => searchKey(word).includes(term))))
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  function update(next: DirectoryFilters) {
    setLimit(pageSize);
    change(next);
  }
  return (
    <section className="service-directory" aria-labelledby="services-title">
      <h2 id="services-title" tabIndex={-1}>
        Find a service in {country === "United Kingdom" ? "the " : ""}
        {country}
      </h2>
      <p>Tick a service to save it on this device. Select its name to open its report, including a separate monitoring review request if no operational feed is configured.</p>
      {country === "United Kingdom" && <TransportReferences directoryQuery={filters.query} />}
      <div className="service-filters">
        <label>
          Search services
          <input
            type="search"
            placeholder="Company, service or sector"
            value={filters.query}
            onChange={(e) => update({ ...filters, query: e.target.value })}
          />
        </label>
        <label>
          Sector
          <select
            value={filters.sector}
            onChange={(e) => update({ ...filters, sector: e.target.value })}
          >
            <option value="">All sectors</option>
            {sectors.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Browse A–Z
          <select
            value={filters.letter}
            onChange={(e) => update({ ...filters, letter: e.target.value })}
          >
            <option value="">All letters</option>
            {Array.from("#ABCDEFGHIJKLMNOPQRSTUVWXYZ").map((l) => (
              <option key={l} value={l}>
                {l === "#" ? "0–9" : l}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="service-list-heading">
        <p role="status">
          {matches.length} {matches.length === 1 ? "service" : "services"}
        </p>
        {(filters.query || filters.letter || filters.sector) && (
          <button
            className="text-button"
            onClick={() => update(emptyDirectoryFilters)}
          >
            Clear filters
          </button>
        )}
      </div>
      {matches.length ? (
        <ul className="service-list">
          {matches.slice(0, limit).map((s) => (
            <li key={s.place.id}>
              <label className="service-check">
                <input
                  type="checkbox"
                  aria-label={"Save " + s.name + " to My services"}
                  checked={pins.includes(s.place.id)}
                  onChange={() => toggle(s.place.id)}
                />
              </label>
              <a href={"#place/" + s.place.id} data-place={s.place.id}>
                <span>
                  <strong>{s.name}</strong>
                  <small>
                    {s.category}
                    {s.sector === "energy" && " · " + listingScope(s.place)}
                  </small>
                  <SourceSummary row={rows.get(s.place.id)} />
                </span>
                <ListingStatus row={rows.get(s.place.id)} />
                <Icon name="arrow" size={18} />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No services match these filters. Try another name, letter or sector.
        </p>
      )}
      {matches.length > limit && (
        <button
          className="browse-more"
          onClick={() => setLimit(limit + pageSize)}
        >
          Show more services
        </button>
      )}
    </section>
  );
}
