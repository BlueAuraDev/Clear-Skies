import { savedPlacesStatus } from "../shared/incidents.mjs";
import { serviceInfo } from "./service-directory";
import { listingScope } from "./provider-scope";
import type { Place, Row } from "./types";
import { clockText } from "./types";
import { coverageLabel, type SharedIncident } from "./forecast-view";
import { SourceSummary } from "./SourceSummary";
import { Icon, Weather } from "./icons";

export function PersonalForecast({
  places,
  rows,
  incidents,
}: {
  places: Place[];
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
            {places.length ? "My services · Overall status" : "My services"}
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
      {places.length > 0 && (
        <div className="my-links">
          {sorted.map((p) => (
            <a
              key={p.id}
              aria-label={serviceInfo(p).name}
              aria-describedby={"pin-status-" + p.id}
              className="my-chip card"
              data-place={p.id}
              href={"#place/" + p.id}
            >
              <span>{serviceInfo(p).name}</span>
              <small>
                {p.sector === "energy"
                  ? listingScope(p)
                  : serviceInfo(p).category}
              </small>
              <small id={"pin-status-" + p.id}>
                {incidents.some((i) => i.ids.includes(p.id)) &&
                rows.get(p.id)!.level <= 0
                  ? "Shared report"
                  : coverageLabel(rows.get(p.id)!)}
              </small>
              <SourceSummary row={rows.get(p.id)} />
            </a>
          ))}
        </div>
      )}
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
