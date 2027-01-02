import { useState } from "react";
import { answer, lineSummary, nextStep } from "./briefing";
import {
  readTransportSelection,
  transportReferences,
} from "./transport-references";
import { placeLabel } from "./watchlist";
import type { MorningItem } from "./morning-briefing";

export function Checked({ at }: { at: string }) {
  return (
    <time dateTime={at}>
      {new Date(at).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      })}
    </time>
  );
}

function Evidence({
  name,
  url,
  checkedAt,
}: {
  name: string;
  url: string;
  checkedAt?: string;
}) {
  return (
    <span className="brief-source">
      <a href={url} target="_blank" rel="noopener noreferrer">
        {name} ↗
      </a>
      {checkedAt && (
        <>
          {" "}
          · Checked <Checked at={checkedAt} />
        </>
      )}
    </span>
  );
}

export function Highlight({ item }: { item: MorningItem }) {
  if (item.fireDistricts)
    return (
      <section
        className="district-schedule brief-item"
        aria-label="South Australia fire danger"
      >
        <h3>South Australia · CFS fire danger</h3>
        <p>{item.fireSummary}</p>
        {item.group === "prepare" && (
          <p>
            <strong>{item.action}</strong>
          </p>
        )}
        <p>
          South Australian local date, until midnight. Ratings describe
          potential fire danger. Check your district for local restrictions and
          live warnings.
        </p>
        <details>
          <summary>
            Check the {item.fireDistricts.length} listed districts
          </summary>
          <ul>
            {item.fireDistricts.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {item.fireAttribution && <small>{item.fireAttribution}</small>}
        </details>
        <Evidence
          name="Check current CFS ratings and bans"
          url={item.sourceUrl}
          checkedAt={item.checkedAt}
        />
      </section>
    );
  const tfl = item.providerId === "GB:tfl";
  const guidance = nextStep(item);
  return (
    <article className={"brief-item brief-" + item.group}>
      <div className="brief-priority">
        {item.group === "act"
          ? "Act now"
          : item.group === "prepare"
            ? "Plan ahead"
            : "Unconfirmed report"}
      </div>
      {tfl ? (
        <a
          href="#place/GB:tfl"
          className="place-card line-report"
          data-place="GB:tfl"
        >
          <span>
            <h3>TfL rail and trams</h3>
            <p>{lineSummary(item.detail)} Powered by TfL Data.</p>
          </span>
        </a>
      ) : (
        <>
          <h3>{item.title}</h3>
          <p>{item.detail}</p>
          {item.providerId.startsWith("WW:") && (
            <p>Worldwide report. Local effects aren’t confirmed.</p>
          )}
        </>
      )}
      {guidance && <p>{tfl ? guidance : <strong>{guidance}</strong>}</p>}
      <Evidence
        name={item.source}
        url={item.sourceUrl}
        checkedAt={item.checkedAt}
      />
      {item.relatedSource && <Evidence {...item.relatedSource} />}
      {!tfl && <a href={"#place/" + item.providerId}>Full report →</a>}
    </article>
  );
}

type SearchProps = Omit<Parameters<typeof answer>[1], "label" | "refs">;
export function Ask(props: SearchProps) {
  const [value, setValue] = useState("");
  const [question, setQuestion] = useState("");
  const [choice, setChoice] = useState("");
  function ask(q: string) {
    setChoice("");
    setValue(q);
    setQuestion(q.trim());
  }
  let ids: string[] = [];
  try {
    if (props.country === "GB")
      ids = readTransportSelection(window.localStorage);
  } catch {
    /* Device storage unavailable */
  }
  const refs = transportReferences.filter((r) => ids.includes(r.id));
  const result =
    question && answer(question, { ...props, label: placeLabel, refs }, choice);
  const example =
    props.country === "GB"
      ? "Is HSBC working?"
      : props.country === "AU"
        ? "Is Telstra down?"
        : "Eskom updates";
  return (
    <section className="brief-ask" aria-label="Search the briefing">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          ask(value);
        }}
      >
        <label htmlFor="brief-query">Ask about a service</label>
        <div className="brief-field">
          <input
            id="brief-query"
            type="search"
            placeholder={example}
            value={value}
            maxLength={140}
            required
            onChange={(e) => {
              setValue(e.target.value);
              setQuestion("");
            }}
          />
          <button type="submit">Search</button>
        </div>
      </form>
      <div className="brief-examples">
        <button type="button" onClick={() => ask(example)}>
          {example}
        </button>
        <button type="button" onClick={() => ask("My power")}>
          My power
        </button>
        {props.country === "GB" && (
          <button type="button" onClick={() => ask("My trains")}>
            My trains
          </button>
        )}
        <button
          type="button"
          aria-label="Ask: can I do my food shop online today?"
          onClick={() => ask("Can I do my food shop online today?")}
        >
          Food shopping
        </button>
      </div>
      <small>
        Searches saved sources and the directory on this device. No live chat.
      </small>
      <div aria-live="polite">
        {result && (
          <div className="ask-answer">
            <h3>{result.title}</h3>
            <p>{result.text}</p>
            {result.choices?.map((p) => (
              <button key={p.id} type="button" onClick={() => setChoice(p.id)}>
                {placeLabel(p)}
              </button>
            ))}
            {result.links?.map((l) => (
              <Evidence key={l.url} {...l} />
            ))}
            {result.place ? (
              <a href={"#place/" + result.place.id}>Source history →</a>
            ) : (
              <a href="#places">Browse services →</a>
            )}
            <button
              className="brief-clear"
              type="button"
              onClick={() => {
                ask("");
                document.getElementById("brief-query")?.focus();
              }}
            >
              Clear
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function Horizon() {
  return (
    <svg
      className="brief-horizon"
      viewBox="0 0 440 144"
      aria-hidden="true"
      fill="none"
    >
      <circle cx="320" cy="81" r="75" fill="#ffffff" opacity=".23" />
      <circle cx="320" cy="81" r="55" fill="#fff8de" opacity=".5" />
      <circle cx="320" cy="81" r="42" fill="#ffce67" />
      <path
        d="M48 99Q88 95 132 103T221 105Q276 95 318 99T440 79V144H48Z"
        fill="#7abbd3"
      />
      <path
        d="M0 134C160 81 197 141 328 111S395 102 440 105V144H0Z"
        fill="#498bab"
      />
      <path d="M104 144Q155 116 241 130T366 125T440 117V144Z" fill="#24617f" />
      <path
        d="M213 53q7-2 14 4q5-9 14-9m-62 23q6-2 10 3q5-7 10-6m48 2q5-1 9 2q4-6 9-6"
        stroke="#24617f"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M340 72h99q-7-8-21-7a22 22 0 0 0-42-3q-21-4-36 10M60 79h94q-5-7-18-6a19 19 0 0 0-36-4Q74 66 60 79"
        fill="white"
        opacity=".9"
      />
    </svg>
  );
}
