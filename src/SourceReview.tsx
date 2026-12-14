import { useEffect, useState } from "react";
const endpoint = "/api/admin/source-suggestions";
const kinds = {
  challenge: "Link challenge",
  replace: "Replacement link",
  add: "Additional link",
  new: "New service source",
};
type Item = {
  id: number;
  kind: keyof typeof kinds;
  name: string;
  country: string;
  current_url: string;
  proposed_url: string;
  reason: string;
  created: number;
};
type Page = { items: Item[]; more: boolean };
export function SourceReview({ token }: { token: string }) {
  const [status, setStatus] = useState("pending"),
    [page, setPage] = useState(0),
    [data, setData] = useState<Page | null>(null),
    [version, reload] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    (async () => {
      const r = await fetch(endpoint + "?status=" + status + "&page=" + page, {
        headers: { Authorization: "Bearer " + token },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!r.ok) throw Error();
      const result: Page = await r.json();
      if (!controller.signal.aborted) {
        if (page && !result.items.length) setPage(page - 1);
        else setData(result);
      }
    })().catch(() => {
      if (!controller.signal.aborted)
        setError("Could not load suggestions. Refresh to try again.");
    });
    return () => controller.abort();
  }, [token, status, page, version]);
  async function decide(id: number, decision: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id, status: decision }),
      });
      if (r.status === 409) {
        setNotice("Another reviewer already decided this suggestion.");
      } else if (!r.ok) throw Error();
      else
        setNotice(
          decision === "accepted"
            ? "Suggestion accepted for integration."
            : "Suggestion declined.",
        );
      reload((v) => v + 1);
    } catch {
      setError("Could not save the review. Refresh to check its status.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="feedback-inbox">
      <h2>Update link suggestions</h2>
      <p>
        Accept a suggestion to queue a source change for integration. The live
        feed uses its configured sources until the change is connected and
        tested.
      </p>
      <div className="review-actions">
        <label>
          Suggestion status{" "}
          <select
            value={status}
            disabled={busy}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
              setNotice("");
            }}
          >
            {["pending", "accepted", "declined"].map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <button className="pin" onClick={() => reload((v) => v + 1)}>
          Refresh suggestions
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status">{notice}</p>
      {data ? (
        <>
          {!data.items.length && <p>No {status} suggestions.</p>}
          {data.items.map((i) => (
            <article key={i.id} className="places-panel review-entry">
              <h3>
                {i.name} · {i.country}
              </h3>
              <small>
                {kinds[i.kind]} · {new Date(i.created).toLocaleString()}
              </small>
              {[
                [i.current_url, "Current link"],
                [i.proposed_url, "Proposed link"],
              ].map(
                ([url, label]) =>
                  url && (
                    <p key={label}>
                      {label} ·{" "}
                      <a
                        className="source-address"
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {url}
                      </a>
                    </p>
                  ),
              )}
              {i.reason && <p>{i.reason}</p>}
              {i.kind === "new" && (
                <small>
                  The provider request has a separate decision in the provider
                  queue.
                </small>
              )}
              {status === "pending" && (
                <div className="review-actions">
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => decide(i.id, "accepted")}
                  >
                    Accept for integration
                  </button>
                  <button
                    className="pin"
                    disabled={busy}
                    onClick={() => decide(i.id, "declined")}
                  >
                    Decline suggestion
                  </button>
                </div>
              )}
            </article>
          ))}
          {(page > 0 || data.more) && (
            <nav className="review-actions" aria-label="Suggestion pages">
              <button
                disabled={!page || busy}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>Page {page + 1}</span>
              <button
                disabled={!data.more || busy}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      ) : (
        !error && <p>Loading suggestions…</p>
      )}
    </section>
  );
}
