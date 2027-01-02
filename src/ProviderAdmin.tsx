import { SupportInbox } from "./Support";
import { OperationsLog } from "./OperationsLog";
import { SourceReview } from "./SourceReview";
import { FeedbackInbox } from "./FeedbackInbox";
import { useEffect, useState } from "react";
import countries from "../shared/countries.json";
import sectors from "../shared/sectors.json";

type Status = "pending" | "approved" | "declined";
type Entry = {
  name: string;
  country: string;
  website: string;
  created: number;
  reviewed: number | null;
  suggestedLinks?: string[];
  publishedWebsite: string | null;
  sector: string | null;
  provider_id: string | null;
};
type Page = { requests: Entry[]; more: boolean };
const endpoint = "/api/admin/provider-requests";
const coverage = (code: string) =>
  countries.find((c) => c.code === code)?.name || "Worldwide";
const reviewDate = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
const date = (value: number) => reviewDate.format(value);

function Review({
  item,
  status,
  decide,
  busy,
}: {
  item: Entry;
  status: Status;
  busy: boolean;
  decide: (
    item: Entry,
    decision: Status,
    sector: string,
    website: string,
  ) => void;
}) {
  const [sector, setSector] = useState(""),
    [website, setWebsite] = useState(item.website);
  return (
    <article className="review-entry">
      <div className="review-heading">
        <h3>{item.name}</h3>
        <span className={"review-status " + status}>{status}</span>
      </div>
      <p className="review-meta">
        {coverage(item.country)} · Requested {date(item.created)}
      </p>
      {item.website && (
        <p>
          Submitted website ·{" "}
          <a href={item.website} target="_blank" rel="noreferrer">
            {item.website}
          </a>
        </p>
      )}
      {!!item.suggestedLinks?.length && (
        <div>
          <strong>Suggested update links</strong>
          <ul>
            {item.suggestedLinks.map((url) => (
              <li key={url}>
                <a
                  className="source-address"
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {url}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {status === "pending" ? (
        <form
          className="provider-request"
          onSubmit={(e) => {
            e.preventDefault();
            decide(item, "approved", sector, website.trim());
          }}
        >
          <label>
            Feed sector
            <select
              value={sector}
              required
              onChange={(e) => setSector(e.target.value)}
            >
              <option value="">Choose sector</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Website to publish (optional)
            <input
              type="url"
              pattern="https?://.+"
              maxLength={500}
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </label>
          <div className="review-actions">
            <button className="primary" disabled={busy || !sector}>
              Approve and add to feed
            </button>
            <button
              type="button"
              className="pin"
              disabled={busy}
              onClick={() => decide(item, "declined", "", "")}
            >
              Decline
            </button>
          </div>
        </form>
      ) : (
        <p>
          {item.reviewed && "Reviewed " + date(item.reviewed)}
          {item.sector &&
            " · " +
              (sectors.find((s) => s.id === item.sector)?.name || item.sector)}
          {item.publishedWebsite && (
            <>
              {" "}
              ·{" "}
              <a href={item.publishedWebsite} rel="noreferrer" target="_blank">
                Published website
              </a>
            </>
          )}
        </p>
      )}
    </article>
  );
}

export function ProviderAdmin({
  onPublish,
  coveragePanel,
}: {
  onPublish: () => void;
  coveragePanel: (token: string) => React.ReactNode;
}) {
  const [showSupport, setShowSupport] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [draft, setDraft] = useState(""),
    [token, setToken] = useState(""),
    [status, setStatus] = useState<Status>("pending"),
    [page, setPage] = useState(0),
    [version, reload] = useState(0),
    [data, setData] = useState<Page | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setData(null);
    setError("");
    (async () => {
      const res = await fetch(
        endpoint + "?status=" + status + "&page=" + page,
        {
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
          signal: controller.signal,
        },
      );
      if (!res.ok) {
        if (
          !controller.signal.aborted &&
          (res.status === 401 || res.status === 503)
        )
          setToken("");
        throw Error(
          res.status === 401
            ? "The admin key was not accepted."
            : res.status === 503
              ? "Set CLEAR_SKIES_ADMIN_TOKEN on the server to enable review."
              : "Could not load requests. Try again.",
        );
      }
      const result: Page = await res.json();
      if (!controller.signal.aborted) {
        if (page > 0 && !result.requests.length) setPage(page - 1);
        else setData(result);
      }
    })().catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [token, status, page, version]);
  async function decide(
    item: Entry,
    decision: Status,
    sector: string,
    website: string,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: item.name,
          country: item.country,
          decision,
          sector,
          website,
        }),
      });
      if (!res.ok) {
        if (res.status === 409) {
          setNotice("Another reviewer already decided this request.");
          reload((n) => n + 1);
          return;
        }
        if (res.status === 401) setToken("");
        throw Error(
          (await res.json()).error ||
            "Could not save the decision. Refresh the queue and try again.",
        );
      }
      setNotice(
        item.name +
          (decision === "approved" ? " is in the feed." : " was declined."),
      );
      if (decision === "approved") onPublish();
      reload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the decision.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="provider-admin" aria-labelledby="admin-title">
      <div className="directory-heading">
        <h1 id="admin-title" tabIndex={-1}>
          Provider admin
        </h1>
        <p>Review requests to add providers to the Clear Skies feed.</p>
      </div>
      {error && (
        <p className="queue-error" role="alert">
          {error}
        </p>
      )}
      {!token ? (
        <form
          className="directory-tools admin-signin"
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            setToken(draft.trim());
            setDraft("");
          }}
        >
          <label>
            Admin key
            <input
              type="password"
              autoComplete="current-password"
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button className="primary" disabled={!draft.trim()}>
            Open review queue
          </button>
        </form>
      ) : (
        <>
          <div className="directory-tools queue-controls">
            <label>
              Request status{" "}
              <select
                value={status}
                disabled={busy}
                onChange={(e) => {
                  setStatus(e.target.value as Status);
                  setPage(0);
                  setNotice("");
                  setData(null);
                }}
              >
                {(["pending", "approved", "declined"] as const).map((s) => (
                  <option key={s} value={s}>
                    {s[0].toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="pin"
              disabled={busy}
              onClick={() => reload((n) => n + 1)}
            >
              Refresh queue
            </button>
            <button
              className="pin"
              disabled={busy}
              onClick={() => {
                setToken("");
                setData(null);
                setNotice("");
                setError("");
                setShowFeedback(false);
                setShowSources(false);
                setShowLog(false);
                setShowSupport(false);
                setStatus("pending");
                setPage(0);
              }}
            >
              Sign out
            </button>
          </div>
          {data && coveragePanel(token)}
          {data && (
            <div className="admin-feedback">
              <button
                className="pin"
                aria-expanded={showSupport}
                onClick={() => setShowSupport(!showSupport)}
              >
                {showSupport ? "Close support inbox" : "Open support inbox"}
              </button>
              {showSupport && <SupportInbox token={token} />}
              <button
                className="pin"
                aria-expanded={showLog}
                onClick={() => setShowLog(!showLog)}
              >
                {showLog ? "Close management log" : "Open management log"}
              </button>
              {showLog && <OperationsLog token={token} />}
              <button
                className="pin"
                aria-expanded={showSources}
                onClick={() => setShowSources(!showSources)}
              >
                {showSources
                  ? "Close update link suggestions"
                  : "Review update link suggestions"}
              </button>
              {showSources && <SourceReview token={token} />}
              <button
                className="pin"
                aria-expanded={showFeedback}
                onClick={() => setShowFeedback(!showFeedback)}
              >
                {showFeedback ? "Close feedback inbox" : "Open feedback inbox"}
              </button>
              {showFeedback && <FeedbackInbox token={token} />}
            </div>
          )}
          <p className="queue-notice" role="status">
            {notice}
          </p>
          <div className="queue-heading">
            <h2>{status[0].toUpperCase() + status.slice(1)} requests</h2>
            {data && data.requests.length > 0 && (
              <span>
                Page {page + 1} · {data.requests.length} on this page
              </span>
            )}
          </div>
          {status === "pending" && (
            <p className="queue-help">
              Approval publishes the provider for community reporting. Existing
              listings keep their current sources.
            </p>
          )}
          {data ? (
            <>
              {!data.requests.length && (
                <p className="places-panel queue-empty" role="status">
                  No {status} requests.
                </p>
              )}
              <div className="review-list">
                {data.requests.map((item) => (
                  <Review
                    key={JSON.stringify([item.name, item.country])}
                    item={item}
                    status={status}
                    busy={busy}
                    decide={decide}
                  />
                ))}
              </div>
              {(page > 0 || data.more) && (
                <nav
                  className="review-actions queue-pages"
                  aria-label="Request pages"
                >
                  <button
                    className="pin"
                    disabled={busy || page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous page
                  </button>
                  <span>Page {page + 1}</span>
                  <button
                    className="pin"
                    disabled={busy || !data.more}
                    onClick={() => setPage(page + 1)}
                  >
                    Next page
                  </button>
                </nav>
              )}
            </>
          ) : (
            !error && <p role="status">Loading requests…</p>
          )}
        </>
      )}
    </section>
  );
}
