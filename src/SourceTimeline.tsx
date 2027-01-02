import type { SharedIncident } from "./forecast-view";
import { useEffect, useState } from "react";
import { clockText, type Row } from "./types";
import { foodAlertEvidence } from "../shared/food-alert-evidence.mjs";

type Event = { observed: string; summary: string; url?: string };
type Entry = {
  date: string;
  kind: string;
  label: string;
  source: string;
  url?: string;
};

export function SourceTimeline({
  row,
  incidents,
  timezone,
  example,
}: {
  row: Row;
  incidents: SharedIncident[];
  timezone: string;
  example: boolean;
}) {
  const [history, setHistory] = useState<Event[]>([]),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (example || location.protocol === "file:") return;
    const abort = new AbortController();
    fetch("/api/history/" + encodeURIComponent(row.id), {
      signal: abort.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const v = await res.json();
        if (!Array.isArray(v)) throw Error();
        if (!abort.signal.aborted) {
          setHistory(v);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [row.id, row.checkedAt, example]);
  const entries = new Map<string, Entry>();
  function add(e: Entry) {
    if (!Number.isFinite(Date.parse(e.date))) return;
    const key = JSON.stringify([Date.parse(e.date), e.label, e.url]);
    if (!entries.has(key)) entries.set(key, e);
  }
  for (const i of incidents)
    add({
      date: i.checkedAt,
      kind: "Shared source check",
      label: i.title,
      source: i.source,
      url: i.url,
    });
  for (const s of row.sources) {
    for (const u of [...(s.updates || []), ...(s.announcements || [])]) {
      const fsa=row.id==="GB:fsa" && s.name==="Food Standards Agency food alerts";
      const facts=fsa?foodAlertEvidence("foodAlert" in u?u.foodAlert:undefined,u.date):null;
      add({
        date: u.date,
        kind: facts?"Official food alert · recorded update":"Published update",
        label: u.title,
        source: facts?s.name+" · "+facts.scope+" · "+facts.dates:s.name,
        url: u.url,
      });
    }
    if (s.checkedAt)
      add({
        date: s.checkedAt,
        kind: "Source check",
        label: s.name,
        source: "Last successful read",
        url: s.feedUrl || s.url,
      });
  }
  for (const n of row.news)
    add({
      date: n.date,
      kind: "Publisher report",
      label: n.title,
      source: n.source,
      url: n.url,
    });
  for (const e of history)
    add({
      date: e.observed,
      kind: "Forecast change",
      label: e.summary,
      source: "Recorded by Clear Skies",
      url: e.url,
    });
  const sorted = [...entries.values()].sort(
    (a, b) => Date.parse(b.date) - Date.parse(a.date),
  );
  function list(items: Entry[]) {
    return (
      <ol className="timeline">
        {items.map((e) => (
          <li key={JSON.stringify(e)}>
            <div className="timeline-stamp">
              <span>{e.kind}</span>{" "}
              <time dateTime={e.date}>{clockText(e.date, timezone, true)}</time>
            </div>
            {e.url && /^https?:\/\//i.test(e.url) ? (
              <a href={e.url} target="_blank" rel="noreferrer">
                {e.label}
              </a>
            ) : (
              <strong>{e.label}</strong>
            )}
            <small>{e.source}</small>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <section className="timeline-section">
      <h3>Source timeline</h3>
      {sorted.length ? (
        list(sorted.slice(0, 5))
      ) : (
        <p>No dated source updates or checks available yet.</p>
      )}
      {sorted.length > 5 && (
        <details>
          <summary>Show {sorted.length - 5} earlier entries</summary>
          {list(sorted.slice(5))}
        </details>
      )}
      {failed && <p>Recorded forecast history is currently unavailable.</p>}
    </section>
  );
}
