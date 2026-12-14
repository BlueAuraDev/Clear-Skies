import { useEffect, useId, useState, useRef } from "react";
import policy from "../shared/community-report-policy.json";
import { clockText } from "./types";

type Category = keyof typeof policy.categories;
type Page = {
  activeCount: number;
  nextBefore: number | null;
  reports: {
    id: number;
    category: Category;
    created: number;
    active: boolean;
    activeUntil: number;
  }[];
};

function ReportFormAndHistory({
  id,
  timezone,
}: {
  id: string;
  timezone: string;
}) {
  const url = "/api/community-reports/" + encodeURIComponent(id);
  const inputId = useId();
  const [category, setCategory] = useState<Category | "">("");
  const [before, setBefore] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const submission = useRef("");
  useEffect(() => {
    let running = false;
    const controller = new AbortController();
    async function load() {
      if (running) return;
      running = true;
      try {
        const res = await fetch(
          url + (before === null ? "" : "?before=" + before),
          { signal: controller.signal, cache: "no-store" },
        );
        if (!res.ok) throw Error();
        const data: Page = await res.json();
        if (!controller.signal.aborted) {
          setPage(data);
          setLoadError(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setPage(null);
          setLoadError(true);
        }
      } finally {
        running = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 60000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [url, before, revision]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!category || busy) return;
    setBusy(true);
    setMessage("");
    try {
      submission.current ||= crypto.randomUUID();
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, submission: submission.current }),
      });
      if (res.status === 429) {
        setMessage("Several reports arrived at once. Try again in a minute.");
        return;
      }
      if (!res.ok) throw Error();
      submission.current = "";
      setCategory("");
      setMessage("Your self-report has been recorded.");
      setBefore(null);
      setRevision((n) => n + 1);
    } catch {
      setMessage(
        "Submission could not be confirmed. Check your connection and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  function changePage(next: number | null) {
    setPage(null);
    setLoadError(false);
    setBefore(next);
  }
  return (
    <div className="community-panel">
      <p>
        Self-reports are active for {policy.activeHours} hours and visible in
        history for {policy.historyDays} days from submission.
        Provider-confirmed incidents appear separately.
      </p>
      <form onSubmit={submit}>
        <label htmlFor={inputId}>What are you experiencing?</label>
        <select
          required
          id={inputId}
          value={category}
          disabled={busy}
          onChange={(e) => {
            submission.current = "";
            setCategory(e.target.value as Category);
            setMessage("");
          }}
        >
          <option value="">Choose a problem</option>
          {Object.entries(policy.categories).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <small>
          Submitting sends the provider, issue category and a random submission
          ID to Clear Skies. The category and report time appear in community
          history.
        </small>
        <button className="primary" disabled={!category || busy}>
          {busy ? "Submitting…" : "Submit self-report"}
        </button>
      </form>
      <p role="status">{message}</p>
      <h3>Community report history</h3>
      {loadError ? (
        <p>
          Report history is unavailable.{" "}
          <button
            className="text-button"
            onClick={() => setRevision((n) => n + 1)}
          >
            Retry
          </button>
        </p>
      ) : !page ? (
        <p>Loading reports…</p>
      ) : (
        <>
          <p>
            {page.activeCount} active{" "}
            {page.activeCount === 1 ? "self-report" : "self-reports"}
          </p>
          {page.reports.length ? (
            <ul className="stories">
              {page.reports.map((r) => (
                <li key={r.id}>
                  <strong>{policy.categories[r.category]}</strong>
                  <small>Reported {clockText(r.created, timezone, true)}</small>
                  <span>
                    {r.active
                      ? "Active until " +
                        clockText(r.activeUntil, timezone, true)
                      : "Past self-report"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {before === null
                ? "No self-reports in the past " + policy.historyDays + " days."
                : "No older reports on this page."}
            </p>
          )}
          {before !== null && (
            <button className="text-button" onClick={() => changePage(null)}>
              Latest reports
            </button>
          )}
          {page.nextBefore !== null && (
            <button
              className="text-button"
              onClick={() => changePage(page.nextBefore)}
            >
              Older reports
            </button>
          )}
        </>
      )}
    </div>
  );
}
export function CommunityReports({
  id,
  timezone,
}: {
  id: string;
  timezone: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="community-reports"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Report an incident or view community reports</summary>
      {open &&
        (location.protocol === "file:" ? (
          <p>
            Open the hosted or locally running app to submit and view reports.
          </p>
        ) : (
          <ReportFormAndHistory id={id} timezone={timezone} />
        ))}
    </details>
  );
}
