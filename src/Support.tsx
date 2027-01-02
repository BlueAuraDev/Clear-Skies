import { useEffect, useRef, useState } from "react";
const endpoint = "/api/support",
  adminEndpoint = "/api/admin/support";
const statuses = {
  open: "Open",
  answered: "Answered",
  implemented: "Implemented",
  not_planned: "Not planned",
};
type Status = keyof typeof statuses;
type Availability = {
  state: "available" | "limited" | "unconfirmed";
  resetAt: number | null;
  reviewAt: number;
};
function QueueNotice({ value }: { value: Availability }) {
  const date = (ms: number) =>
    new Date(ms).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZoneName: undefined,
    });
  const overdue = Date.now() >= value.reviewAt;
  return (
    <aside
      className="places-panel"
      aria-label="Support queue update"
      aria-live="polite"
    >
      <strong>
        {value.state === "limited"
          ? "Automated replies are paused"
          : "Your message is in the support queue"}
      </strong>
      <p>
        {value.state === "limited"
          ? value.resetAt
            ? (Date.now() < value.resetAt
                ? "The provider expects reply capacity to return on "
                : "The provider’s last refill estimate was ") +
              date(value.resetAt) +
              "."
            : "The provider hasn’t confirmed a refill time yet."
          : value.state === "unconfirmed"
            ? "Automated reply availability hasn’t been confirmed."
            : "Thanks for giving us time to check your message."}{" "}
        {overdue
          ? "The queue review scheduled for " +
            date(value.reviewAt) +
            " is overdue. Your message is still saved."
          : "Your message is due for review on " + date(value.reviewAt) + "."}
      </p>
      If you have a separate bug or improvement to report, <a href="#feedback">send feedback</a>. You only need to send this message once.
    </aside>
  );
}
type Message = {
  seq: number;
  author: string;
  body: string;
  status: Status;
  created: number;
};
type Ticket = { id: string; key: string; topic: string; date: number };
const storeKey = "clear-skies.support.v1";
function saved(): Ticket[] {
  try {
    const a = JSON.parse(localStorage.getItem(storeKey) || "[]");
    return Array.isArray(a)
      ? a.filter((i) => typeof i?.id === "string" && typeof i.key === "string")
      : [];
  } catch {
    return [];
  }
}
function href(id: string, key: string) {
  return "#support/" + id + "/" + key;
}
async function post(
  path: string,
  body: unknown,
  token?: string,
  signal?: AbortSignal,
) {
  const r = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Several messages arrived at once. Try again in a minute."
        : r.status === 404
          ? "This conversation could not be found. Check your private link."
          : "Could not confirm the request. Please try again.",
    );
  return r.json();
}
function Conversation({
  id,
  accessKey,
  token,
  onReply,
}: {
  id: string;
  accessKey?: string;
  token?: string;
  onReply?: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]),
    [availability, setAvailability] = useState<Availability | null>(null),
    [body, setBody] = useState(""),
    [status, setStatus] = useState<Status>("open"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [v, refresh] = useState(0);
  const last = useRef(0),
    submission = useRef("");
  useEffect(() => {
    const c = new AbortController();
    let loading = false;
    async function read() {
      if (loading) return;
      loading = true;
      try {
        let more;
        do {
          let result;
          if (token) {
            const r = await fetch(
              adminEndpoint + "?id=" + id + "&after=" + last.current,
              {
                headers: { Authorization: "Bearer " + token },
                cache: "no-store",
                signal: c.signal,
              },
            );
            if (!r.ok) throw Error("Could not load messages.");
            result = await r.json();
          } else
            result = await post(
              endpoint,
              { id, key: accessKey, action: "read", after: last.current },
              undefined,
              c.signal,
            );
          if (c.signal.aborted) return;
          setAvailability(result.availability);
          const batch: Message[] = result.messages;
          if (batch.length) {
            last.current = batch[batch.length - 1].seq;
            setMessages((old) => [...old, ...batch]);
          }
          more = result.more && batch.length > 0;
        } while (more);
        setError("");
      } catch (e) {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Could not load messages.");
      } finally {
        loading = false;
      }
    }
    void read();
    const tick = setInterval(() => {
      if (!document.hidden) void read();
    }, 30000);
    const focus = () => void read();
    window.addEventListener("focus", focus);
    return () => {
      c.abort();
      clearInterval(tick);
      window.removeEventListener("focus", focus);
    };
  }, [id, token, accessKey, v]);
  const latest = messages.at(-1);
  return (
    <section className="places-panel support-conversation">
      <h2>Conversation</h2>
      {latest && <p>Status · {statuses[latest.status]}</p>}
      <ol className="support-messages" aria-live="polite">
        {messages.map((m) => (
          <li key={m.seq}>
            <strong>
              {m.author === "Skye"
                ? "Skye · Clear Skies support"
                : m.author === "Contributor" && !token
                  ? "You"
                  : m.author}
            </strong>{" "}
            <small>{new Date(m.created).toLocaleString()}</small>
            <p>{m.body}</p>
            {(m.author === "Team" || m.author === "Skye") &&
              m.status !== "open" && (
                <small>
                  {statuses[m.status]} · Thank you for contributing to Clear
                  Skies.
                </small>
              )}
          </li>
        ))}
      </ol>
      {!token && availability && <QueueNotice value={availability} />}
      {error && (
        <p role="alert">
          {error} <a href="#feedback">Use the feedback form</a>
        </p>
      )}
      <button className="pin" onClick={() => refresh((n) => n + 1)}>
        Refresh conversation
      </button>
      <form
        className="provider-request"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !body.trim()) return;
          setBusy(true);
          setError("");
          submission.current ||= crypto.randomUUID();
          try {
            await post(
              token ? adminEndpoint : endpoint,
              {
                id,
                key: accessKey,
                action: "send",
                clientId: submission.current,
                body: body.trim(),
                status,
              },
              token,
            );
            submission.current = "";
            setBody("");
            refresh((n) => n + 1);
            onReply?.();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not send.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {token && (
          <label>
            Conversation outcome
            <select
              disabled={busy}
              value={status}
              onChange={(e) => {
                submission.current = "";
                setStatus(e.target.value as Status);
              }}
            >
              {Object.entries(statuses).map(([s, label]) => (
                <option key={s} value={s}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {token ? "Reply to user" : "Your follow-up"}
          <textarea
            disabled={busy}
            required
            rows={3}
            maxLength={1500}
            value={body}
            onChange={(e) => {
              submission.current = "";
              setBody(e.target.value);
            }}
          />
        </label>
        <button className="primary" disabled={busy || !body.trim()}>
          Send message
        </button>
      </form>
    </section>
  );
}
export function Support({ route }: { route: string }) {
  const [, id, key] = route.split("/");
  const [body, setBody] = useState(""),
    [topic, setTopic] = useState("question"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const attempt = useRef<Ticket | null>(null);
  return (
    <section className="feedback-page" aria-labelledby="support-title">
      <div className="directory-heading">
        <h1 id="support-title" tabIndex={-1}>
          Ask support
        </h1>
        <p>
          Ask a question, clarify an update or get help using Clear Skies. This is a private conversation you can return to and continue. Messages are queued for review; replies may take time. For an emergency, contact local emergency services directly.
        </p>
        <p><a href="#help">All help options</a> · <a href="#feedback">Report a bug or suggest an improvement</a></p>
      </div>
      {id && key ? (
        <>
          <a href="#support">All support chats</a>
          <p>
            Save this private link to return from another device. Anyone with
            the link can read and reply to this conversation.
          </p>
          <a className="out" href={href(id, key)}>
            Private conversation link
          </a>
          <Conversation key={id + key} id={id} accessKey={key} />
        </>
      ) : (
        <>
          <form
            className="places-panel provider-request"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !body.trim()) return;
              setBusy(true);
              setError("");
              const t = (attempt.current ||= {
                id: crypto.randomUUID(),
                key: crypto.randomUUID(),
                date: Date.now(),
                topic,
              });
              try {
                await post(endpoint, { ...t, action: "start", body });
                try {
                  localStorage.setItem(
                    storeKey,
                    JSON.stringify([
                      t,
                      ...saved().filter((i) => i.id !== t.id),
                    ]),
                  );
                } catch {}
                attempt.current = null;
                setBody("");
                location.hash = href(t.id, t.key);
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not start the chat.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <h2>Start a support chat</h2>
            <label>
              Topic
              <select
                disabled={busy}
                value={topic}
                onChange={(e) => {
                  attempt.current = null;
                  setTopic(e.target.value);
                }}
              >
                <option value="question">Question</option>
                <option value="issue">Help using the app</option>
              </select>
            </label>
            <label>
              Your message
              <textarea
                required
                disabled={busy}
                rows={4}
                maxLength={1500}
                value={body}
                onChange={(e) => {
                  attempt.current = null;
                  setBody(e.target.value);
                }}
              />
            </label>
            {error && (
              <p role="alert">
                {error} <a href="#feedback">Use the feedback form</a>
              </p>
            )}
            <button className="primary" disabled={busy || !body.trim()}>
              Start chat
            </button>
          </form>
          {saved().length > 0 && (
            <section className="places-panel">
              <h2>Your support chats</h2>
              <ul>
                {saved().map((t) => (
                  <li key={t.id}>
                    <a href={href(t.id, t.key)}>
                      {t.topic === "issue" ? "Issue" : "Question"} ·{" "}
                      {new Date(t.date).toLocaleString()}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
type Summary = {
  id: string;
  topic: string;
  opening: string;
  status: Status;
  updated: number;
  waiting: number;
};
export function SupportInbox({ token }: { token: string }) {
  const [items, setItems] = useState<Summary[]>([]),
    [selected, setSelected] = useState(""),
    [v, refresh] = useState(0),
    [page, setPage] = useState(0),
    [more, setMore] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    fetch(adminEndpoint + "?page=" + page, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: c.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!c.signal.aborted) {
          setItems(data.items);
          setMore(data.more);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) {
          setError("The support inbox could not be refreshed.");
          setLoading(false);
        }
      });
    return () => c.abort();
  }, [token, v, page]);
  return (
    <section className="feedback-inbox">
      <h2>Support inbox</h2>
      <button className="pin" onClick={() => refresh((n) => n + 1)}>
        Refresh support inbox
      </button>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p>Loading conversations…</p>
      ) : !error && !items.length ? (
        <p>No support chats yet.</p>
      ) : (
        items.map((i) => (
          <article className="places-panel" key={i.id}>
            <small>
              {i.topic === "question" ? "Question" : "Issue"} ·{" "}
              {i.waiting ? "Awaiting reply" : statuses[i.status]} ·{" "}
              {new Date(i.updated).toLocaleString()}
            </small>
            <p>{i.opening}</p>
            <button
              className="pin"
              onClick={() => setSelected(selected === i.id ? "" : i.id)}
            >
              {selected === i.id ? "Close conversation" : "Open conversation"}
            </button>
            {selected === i.id && (
              <Conversation
                key={i.id}
                id={i.id}
                token={token}
                onReply={() => refresh((n) => n + 1)}
              />
            )}
          </article>
        ))
      )}
      {(page > 0 || more) && (
        <nav className="review-actions">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button disabled={!more} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
