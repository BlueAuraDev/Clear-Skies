import { savedPlacesStatus } from "../shared/incidents.mjs";
import { ProviderSearch } from "./ProviderSearch";
import { listingScope } from "./provider-scope";
import type { Place, Row } from "./types";
import { clockText } from "./types";
import { coverageLabel, type SharedIncident } from "./forecast-view";
import { Icon, Weather } from "./icons";

export function PersonalForecast({
  places,
  rows,
  incidents,
  companyListFor,
  providers,
  addProvider,
}: {
  places: Place[];
  providers: Place[];
  addProvider: (id: string) => void;
  companyListFor: (id: string) => string;
  rows: Map<string, Row>;
  incidents: SharedIncident[];
}) {
  const reported = places.filter(
    (p) =>
      (rows.get(p.id)?.level ?? -1) > 0 ||
      rows.get(p.id)?.level === -3 ||
      incidents.some((i) => i.ids.includes(p.id)),
  );
  const status = savedPlacesStatus(places, rows, incidents);
  const sorted = [...reported, ...places.filter((p) => !reported.includes(p))];
  return (
    <section className="personal-forecast" id="my-places" tabIndex={-1}>
      <div className="verdict-intro">
        <span className="verdict-icon">
          <Icon name="pin" size={24} />
        </span>
        <div>
          <p className="eyebrow">
            {places.length ? "My places · Overall status" : "My places"}
          </p>
          <h2>
            {places.length > 0 && (
              <span
                aria-hidden="true"
                className={"overall-dot " + status.tone}
              />
            )}
            {status.label}
          </h2>
          {reported.length > 0 && (
            <p>
              {reported.length} of {places.length} selected{" "}
              {places.length === 1 ? "provider has" : "providers have"} a report
              or notice.
            </p>
          )}
          {places.length > 0 && status.tone === "neutral" && (
            <p>Current service checks are incomplete.</p>
          )}
          {!places.length && (
            <p>
              Add your bank, energy supplier or mobile network to see their
              latest checks here.
            </p>
          )}
        </div>
      </div>
      <ProviderSearch
        providers={providers}
        pins={places.map((p) => p.id)}
        add={addProvider}
      />
      {places.length > 0 && (
        <div className="my-links">
          {sorted.map((p) => (
            <a
              key={p.id}
              aria-label={p.name}
              aria-describedby={"pin-status-" + p.id}
              className="my-chip card"
              data-place={p.id}
              href={
                p.country === "WW" && !p.id.startsWith("WW:submitted-")
                  ? "#companies/all?" +
                    new URLSearchParams({
                      q: p.name,
                      list: companyListFor(p.id),
                    })
                  : "#place/" + p.id
              }
            >
              <span>{p.name}</span>
              {p.sector === "energy" && <small>{listingScope(p)}</small>}
              <small id={"pin-status-" + p.id}>
                {incidents.some((i) => i.ids.includes(p.id)) &&
                rows.get(p.id)!.level <= 0
                  ? "Shared report"
                  : coverageLabel(rows.get(p.id)!)}
              </small>
            </a>
          ))}
        </div>
      )}
      <a className="home-company-lists" href="#companies">
        Company lists <Icon name="arrow" />
      </a>
      <a className="verdict-link" href="#providers">
        {places.length ? "Edit my places" : "Choose my places"}{" "}
        <Icon name="arrow" />
      </a>
    </section>
  );
}
export function IncidentNote({
  incident,
  places,
  pins = [],
  timezone = "UTC",
  replayFrame,
}: {
  incident: SharedIncident;
  places: Place[];
  pins?: string[];
  timezone?: string;
  replayFrame?: number;
}) {
  const members = places
    .filter((p) => incident.ids.includes(p.id))
    .sort((a, b) => Number(pins.includes(b.id)) - Number(pins.includes(a.id)));
  return (
    <article className="incident-note common">
      <div className="incident-title">
        <Weather level={incident.level} size={28} />
        <div>
          <p className="eyebrow">
            {incident.aggregate ? "Shared status report" : "Shared incident"}
          </p>
          <h3>{incident.title}</h3>
        </div>
      </div>
      <p>{incident.summary}</p>
      {incident.relationship && (
        <p>
          Payments at participating banks may be affected. Each bank’s own
          service status is shown separately.
        </p>
      )}
      <p className="incident-source">
        {incident.url.startsWith("#") ? (
          incident.source
        ) : (
          <a href={incident.url} target="_blank" rel="noreferrer">
            {incident.source}
          </a>
        )}{" "}
        · Checked {clockText(incident.checkedAt, timezone, true)}
      </p>
      {incident.relationship && (
        <a
          className="out"
          href={incident.relationship}
          target="_blank"
          rel="noreferrer"
        >
          Pay.UK participant list
        </a>
      )}
      <details>
        <summary>{members.length} linked listings</summary>
        <div className="incident-members">
          {members.map((p) => (
            <a
              key={p.id}
              href={
                replayFrame === undefined
                  ? "#place/" + p.id
                  : "#replay/" + replayFrame + "/" + p.id
              }
            >
              {p.name} · {p.country}
            </a>
          ))}
        </div>
      </details>
    </article>
  );
}
