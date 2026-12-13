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
  publishedWebsite: string | null;
  sector: string | null;
  provider_id: string | null;
};
type Page = { requests: Entry[]; more: boolean };
const endpoint = "/api/admin/provider-requests";
const coverage = (code: string) =>
  countries.find((c) => c.code === code)?.name || "Worldwide";
const date = (value: number) => new Date(value).toLocaleString();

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
      <h3>{item.name}</h3>
      <p>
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
          {status === "approved" ? "Approved" : "Declined"}{" "}
          {item.reviewed && date(item.reviewed)}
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

export function ProviderAdmin({ onPublish }: { onPublish: () => void }) {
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
    <section className="provider-admin">
      <h1 id="admin-title" tabIndex={-1}>
        Provider request review
      </h1>
      {!token ? (
        <form
          className="provider-request"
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
          <div className="review-actions">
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
                setStatus("pending");
                setPage(0);
              }}
            >
              Sign out
            </button>
          </div>
          {status === "pending" && (
            <p>
              Approval publishes the provider for community reporting. Existing
              listings keep their current sources.
            </p>
          )}
          {data ? (
            <>
              {!data.requests.length && <p>No {status} requests.</p>}
              {data.requests.map((item) => (
                <Review
                  key={JSON.stringify([item.name, item.country])}
                  item={item}
                  status={status}
                  busy={busy}
                  decide={decide}
                />
              ))}
              {(page > 0 || data.more) && (
                <div className="review-actions">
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
                </div>
              )}
            </>
          ) : (
            !error && <p>Loading requests…</p>
          )}
        </>
      )}
      <p role="status">{notice}</p>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
