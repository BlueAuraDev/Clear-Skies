import { useEffect, useState } from "react";
import {
  actionCards,
  topics,
  ukBriefing,
  ukStamp,
  type Story,
} from "./uk-briefing";
import "./uk-briefing.css";

const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function label(s: Story) {
  if (s.severe) return "Severe warning";
  if (s.topic === "food") return "Food alert";
  if (s.context) return s.topic === "positive" ? "Good news" : "Local context";
  if (s.topic === "world") return "Uncertain impact";
  if (s.topic === "transport" || s.topic === "weather")
    return s.topic === "transport" ? "Travel disruption" : "Weather";
  return s.topic === "scams" ? "Scam warning" : "Update";
}

export function UKStoryCard({ stories }: { stories: Story[] }) {
  const [first, second] = stories;
  const sources = stories.flatMap((s) =>
    s.actionSource
      ? [s, { ...s, ...s.actionSource, origin: "Official · reviewed" }]
      : [s],
  );
  const evidence = sources.map((s) => s.publisher).join(" + ");
  return (
    <article
      className="uk-story"
      data-topic={first.topic}
      data-urgent={first.severe || first.topic === "food"}
    >
      <div className="uk-kicker">
        <span>{label(first)}</span>
        {first.origin.startsWith("Independent")
          ? "Independent news"
          : first.context
            ? first.scope
            : second
              ? "Household bills"
              : first.scope || topics[first.topic]}
      </div>
      <h3>{first.headline}</h3>
      {stories.map((s, i) => (
        <div className="uk-evidence" key={s.url}>
          {(s.fact || i > 0) && (
            <p className="uk-fact">
              {i > 0 && <strong>{s.headline} </strong>}
              {s.fact}
            </p>
          )}
          {s.action && (
            <p className="uk-step">
              <strong>{s.action}</strong>
            </p>
          )}
        </div>
      ))}
      <details className="uk-citations">
        <summary>
          {evidence} · {sources.length > 1 ? "Sources" : "Source"} &amp; dates
        </summary>
        {sources.map((s) => (
          <p key={s.url}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {s.publisher} ↗
            </a>
            {" · "}
            {s.origin}
            <br />
            {s.scope} · {s.date}
            <br />
            Checked <time dateTime={s.checkedAt}>{ukStamp(s.checkedAt)}</time>
          </p>
        ))}
      </details>
      {first.attribution && <small>{first.attribution}</small>}
    </article>
  );
}
type Props = Parameters<typeof ukBriefing>[0] & {
  focusHeading: boolean;
  updateCount: number;
  unconfirmed: number;
  total: number;
};
export function UKBriefing(props: Props) {
  const [tick, setTick] = useState(0);
  const now = Math.max(props.now, tick);
  const items = ukBriefing({ ...props, now });
  const { cards, extra } = actionCards(items);
  // Re-evaluate an open edition on expiry or UK midnight, even without new data.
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
  return (
    <section className="uk-daily" aria-label="UK daily briefing">
      <header>
        <h2
          tabIndex={-1}
          id={props.focusHeading ? "briefing-heading" : "uk-title"}
        >
          What matters today
        </h2>
        <p>UK daily briefing · {calendar.format(now)}</p>
      </header>
      {(props.updateCount > 0 || props.unconfirmed > 0) && (
        <button
          className="uk-jump"
          type="button"
          onClick={() => {
            const heading = document.querySelector<HTMLElement>(
              props.updateCount ? "#uk-personal" : ".brief-saved h2",
            );
            heading?.focus({ preventScroll: true });
            heading?.scrollIntoView({ block: "center" });
          }}
        >
          <span>
            {props.updateCount
              ? props.updateCount +
                " personal update" +
                (props.updateCount === 1 ? "" : "s")
              : "Your places"}
            {props.unconfirmed > 0 && (
              <span className="uk-coverage">
                {" "}
                · {props.unconfirmed} of {props.total} unconfirmed
              </span>
            )}
          </span>
          <span aria-hidden="true">↓</span>
        </button>
      )}
      {!cards.length && (
        <p className="uk-gap">
          No fresh national items verified for today yet. Coverage is
          incomplete.
        </p>
      )}
      {cards.map((group) => (
        <UKStoryCard stories={group} key={group[0].url} />
      ))}
      {extra.length > 0 && (
        <details className="uk-extra">
          <summary>
            {extra.every((s) => s.context || s.topic === "positive")
              ? "Also worth knowing"
              : "More UK updates"}{" "}
            ({extra.length})
          </summary>
          {extra.map((s) => (
            <UKStoryCard stories={[s]} key={s.url} />
          ))}
        </details>
      )}
      {items.length > 0 && (
        <footer>
          Selected updates only. Reviewed items are editorial checks. Other
          notices refresh from official feeds.
          {items.some(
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
        </footer>
      )}
    </section>
  );
}
