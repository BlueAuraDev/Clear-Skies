import { useEffect, useState } from "react";
import { placeLabel } from "./watchlist";
import type { Place, Row } from "./types";
import { sourceState } from "./source-clarity";

type Registered = { id: string; name: string; owners: string[]; role: string };
type Result = {
  sourceId: string;
  outcome: "read" | "unavailable" | "refused";
  at: string;
  category: string | null;
  retryAt?: string;
  overrideUsed: boolean;
};

const explain: Record<string, string> = {
  publisherPaused: "The publisher has asked us to wait.",
  checkLimit:
    "Wait a minute between checks of a source. The combined limit is 12 per rolling hour.",
  collectorBusy: "Another collection is running. Try again after it finishes.",
  notEligible: "This source is not eligible for a check.",
  publicationFailed: "The new forecast could not be verified.",
  collectionFailed: "The collector could not complete the check.",
  rateLimited: "The publisher is limiting requests.",
  accessDenied: "The publisher denied the request.",
  notFound: "The source page could not be found.",
  upstream: "The publisher returned a server error.",
  timeout: "The publisher took too long to respond.",
  parseOrShape: "The response could not be verified.",
};

const date = (stamp: string) => (
  <time dateTime={stamp}>
    {new Date(stamp).toLocaleString("en-GB", {
      dateStyle: "medium",
      timeStyle: "long",
    })}
  </time>
);
const normalise = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function AdminSourceCheck({
  places,
  rows,
  token,
  onChecked,
}: {
  places: Place[];
  rows: Map<string, Row>;
  token: string;
  onChecked: () => void;
}) {
  const [sources, setSources] = useState<Registered[]>();
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState("");
  const [override, setOverride] = useState("");
  const [results, setResults] = useState<Record<string, Result>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/sources", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.sources)) throw Error();
        if (!controller.signal.aborted) setSources(data.sources);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "The source list could not be loaded. Refresh the queue or sign in again.",
          );
      });
    return () => controller.abort();
  }, [token]);

  async function check(id: string) {
    if (busy) return;
    setBusy(id);
    setError("");
    setOverride("");
    setResults((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    try {
      const response = await fetch("/api/admin/sources/check", {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sourceId: id,
          ...(override === id ? { override: true } : {}),
        }),
      });
      if (response.status === 401 || response.status === 403) {
        setError("Check refused. Sign in again with the admin key.");
        return;
      }
      const data = await response.json();
      const result: Result = data.results?.[0];
      if (
        result?.sourceId !== id ||
        !["read", "unavailable", "refused"].includes(result.outcome)
      )
        throw Error();
      setResults((old) => ({ ...old, [id]: result }));
      if (data.published) onChecked();
    } catch {
      setError(
        "Check outcome unknown. Review the management log before retrying.",
      );
    } finally {
      setBusy("");
    }
  }

  const term = normalise(query);
  const selected = places.find((p) => p.id === provider);
  const matches = term
    ? places.filter((p) =>
        normalise(placeLabel(p) + " " + p.name + " " + p.id).includes(term),
      )
    : [];
  const registered =
    sources?.filter((s) =>
      selected ? s.owners.includes(selected.id) : s.id === query.trim(),
    ) || [];
  const row = rows.get(provider);
  return (
    <section className="source-check" aria-labelledby="source-check-title">
      <h3 id="source-check-title">Provider report</h3>
      <p>
        Recheck one registered source. Each check updates the forecast and is
        recorded in the management log.
      </p>
      <label>
        Find a provider or enter a source ID
        <input
          type="search"
          value={query}
          disabled={!!busy || !sources}
          placeholder="Try TfL or tfl-service"
          onChange={(e) => {
            setQuery(e.target.value);
            setProvider("");
            setOverride("");
            setError("");
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {!sources && !error && <p>Loading verified sources…</p>}
      {!selected && term && !registered.length && (
        <div className="source-matches">
          {matches.slice(0, 8).map((p) => (
            <button
              key={p.id}
              className="pin"
              type="button"
              onClick={() => setProvider(p.id)}
            >
              {placeLabel(p)} · {p.country}
            </button>
          ))}
          {!matches.length && <p>No matching provider or registered source.</p>}
          {matches.length > 8 && <p>Type more to narrow these results.</p>}
        </div>
      )}
      {selected && (
        <>
          <h4>
            {placeLabel(selected)} · {selected.country}
          </h4>
          <button
            className="text-button"
            type="button"
            disabled={!!busy}
            onClick={() => {
              setProvider("");
              setOverride("");
            }}
          >
            Change provider
          </button>
          {!registered.length && (
            <p>No verified source registered directly to this provider.</p>
          )}
        </>
      )}
      {registered.map((source) => {
        const status = row?.sources.find((s) => s.name === source.name);
        const result = results[source.id];
        const paused = result?.category === "publisherPaused";
        return (
          <article
            key={source.id}
            className="source-action"
            aria-label={source.name}
          >
            <strong>{source.name}</strong>
            <p>
              {source.role === "service"
                ? "Service source"
                : source.role === "fallback"
                  ? "News search"
                  : "Publisher"}{" "}
              · {source.id}
            </p>
            {status && (
              <p>
                Forecast source state · {sourceState(status).replace("_", " ")}
                {status.attemptedAt && (
                  <>
                    <br />
                    Last attempt · {date(status.attemptedAt)}
                  </>
                )}
                {status.checkedAt && (
                  <>
                    <br />
                    Last successful read · {date(status.checkedAt)}
                  </>
                )}
              </p>
            )}
            <div role="status">
              {busy === source.id
                ? "Checking…"
                : result && (
                    <>
                      <strong>
                        {
                          {
                            read: "Read",
                            unavailable: "Unavailable",
                            refused: "Refused",
                          }[result.outcome]
                        }
                      </strong>{" "}
                      · {date(result.at)}
                      {result.category && (
                        <p>
                          {explain[result.category]} ({result.category})
                        </p>
                      )}
                      {paused && result.retryAt && (
                        <p>Paused until {date(result.retryAt)}.</p>
                      )}
                      {result.overrideUsed && (
                        <p>Publisher pause override recorded.</p>
                      )}
                    </>
                  )}
            </div>
            {paused && (
              <label>
                <input
                  type="checkbox"
                  checked={override === source.id}
                  onChange={(e) =>
                    setOverride(e.target.checked ? source.id : "")
                  }
                />
                Override this publisher pause once and record it
              </label>
            )}
            <button
              className="primary"
              type="button"
              disabled={!!busy}
              onClick={() => check(source.id)}
            >
              {override === source.id ? "Check now with override" : "Check now"}
            </button>
          </article>
        );
      })}
    </section>
  );
}
