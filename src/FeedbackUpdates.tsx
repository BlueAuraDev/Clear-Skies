import { useEffect, useState } from "react";
const storageKey = "clear-skies.feedback-receipts";
const valid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export const feedbackLabels = {
  received: "Received",
  reviewing: "In review",
  implemented: "Implemented",
  declined: "Not planned",
};
type Update = {
  id: string;
  status: keyof typeof feedbackLabels;
  reply: string;
  updated: number;
};
function saved(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(ids)
      ? ids.filter((v) => typeof v === "string" && valid.test(v))
      : [];
  } catch {
    return [];
  }
}
export function FeedbackUpdates({ receipt }: { receipt: string }) {
  const [ids, setIds] = useState(saved),
    [lookup, setLookup] = useState(""),
    [items, setItems] = useState<Update[]>([]),
    [error, setError] = useState(""),
    [version, refresh] = useState(0);
  function remember(id: string) {
    setIds((old) => {
      const next = [id, ...old.filter((i) => i !== id)].slice(0, 25);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }
  useEffect(() => {
    if (receipt) remember(receipt);
  }, [receipt]);
  useEffect(() => {
    if (!ids.length) return;
    const c = new AbortController();
    async function check() {
      try {
        const r = await fetch("/api/feedback/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }),
          signal: c.signal,
          cache: "no-store",
        });
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!c.signal.aborted) {
          setItems(data.items);
          setError(
            data.items.length < ids.length
              ? "A reference could not be found. Check it and try again."
              : "",
          );
        }
      } catch {
        if (!c.signal.aborted)
          setError("Updates could not be refreshed. Please try again.");
      }
    }
    void check();
    const focus = () => void check();
    window.addEventListener("focus", focus);
    const tick = setInterval(() => {
      if (!document.hidden) void check();
    }, 60000);
    return () => {
      c.abort();
      clearInterval(tick);
      window.removeEventListener("focus", focus);
    };
  }, [ids, version]);
  return (
    <section className="places-panel">
      <h2>Your feedback updates</h2>
      {items.map((i) => (
        <article key={i.id} className="feedback-item">
          <h3>{feedbackLabels[i.status]}</h3>
          <small>
            {new Date(i.updated).toLocaleString()} · Reference {i.id}
          </small>
          <p>
            {i.reply ||
              "Thanks for letting us know. Your feedback is in the team’s inbox."}
          </p>
          {["implemented", "declined"].includes(i.status) && (
            <p>Thank you for helping improve Clear Skies.</p>
          )}
        </article>
      ))}
      {error && <p role="status">{error}</p>}
      {ids.length > 0 && (
        <button className="pin" onClick={() => refresh((v) => v + 1)}>
          Refresh updates
        </button>
      )}
      <details>
        <summary>Look up a feedback reference</summary>
        <form
          className="provider-request"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid.test(lookup.trim())) {
              remember(lookup.trim());
              setLookup("");
            } else setError("Enter the full reference from your receipt.");
          }}
        >
          <label>
            Feedback reference
            <input
              value={lookup}
              onChange={(e) => setLookup(e.target.value)}
              required
              maxLength={36}
            />
          </label>
          <button className="pin">Find update</button>
        </form>
      </details>
    </section>
  );
}
