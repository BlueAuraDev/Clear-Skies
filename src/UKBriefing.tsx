import { useEffect, useState } from "react";
import { topics, ukBriefing, ukStamp } from "./uk-briefing";
import "./uk-briefing.css";

type Story = ReturnType<typeof ukBriefing>[number];
const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hour: "2-digit",
  minute: "2-digit",
  timeZoneName: "short",
});

function Note({ story: s }: { story: Story }) {
  return (
    <li>
      <h4>{s.headline}</h4>
      {s.fact && <p>{s.fact}</p>}
      {s.action && (
        <p className="uk-step">
          <strong>{s.topic === "world" ? "What to watch" : "Next step"}</strong>{" "}
          {s.action}
        </p>
      )}
      <small>
        {s.scope} · {s.origin}
        <br />
        <a href={s.url} target="_blank" rel="noopener noreferrer">
          {s.publisher} ↗
        </a>
        {" · "}
        {s.date} · Checked{" "}
        <time dateTime={s.checkedAt}>{ukStamp(s.checkedAt)}</time>
        {s.attribution && <> {s.attribution}</>}
      </small>
    </li>
  );
}

function Sections({ items }: { items: Story[] }) {
  const groups = new Map<Story["topic"], Story[]>();
  for (const s of items)
    groups.set(s.topic, [...(groups.get(s.topic) ?? []), s]);
  return (
    <>
      {[...groups].map(([topic, stories]) => (
        <section key={topic} className="uk-topic">
          <h3>{topics[topic]}</h3>
          <ul>
            {stories.map((story) => (
              <Note key={story.url} story={story} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function UKBriefing(props: Parameters<typeof ukBriefing>[0]) {
  const [expanded, setExpanded] = useState(false);
  const [tick, setTick] = useState(0);
  const now = Math.max(props.now, tick);
  const items = ukBriefing({ ...props, now });
  // Expire the open edition at source deadlines and the next UK midnight,
  // even with no new forecast response. UK midnight is on a UTC hour.
  const next = Math.min(
    (Math.floor(now / 3600000) + 1) * 3600000,
    ...items.map((s) => s.expires),
  );
  useEffect(() => {
    const timer = setTimeout(
      () => setTick(Date.now()),
      Math.max(1, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [next]);
  const top = items
    .filter((s, i) => items.findIndex((other) => other.topic === s.topic) === i)
    .slice(0, 3);
  const latest = Math.max(...items.map((s) => Date.parse(s.checkedAt)));
  return (
    <section className="uk-daily" aria-labelledby="uk-title">
      <header>
        <h2 id="uk-title">UK daily briefing</h2>
        <p>
          {calendar.format(now)}
          {items.length > 0 && (
            <>
              {" "}
              · Latest check{" "}
              <time dateTime={new Date(latest).toISOString()}>
                {clock.format(latest)}
              </time>
            </>
          )}
        </p>
      </header>
      {!items.length ? (
        <p className="uk-gap">
          No fresh national items verified for today yet. Coverage is
          incomplete.
        </p>
      ) : (
        <>
          {!expanded && (
            <ul className="uk-preview">
              {top.map((s, index) => (
                <li key={s.url}>
                  <strong>{s.headline}</strong>
                  {index === 0 && s.action && <p>{s.action}</p>}
                  <small>
                    {s.scope} ·{" "}
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.publisher} ↗
                    </a>{" "}
                    · {s.origin} ·{" "}
                    <time dateTime={s.checkedAt}>
                      {clock.format(Date.parse(s.checkedAt))}
                    </time>
                  </small>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="uk-stories"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? "Show headlines only"
              : "Read the briefing & next steps (" + items.length + ")"}
          </button>
          <div id="uk-stories" hidden={!expanded}>
            {expanded && <Sections items={items} />}
          </div>
          <footer>
            Selected updates only. Coverage is incomplete.
            {expanded &&
              " Reviewed stories are editorial checks. Other notices refresh from official feeds."}
            {(expanded ? items : top).some(
              (s) =>
                [
                  "GOV.UK",
                  "Food Standards Agency",
                  "Environment Agency",
                ].includes(s.publisher) || s.scope === "GOV.UK announcement",
            ) && (
              <>
                {" "}
                Contains public sector information licensed under the{" "}
                <a
                  href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Government Licence v3.0
                </a>
                .
              </>
            )}
            {!expanded &&
              top
                .filter((s) => s.attribution)
                .map((s) => <span key={s.url}> {s.attribution}</span>)}
          </footer>
        </>
      )}
    </section>
  );
}
