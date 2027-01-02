import { matchesProvider } from "./service-directory";
import { useEffect, useRef, useState } from "react";
import { appearsOnList } from "./password";
import { checked, type Place, type Row } from "./types";
import type { SharedIncident } from "./forecast-view";
import { Icon } from "./icons";
import { SourceSummary } from "./SourceSummary";
import { ListingStatus } from "./ListingStatus";

function PasswordCheck() {
  const input = useRef<HTMLInputElement>(null),
    active = useRef<AbortController | null>(null);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (!input.current?.value || busy) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage("Checking the public list…");
    const promise = appearsOnList(input.current.value, controller.signal);
    input.current.value = "";
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const seen = await promise;
      if (!controller.signal.aborted)
        setMessage(
          seen
            ? "This password appears on a known public list. It may be worth changing anywhere you use it."
            : "This password was not found on the known public list. A different password for each account is still a good idea.",
        );
    } catch {
      if (input.current)
        setMessage("The check could not finish. Try again later.");
    } finally {
      clearTimeout(timeout);
      if (input.current) setBusy(false);
    }
  }
  return (
    <section className="places-panel account-check">
      <h2>Check a password</h2>
      <p>
        Your password stays on this device. To check the public list, your
        browser sends the first five characters of its hash to Pwned Passwords.
      </p>
      <form className="provider-request" onSubmit={check}>
        <label htmlFor="pw">Password to check</label>
        <input
          id="pw"
          type="password"
          onInput={() => setMessage("")}
          ref={input}
          autoComplete="off"
          spellCheck={false}
          required
          disabled={busy}
        />
        <button className="primary" disabled={busy}>
          Check this password
        </button>
      </form>
      <p className="check-result" role="status">
        {message}
      </p>
    </section>
  );
}

function ImpactGuide({
  place,
  row,
  incidents,
  now,
}: {
  place: Place;
  row: Row;
  incidents: SharedIncident[];
  now: number;
}) {
  const [task, setTask] = useState("service");
  const reports = incidents.filter((i) => i.ids.includes(place.id));
  return (
    <section
      className="places-panel impact-guide"
      aria-labelledby="impact-guide-title"
    >
      <h2 id="impact-guide-title">What do you want to check?</h2>
      <fieldset className="impact-options">
        <legend className="sr-only">Choose a question for {place.name}</legend>
        {[
          ["service", "Using the service"],
          ["account", "My account or details"],
        ].map(([key, label]) => (
          <label key={key}>
            <input
              type="radio"
              name="impact-question"
              checked={task === key}
              onChange={() => setTask(key)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="impact-answer" aria-live="polite">
        <div className="impact-answer-heading">
          <h3>{place.name}</h3>
          <ListingStatus row={row} />
        </div>
        <p>{row.summary}</p>
        <SourceSummary row={row} />
        {task === "account" ? (
          <p>
            {row.level === 4
              ? "Read the provider’s notice to see which customers it covers. Only the provider can confirm whether your details were involved."
              : "Public service reports cannot establish what happened to your account. Check messages in the provider’s app or contact its support team."}
          </p>
        ) : (
          <p>
            {row.unknown}{" "}
            {reports.length && row.level <= 0
              ? "Check the shared report below before using the service."
              : row.action}
          </p>
        )}
        <small>{checked(row.checkedAt, now, place.timezone)}</small>
      </div>
      {reports.map((i) => (
        <div className="impact-shared" key={i.key}>
          <strong>Shared report · {i.title}</strong>
          <p>
            {i.relationship
              ? "Payments at participating banks may be affected. "
              : ""}
            {i.summary}
          </p>
          <a className="out" href={i.url} target="_blank" rel="noreferrer">
            {i.source}
          </a>
        </div>
      ))}
      <a className="impact-timeline" href={"#place/" + place.id}>
        View provider details and source timeline <Icon name="arrow" />
      </a>
    </section>
  );
}

export function Personal({
  places,
  pins,
  rows,
  incidents,
  providerId,
  now,
}: {
  places: Place[];
  pins: string[];
  rows: Map<string, Row>;
  incidents: SharedIncident[];
  providerId?: string;
  now: number;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = term
    ? places.filter((p) =>
        matchesProvider(term, p.name, ...p.news_aliases),
      )
    : places;
  const saved = matches.filter((p) => pins.includes(p.id));
  const place = providerId
    ? matches.find((p) => p.id === providerId)
    : term
      ? undefined
      : saved[0];
  const row = place && rows.get(place.id);
  function option(p: Place) {
    return (
      <option key={p.id} value={p.id}>
        {p.name} · {p.country}
      </option>
    );
  }
  return (
    <section className="impact-page" aria-labelledby="personal-title">
      <div className="directory-heading">
        <h1 id="personal-title" tabIndex={-1}>
          Am I affected?
        </h1>
        <p>
          See what a provider’s latest reports mean for you, or check an email
          address or password against public lists.
        </p>
      </div>
      <div className="directory-tools impact-picker">
        <label className="provider-field">
          Find a provider
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name"
          />
        </label>
        <label className="provider-field">
          Which provider do you use?
          <select
            disabled={!matches.length}
            value={place?.id || ""}
            onChange={(e) => {
              setSearch("");
              location.hash = "personal/" + e.target.value;
            }}
          >
            <option value="" disabled>
              {matches.length ? "Choose a provider" : "No matches"}
            </option>
            {saved.length > 0 && (
              <optgroup label="My places">{saved.map(option)}</optgroup>
            )}
            <optgroup label="Provider directory">
              {matches
                .filter((p) => !pins.includes(p.id))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map(option)}
            </optgroup>
          </select>
        </label>
        <p>
          {term
            ? matches.length
              ? matches.length +
                (matches.length === 1
                  ? " matching provider"
                  : " matching providers")
              : "No matching providers. Try another name."
            : providerId && !place
              ? "This provider is unavailable in your feed. Choose another to check its reports."
              : "Your choices stay in your browser. Clear Skies has no access to your accounts."}
        </p>
      </div>
      {place && row && (
        <ImpactGuide
          key={place.id}
          place={place}
          row={row}
          incidents={incidents}
          now={now}
        />
      )}
      <div className="account-checks">
        <section className="places-panel account-check">
          <h2>Check your email</h2>
          <p>
            Choose a service below and enter your address on its website. Clear
            Skies never receives your email.
          </p>
          <div className="email-check-links">
            <a
              href="https://haveibeenpwned.com/"
              target="_blank"
              rel="noreferrer"
            >
              Have I Been Pwned <Icon name="link" />
            </a>
            <a
              href="https://monitor.mozilla.org/"
              target="_blank"
              rel="noreferrer"
            >
              Mozilla Monitor <Icon name="link" />
            </a>
          </div>
        </section>
        <PasswordCheck />
      </div>
    </section>
  );
}
