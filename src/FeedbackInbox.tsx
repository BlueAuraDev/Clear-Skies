import { feedbackLabels } from "./FeedbackUpdates";
import { useEffect, useState } from "react";
type Item = {
  id: string;
  created: number;
  category: string;
  message: string;
  image_count: number;
  status: keyof typeof feedbackLabels;
  revision: number;
  reply: string;
};
type Page = { items: Item[]; next: number | null };
const endpoint = "/api/admin/feedback";

function Screenshots({
  id,
  token,
  count,
}: {
  id: string;
  token: string;
  count: number;
}) {
  const [open, setOpen] = useState(false),
    [images, setImages] = useState<string[]>([]),
    [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    const c = new AbortController();
    setError(false);
    setImages([]);
    fetch(endpoint + "?id=" + id, {
      headers: { Authorization: "Bearer " + token },
      signal: c.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!c.signal.aborted) setImages(result.images);
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [open, id, token]);
  return (
    <div>
      <button
        className="pin"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide screenshots" : "View screenshots (" + count + ")"}
      </button>
      {open &&
        (error ? (
          <p role="alert">
            Could not load screenshots. Close and reopen to retry.
          </p>
        ) : !images.length ? (
          <p role="status">Loading screenshots…</p>
        ) : (
          images.map((src, i) => (
            <img
              className="feedback-full"
              key={i}
              src={src}
              alt={"Attached screenshot " + (i + 1)}
            />
          ))
        ))}
    </div>
  );
}
function ReplyForm({
  item,
  token,
  onSaved,
}: {
  item: Item;
  token: string;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState(
      item.status === "received" ? "reviewing" : item.status,
    ),
    [message, setMessage] = useState(item.reply),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <details>
      <summary>Reply to contributor · {feedbackLabels[item.status]}</summary>
      <form
        className="provider-request"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const r = await fetch(endpoint, {
              method: "POST",
              headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                id: item.id,
                status,
                message: message.trim(),
                revision: item.revision,
              }),
            });
            if (!r.ok)
              throw Error(
                r.status === 409
                  ? "This feedback changed. Refresh the inbox before replying."
                  : "Could not save the reply.",
              );
            onSaved();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save the reply.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Outcome
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            {(["reviewing", "implemented", "declined"] as const).map((s) => (
              <option key={s} value={s}>
                {feedbackLabels[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reply for the contributor
          <textarea
            required
            maxLength={1000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Explain what changed or why the team made this decision."
          />
        </label>
        <button className="primary" disabled={busy || !message.trim()}>
          Publish feedback update
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
export function FeedbackInbox({ token }: { token: string }) {
  const [page, setPage] = useState<Page | null>(null),
    [cursors, setCursors] = useState<number[]>([]),
    [error, setError] = useState(false),
    [version, setVersion] = useState(0);
  useEffect(() => {
    const c = new AbortController(),
      before = cursors.at(-1);
    setPage(null);
    setError(false);
    fetch(endpoint + (before ? "?before=" + before : ""), {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: c.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!c.signal.aborted) setPage(data);
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [token, cursors, version]);
  return (
    <section className="feedback-inbox">
      <div className="queue-heading">
        <h2>Feedback inbox</h2>
        <button
          className="pin"
          onClick={() => {
            setCursors([]);
            setVersion((n) => n + 1);
          }}
        >
          Refresh feedback
        </button>
      </div>
      {error ? (
        <p role="alert">Could not load feedback. Refresh to try again.</p>
      ) : !page ? (
        <p role="status">Loading feedback…</p>
      ) : (
        <>
          {!page.items.length && (
            <p className="places-panel">No feedback yet.</p>
          )}
          {page.items.map((item) => (
            <article className="places-panel feedback-item" key={item.id}>
              <h3>
                {item.category === "bug" ? "Bug or defect" : "Improvement"}
              </h3>
              <small>
                {new Date(item.created).toLocaleString()} · Reference {item.id}
              </small>
              <p>{item.message}</p>
              <ReplyForm
                item={item}
                token={token}
                onSaved={() => setVersion((n) => n + 1)}
              />
              {item.image_count > 0 && (
                <Screenshots
                  id={item.id}
                  token={token}
                  count={item.image_count}
                />
              )}
            </article>
          ))}
          {(cursors.length > 0 || page.next !== null) && (
            <nav className="review-actions" aria-label="Feedback pages">
              <button
                className="pin"
                disabled={!cursors.length}
                onClick={() => setCursors((c) => c.slice(0, -1))}
              >
                Previous page
              </button>
              <button
                className="pin"
                disabled={!page.next}
                onClick={() => {
                  if (page.next) setCursors([...cursors, page.next]);
                }}
              >
                Next page
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
