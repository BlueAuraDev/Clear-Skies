import { SourceSuggestion } from "./SourceSuggestion";
import { useEffect, useState } from "react";
import areas from "../shared/local-areas.json";
export { areas };
type Notice = {
  title: string;
  date: string;
  url: string;
  until?: string;
  schedule?: string;
  dateLabel?: string;
};
type Result = {
  id: string;
  sources: {
    id: string;
    ok: boolean;
    checkedAt: number | null;
    reason?: string;
    items: Notice[];
  }[];
};

export function LocalReports({ area }: { area: (typeof areas)[number] }) {
  const [data, setData] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/local/" + area.id, {
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (!response.ok) throw Error();
        const value: Result = await response.json();
        if (!ctrl.signal.aborted) {
          setData(value);
          setFailed(false);
        }
      } catch {
        if (!ctrl.signal.aborted) setFailed(true);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 600000);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [area.id]);
  const items = (data?.sources || [])
    .filter(
      (s) => !failed || !["qfd-warnings", "energex-brisbane"].includes(s.id),
    )
    .flatMap((s) =>
      s.items.map((n) => ({
        ...n,
        source: area.sources.find((a) => a.id === s.id)!,
        stale: failed || !s.ok,
      })),
    )
    .sort(
      (a, b) =>
        Number(!!a.schedule) - Number(!!b.schedule) ||
        (a.schedule
          ? a.date.localeCompare(b.date)
          : b.date.localeCompare(a.date)),
    );
  const incomplete = failed || data?.sources.some((s) => !s.ok);
  return (
    <section className="local-reports">
      <div className="directory-heading">
        <a className="out" href="#">
          Back to forecast
        </a>
        <h1 id="local-title" tabIndex={-1}>
          {area.name} local reports
        </h1>
        <p>
          {area.region} ·{" "}
          {area.description ||
            "Police, fire and service notices that name " +
              area.name +
              "."}{" "}
          Published reports can describe past events.
        </p>
      </div>
      <nav className="local-switch" aria-label="Local report areas">
        {areas.map((a) => (
          <a
            key={a.id}
            href={"#local/" + a.id}
            aria-current={a.id === area.id ? "page" : undefined}
          >
            {a.name}
          </a>
        ))}
      </nav>
      <section className="places-panel">
        <h2>Recent notices</h2>
        <p>
          Publications from the past 30 days
          {area.country === "GB"
            ? " and current A23 road disruptions"
            : area.id === "melbourne"
              ? " and rail works scheduled over the next seven days"
              : area.id === "brisbane"
                ? " and current power outages"
                : ""}
          .
        </p>
        {incomplete && (
          <p role="status">
            Some sources could not be refreshed. Open the official sources below
            for their latest updates.
          </p>
        )}
        {!items.length && (
          <p role="status">
            {!data && !failed
              ? "Checking local publications…"
              : incomplete
                ? "No matching notices are available to display."
                : "The official sources checked have no matching recent notices."}
          </p>
        )}
        {items.length > 0 && (
          <ul className="local-list">
            {items.map((n) => (
              <li key={n.source.id + n.url + n.title}>
                <a href={n.url} target="_blank" rel="noreferrer">
                  {n.title}
                </a>
                <small>
                  {n.source.kind} · {n.source.name} ·{" "}
                  {n.schedule ? (
                    "Scheduled · " + n.schedule
                  ) : (
                    <>
                      {n.dateLabel ? n.dateLabel + " · " : ""}
                      <time dateTime={n.date}>
                        {new Date(n.date).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          timeZone: "UTC",
                        })}
                      </time>
                    </>
                  )}
                  {n.stale ? " · Saved notice" : ""}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>
      <details className="places-panel" open={incomplete || undefined}>
        <summary>Official sources</summary>
        <ul className="local-list">
          {area.sources.map((s) => (
            <li key={s.id}>
              <a href={s.page || s.url} target="_blank" rel="noreferrer">
                {s.name}
              </a>
              <small>
                {s.kind}
                {data?.sources.find((r) => r.id === s.id)?.ok === false
                  ? " · Latest check unavailable"
                  : ""}
              </small>
            </li>
          ))}
        </ul>
      </details>
      <SourceSuggestion
        target={"local:" + area.id}
        name={area.name + " local reports"}
        links={area.sources
          .flatMap((s) => [
            { name: s.name, url: s.page || s.url },
            { name: s.name + " · Update feed", url: s.url },
          ])
          .concat(items.map((i) => ({ name: i.title, url: i.url })))}
      />
    </section>
  );
}
