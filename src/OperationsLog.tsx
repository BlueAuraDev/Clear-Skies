import { useEffect, useState } from "react";
type Page = {
  items: {
    seq: number;
    created: number;
    actor: string;
    action: string;
    reference: string;
    detail: string;
  }[];
  next: number | null;
};
export function OperationsLog({ token }: { token: string }) {
  const [routine, setRoutine] = useState(false);
  const [data, setData] = useState<Page | null>(null),
    [cursors, setCursors] = useState<number[]>([]),
    [error, setError] = useState(false),
    [v, refresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setError(false);
    setData(null);
    fetch(
      "/api/admin/operations?view=" +
        (routine ? "all" : "management") +
        (cursors.length ? "&before=" + cursors.at(-1) : ""),
      {
        headers: { Authorization: "Bearer " + token },
        signal: c.signal,
        cache: "no-store",
      },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!c.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [token, cursors, v, routine]);
  return (
    <section className="feedback-inbox">
      <h2>Management log</h2>
      <div className="review-actions">
        <button
          className="pin"
          onClick={() => {
            setCursors([]);
            refresh((n) => n + 1);
          }}
        >
          Refresh log
        </button>
        <label>
          <input
            type="checkbox"
            checked={routine}
            onChange={(e) => {
              setRoutine(e.target.checked);
              setCursors([]);
            }}
          />{" "}
          Include routine checks
        </label>
        <a href="#feedback/management">Give management feedback</a>
      </div>
      {error ? (
        <p role="alert">The log could not be loaded.</p>
      ) : !data ? (
        <p>Loading log…</p>
      ) : (
        <>
          {!data.items.length && <p>No management actions recorded yet.</p>}
          {data.items.map((i) => (
            <article key={i.seq} className="places-panel feedback-item">
              <strong>{i.action}</strong>
              <p>{i.detail}</p>
              <small>
                {new Date(i.created).toLocaleString()} · {i.actor} ·{" "}
                {i.reference}
              </small>
            </article>
          ))}
          {(cursors.length > 0 || data.next !== null) && (
            <nav className="review-actions" aria-label="Management log pages">
              <button
                disabled={!cursors.length}
                onClick={() => setCursors((c) => c.slice(0, -1))}
              >
                Previous
              </button>
              <button
                disabled={!data.next}
                onClick={() => setCursors((c) => [...c, data.next!])}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
