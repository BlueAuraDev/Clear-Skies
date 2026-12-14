import { useState } from "react";
import type { Place } from "./types";

const regions = {
  GB: "United Kingdom",
  ZA: "South Africa",
  AU: "Australia",
  WW: "Worldwide",
};
export const hiddenPreference = "clear-skies.hidden-providers";
export function readHidden(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(hiddenPreference) || "[]");
    return Array.isArray(v) ? v.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
export function saveHidden(ids: string[]) {
  localStorage.setItem(hiddenPreference, JSON.stringify(ids));
}

export function FeedSettings({
  places,
  hidden,
  toggle,
  pins,
  togglePin,
}: {
  places: Place[];
  hidden: string[];
  toggle: (id: string) => void;
  pins: string[];
  togglePin: (id: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [name, setName] = useState(""),
    [country, setCountry] = useState(""),
    [website, setWebsite] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const search = query.trim().toLowerCase();
  const matches = places.filter((p) =>
    search
      ? [p.name, ...p.news_aliases].some((n) =>
          n.toLowerCase().includes(search),
        )
      : hidden.includes(p.id),
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setResult("");
    setBusy(true);
    try {
      const res = await fetch("/api/provider-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, country, website }),
      });
      if (res.status === 429) {
        setResult("Several requests arrived at once. Try again in a minute.");
        return;
      }
      if (!res.ok) throw Error();
      setResult("Request received for " + name.trim() + ".");
      setName("");
      setWebsite("");
      setCountry("");
    } catch {
      setResult(
        "Could not confirm your request. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2 id="dialog-title">Manage providers</h2>
      <p>
        Your pins and hidden providers are saved on this device. Search to add a
        provider to My places, hide it, or restore it.
      </p>
      <label className="provider-field">
        Find a provider to hide or restore
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Provider name"
        />
      </label>
      {!search && pins.length > 0 && (
        <section>
          <h3>My places</h3>
          <ul className="provider-choices">
            {places
              .filter((p) => pins.includes(p.id) && !hidden.includes(p.id))
              .map((p) => (
                <li key={p.id}>
                  <a className="out" href={"#place/" + p.id}>
                    {p.name} · {p.country}
                  </a>
                  <button
                    className="pin"
                    onClick={() => togglePin(p.id)}
                    aria-label={"Unpin " + p.name}
                  >
                    Unpin
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
      <h3>{search ? "Matching providers" : "Hidden providers"}</h3>
      {!matches.length && (
        <p>
          {search ? "No matching providers." : "All providers are visible."}
        </p>
      )}
      <ul className="provider-choices">
        {matches.slice(0, 50).map((p) => {
          const isHidden = hidden.includes(p.id);
          return (
            <li key={p.id}>
              <span>
                {p.name} <small>· {p.country}</small>
              </span>
              {!isHidden && (
                <button
                  className="pin"
                  aria-pressed={pins.includes(p.id)}
                  aria-label={
                    (pins.includes(p.id) ? "Unpin " : "Pin ") +
                    p.name +
                    " · " +
                    p.country
                  }
                  onClick={() => togglePin(p.id)}
                >
                  {pins.includes(p.id) ? "Unpin" : "Pin"}
                </button>
              )}
              <button
                className="pin"
                aria-label={
                  (isHidden ? "Restore " : "Hide ") + p.name + " · " + p.country
                }
                onClick={() => {
                  toggle(p.id);
                  setNotice(
                    p.name +
                      (isHidden
                        ? " restored to your feed."
                        : " hidden from your feed."),
                  );
                }}
              >
                {isHidden ? "Restore" : "Hide"}
              </button>
            </li>
          );
        })}
      </ul>
      {matches.length > 50 && (
        <small>
          Showing 50 of {matches.length}. Search by name to narrow the list.
        </small>
      )}
      <p role="status">{notice}</p>
      <section>
        <h3>Request a new provider</h3>
        {location.protocol === "file:" ? (
          <p>
            Open the hosted or locally running app to submit a provider request.
          </p>
        ) : (
          <form className="provider-request" onSubmit={submit}>
            <label>
              Provider name
              <input
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Country or coverage
              <select
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                <option value="">Select coverage</option>
                {Object.entries(regions).map(([code, n]) => (
                  <option key={code} value={code}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Official website (optional)
              <input
                type="url"
                maxLength={500}
                pattern="https?://.+"
                placeholder="https://"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
            <small>
              This sends the provider name, coverage area and any website you
              enter to the review team.
            </small>
            <button
              className="primary"
              disabled={busy || !name.trim() || !country}
            >
              {busy ? "Submitting…" : "Submit provider request"}
            </button>
            <p role="status">{result}</p>
          </form>
        )}
      </section>
    </>
  );
}
