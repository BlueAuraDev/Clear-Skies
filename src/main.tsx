import { ServiceDirectory, emptyDirectoryFilters } from "./ServiceDirectory";
import { isServiceListing, displayCategory } from "./service-directory";
import { listingScope } from "./provider-scope";
import { LastReport, YourPlaces } from "./YourPlaces";
import { cfsPreparation } from "./morning-briefing";
import { allDefaultPins, seedFlag } from "./watchlist";
import { applyTheme, readTheme, saveTheme, type ThemeId } from "./theme";
import {
  canUseToday,
  cardSentence,
  isTflLineStatus,
  minutesAgo,
  needToDo,
  weatherDescription,
  weatherName,
} from "./place-copy";
import "./weather.css";
import { addConfirmedPins, updateConfirmedRegion, type Setup, type Candidate } from "../shared/onboarding.mjs";
import { GuidedSetup, loadSetup, putSetup } from "./GuidedSetup";
import {
  FeedSettings,
  hiddenPreference,
  readHidden,
  saveHidden,
} from "./FeedSettings";
import {
  currentRow,
  forecastIsCurrent,
  sharedIncidents,
  type SharedIncident,
} from "./forecast-view";
import { countryLevel, MAX_FORECAST_AGE, reportEvidenceLabel } from "../shared/incidents.mjs";
import { IncidentNote } from "./ForecastHome";
import { SourceSuggestion, providerLinks } from "./SourceSuggestion";
import { MonitoringRequest } from "./MonitoringRequest";
import { SourceSummary } from "./SourceSummary";
import { ProviderCheckSummary } from "./ProviderCheckSummary";
import { sourceResult, sourceStatusLabel, sourceType, sourceState } from "./source-clarity";
import { SourceTimeline } from "./SourceTimeline";
import { LocalReports, areas as reportAreas } from "./LocalReports";
import { AdminCoverage } from "./AdminCoverage";
import { ProviderAdmin } from "./ProviderAdmin";
import { CommunityReports } from "./CommunityReports";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import places from "../shared/places.json";
import first from "../shared/first-forecast.json";
import {
  checked,
  clockText,
  when,
  explanations,
  levels,
  statusName,
} from "./types";
import type { Row, Place, Snapshot } from "./types";
import { Icon, Mark, Weather } from "./icons";
import sectors from "../shared/sectors.json";
import replay from "../shared/replay.json";
import { Support } from "./Support";
import { UsefulToday } from "./UsefulToday";
import { foodAlertEvidence } from "../shared/food-alert-evidence.mjs";
import { Feedback } from "./Feedback";
import { HelpEntry } from "./HelpEntry";
import { EmergencyContacts } from "./EmergencyContacts";
import { helpRoute } from "./help-navigation";
import { Personal } from "./Personal";
import { Browse, UpcomingPlaces } from "./Browse";
import {
  companyMatchesCountries,
  companyLists,
  pinsForLists,
  listFromHash,
} from "./company-regions";
import { CompanyWatchlists, findCompanies } from "./CompanyWatchlists";
import { CountryOverview, About, CoverageKey } from "./CountryOverview";
import { Disclosure } from "./Disclosure";
import countries from "../shared/countries.json";
import "./style.css";
import "./redesign.css";
import "./briefing.css";

const standalone = location.protocol === "file:";
const key = "clear-skies.forecast.v3";
function valid(v: unknown): v is Snapshot {
  const f = v as Snapshot;
  const approved = f?.approvedPlaces ?? [];
  if (
    !Array.isArray(approved) ||
    !approved.every(
      (p) =>
        p &&
        typeof p.id === "string" &&
        /^(GB|ZA|AU|WW):submitted-[0-9a-f-]{36}$/.test(p.id) &&
        p.id.startsWith(p.country + ":") &&
        typeof p.name === "string" &&
        Array.isArray(p.news_aliases) &&
        sectors.some((s) => s.id === p.sector),
    )
  )
    return false;
  if (
    f?.version !== 3 ||
    !Number.isFinite(Date.parse(f.at)) ||
    !Array.isArray(f.rows) ||
    f.rows.length !== livePlaces.length + approved.length
  )
    return false;
  const ids = new Set(
    f.rows
      .filter(
        (r) =>
          r &&
          r.level >= -4 &&
          r.level <= 4 &&
          Array.isArray(r.sources) &&
          Array.isArray(r.news),
      )
      .map((r) => r.id),
  );
  return (
    ids.size === f.rows.length &&
    [...livePlaces, ...approved].every((p) => ids.has(p.id))
  );
}
function saved(): Snapshot {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    if (valid(v) && v.at >= first.at) return v;
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return first;
}
function Outside({
  url,
  children,
}: {
  url: string;
  children: React.ReactNode;
}) {
  if (url === "#replay-provider")
    return (
      <details className="fictional-source">
        <summary>{children}</summary>
        <small>This sample notice is about a made-up provider.</small>
      </details>
    );
  return (
    <a className="out" href={url} target="_blank" rel="noreferrer">
      {children}
      <Icon name="link" size={14} />
    </a>
  );
}
function Card({
  p,
  r,
  now,
  href,
}: {
  p: Place;
  r: Row;
  now: number;
  href: string;
}) {
  return (
    <a
      className="card"
      href={href}
      data-place={p.id}
      aria-label={p.name + ", " + sourceStatusLabel(r) + ". View report"}
    >
      <div className="card-head">
        <Weather level={r.level} />
        <div>
          <span className="type">
            {p.country} · {displayCategory(p.category)}
          </span>
          <h3>{p.name}</h3>
        </div>
        <span className="card-arrow">
          <Icon name="arrow" size={15} />
        </span>
      </div>
      <span className={"pill p" + r.level}>{sourceStatusLabel(r)}</span>
      <span className="coverage-label">{p.country === "WW" ? "Worldwide company listing" : listingScope(p)}</span>
      <p className="card-summary">{r.summary}</p>
      <SourceSummary row={r} />
      <p className="action">{r.action}</p>
      <div className="checked">
        <Icon name="clock" size={14} />
        {checked(r.checkedAt, now, p.timezone)}
        {r.partial && r.checkedAt ? " · partial update" : ""}
      </div>
    </a>
  );
}
function Correction({ id }: { id: string }) {
  const [open, setOpen] = useState(false),
    [msg, setMsg] = useState(""),
    [state, setState] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (standalone) {
      const u = URL.createObjectURL(
        new Blob(["Clear Skies correction\nPlace: " + id + "\n" + msg], {
          type: "text/plain",
        }),
      );
      const a = document.createElement("a");
      a.href = u;
      a.download = "clear-skies-correction.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
      setState("Saved your note to a file.");
      return;
    }
    setState("Saving…");
    try {
      const r = await fetch("/api/corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, message: msg }),
      });
      if (!r.ok) throw Error();
      setState("Your correction has been recorded.");
      setMsg("");
    } catch {
      setState("Could not save your note. Please try again.");
    }
  }
  return (
    <div className="correction">
      <button
        className="text-button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        Something wrong? Tell us
      </button>
      {open && (
        <form onSubmit={submit}>
          <label htmlFor="note">What needs checking?</label>
          <textarea
            id="note"
            maxLength={500}
            required
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
          />
          <small>
            {standalone
              ? "This saves the provider ID and your note on this device."
              : "This sends the provider ID and your note to Clear Skies."}{" "}
            Leave out personal or account details.
          </small>
          <button
            className="primary"
            disabled={!msg.trim() || state === "Saving…"}
          >
            {standalone ? "Save correction to a file" : "Send correction"}
          </button>
          <p role="status">{state}</p>
        </form>
      )}
    </div>
  );
}
// Cached raw bulletins can outlive their district schedule while the app
// stays open. Use the same validated, dated district facts as Home.
function CfsDistricts({ place, row, now, collectionCurrent }: {
  place: Place;
  row: Row;
  now: number;
  collectionCurrent: boolean;
}) {
  const fire = collectionCurrent ? cfsPreparation(place, row, now, false) : undefined;
  if (!fire?.fireDistricts) return <p>Check CFS directly for current district ratings and restrictions.</p>;
  return (
    <section aria-label="South Australian district schedule">
      <p>{fire.detail}</p>
      <ul>{fire.fireDistricts.map(line => <li key={line}>{line}</li>)}</ul>
      <Outside url={fire.sourceUrl}>Check current CFS ratings and bans</Outside>
    </section>
  );
}

function Detail({
  p,
  r,
  now,
  collectionCurrent,
  example = false,
  pinned,
  toggle,
  sectorNews,
  incidents,
  members,
}: {
  p: Place;
  r: Row;
  now: number;
  collectionCurrent: boolean;
  example: boolean;
  pinned: boolean;
  toggle: () => void;
  sectorNews: Row["news"];
  incidents: SharedIncident[];
  members: Place[];
}) {
  const lineChanges = r.level === 2 && isTflLineStatus(r) &&
    Array.isArray(r.tflLineChanges) && r.tflLineChanges.every(line => typeof line === "string")
    ? r.tflLineChanges : undefined;
  return (
    <>
      <div className={"provider-hero tone" + (collectionCurrent ? r.level : -1)}>
        <div className="detail-intro">
          <Weather level={collectionCurrent ? r.level : -1} size={54} />
          <div>
            <div className="type">
              {p.country} · {displayCategory(p.category)}
            </div>
            <h2 id="dialog-title">{p.name}</h2>
          </div>
        </div>
        {collectionCurrent && (
        <div className="inline-meta">
          <span className={"pill p" + r.level}>{weatherName(r.level)} · {weatherDescription(r.level, r)}</span>

        </div>
        )}
        {!example && (
          <p>
            <strong>Listing scope</strong> · {p.country === "WW" ? "Worldwide company listing; not a country-specific service" : listingScope(p)}.{" "}
            {p.coverage === "News only" &&
              "Clear Skies monitors news for this listing."}
          </p>
        )}
        {p.id === "GB:ukpn" && (
          <Outside url="https://www.ukpowernetworks.co.uk/our-company/areas-we-cover">
            Check your network by postcode
          </Outside>
        )}
        {!collectionCurrent ? (
          <div className="forecast-delay">
            <strong>Forecast out of date</strong>
            <LastReport row={r} />
          </div>
        ) : <>
        {p.watch && (
          <p className="notice">
            Sector watch. There is no public service page for this sector.
          </p>
        )}
        {lineChanges?.length ? (
          <section aria-label="TfL line changes">
            <h3>{lineChanges.length} TfL line changes</h3>
            <p>Rail and trams only. Bus routes and individual journeys are not checked.</p>
            <ul>{lineChanges.map(line => <li key={line}>{line}</li>)}</ul>
            <small>Powered by TfL Data</small>
          </section>
        ) : <p className="detail-lead">{cardSentence(p, r)}</p>}
        <p className="place-level">{weatherName(r.level)} · {weatherDescription(r.level, r)}</p>
        <div className="detail-answers">
          <section>
            <h3>Can I use it today?</h3>
            <p>{canUseToday(p, r)}</p>
          </section>
          <section>
            <h3>Do I need to do anything?</h3>
            <p>{needToDo(r)}</p>
          </section>
        </div>
        </>}
        <ProviderCheckSummary row={r} place={p} now={now} collectionCurrent={collectionCurrent} />
        {collectionCurrent && <p className="checked">
          <Icon name="clock" />
          {minutesAgo(r.checkedAt, now)}
          {r.checkedAt ? " · " + reportEvidenceLabel(r) : ""}
          {" · Quiet does not mean all clear."}
        </p>}
      </div>
      {example ? (
        <p className="notice">
          Example forecast · fictional provider and sources
        </p>
      ) : (
        <button className="pin" aria-pressed={pinned} onClick={toggle}>
          {pinned ? "Remove from My places" : "Pin to My places"}
        </button>
      )}

      {!example && !standalone && <MonitoringRequest key={p.id} place={p} row={r} current={collectionCurrent} />}
      {incidents.map((i) => (
        <IncidentNote
          key={i.key}
          incident={i}
          places={members}
          timezone={p.timezone}
          replayFrame={
            example ? Number(location.hash.split("/")[1]) : undefined
          }
        />
      ))}
      {r.partial && (
        <p className="notice">
          Some source checks are incomplete. The source list below shows which
          publishers were read, which were unavailable, and when each last succeeded.
        </p>
      )}
      {collectionCurrent && <section className="advice">
        <h3>What this may mean for you</h3>
        <p>
          {isTflLineStatus(r) ? "This check cannot determine whether your journey is affected." : r.use === "yes"
            ? "The source says you can use it."
            : r.use === "partly"
              ? "Some parts may be unavailable."
              : r.use === "no"
                ? "The source says it is unavailable."
                : r.level === 0
                  ? "The official status source lists no current problems for the services it covers."
                  : "We do not have a full answer yet."}
        </p>
        <h3>What to do</h3>
        <p>{r.action}</p>
      </section>}
      <section>
        <h3>Evidence and uncertainty</h3>
        {r.evidence && <Outside url={r.evidence}>{r.source}</Outside>}
        <h3>What isn’t known yet</h3>
        <p>{r.unknown}</p>
      </section>
      <SourceTimeline
        key={p.id}
        row={r}
        incidents={incidents}
        timezone={p.timezone}
        example={example}
      />
      {!example && !standalone && (
        <SourceSuggestion
          key={p.id}
          target={p.id}
          name={p.name}
          links={providerLinks(p, r)}
        />
      )}
      {!example && <CommunityReports id={p.id} timezone={p.timezone} />}
      <section>
        <h3>What’s being reported</h3>
        {r.sources.some((s) => s.matchingNewsPending && sourceState(s, now) === "read") &&
          <p>Matching independent news is awaiting verification. This is not a confirmed incident; see the named source and its check time below.</p>}
        {r.news.length ? (
          <>
            <ul className="stories news-panel">
              {r.news.slice(0, 5).map((s) => (
                <li key={s.url}>
                  <small>
                    {s.source} · {clockText(s.date, p.timezone, true)}
                  </small>
                  <Outside url={s.url}>{s.title}</Outside>
                </li>
              ))}
            </ul>
            <small>Headlines are shown as published by the source, with a link. They are not our words.</small>
          </>
        ) : (
          <p>No matching headlines are shown. News coverage cannot confirm whether a service is working.</p>
        )}
      </section>
      <section>
        <h3>Where this comes from</h3>
        <p>Each source has its own check time. An official status feed covers only the services it lists; company announcements and news are not service availability checks.</p>
        {!r.sources.length && <p>No monitored source result recorded yet.</p>}
        {!r.sources.some((s) => sourceType(s) === "Official service-status feed") &&
          <p>No verified live service-status feed is connected for this listing. Availability remains unconfirmed.</p>}
        {!r.sources.some((s) => s.kind === "news") && <p>No news feed is configured for this listing. No independent news check is confirmed.</p>}
        <ul className="source-list">
          {r.sources.map((s) => (
            <li key={s.name}>
              <Outside url={s.url}>{s.name}</Outside>
              <strong className="source-kind">{sourceType(s)}</strong>
              <p>{sourceResult(s, r, now)}</p>
              {s.feedUrl && (
                <div>
                  <Outside url={s.feedUrl}>
                    {sourceType(s)}
                  </Outside>
                </div>
              )}
              {s.sourceUrl && !s.feedUrl && s.sourceUrl !== s.url && (
                <div><Outside url={s.sourceUrl}>Exact feed checked</Outside></div>
              )}
              {!example && (
                <small>
                  {p.id === "GB:fsa" && s.name === "Food Standards Agency food alerts" && "Publisher coverage (not an individual alert’s distribution): "}
                  {s.scope ||
                    (s.role === "national"
                      ? "General news coverage, not a service-specific status check."
                      : s.kind === "news"
                        ? "News coverage. Check the location in each report."
                        : "Geographic coverage of this source is unverified.")}
                </small>
              )}
              {!!s.announcements?.length && (
                <>
                  <strong>{p.id === "GB:fsa" && s.name === "Food Standards Agency food alerts" ? "Official food alerts" : "Official announcements"}</strong>
                  {p.id === "GB:fsa" && s.name === "Food Standards Agency food alerts" && (!collectionCurrent || sourceState(s, now)!=="read") &&
                    <p>Last recorded alerts; check the official publisher for current information.</p>}
                  <ul className="stories">
                    {s.announcements.map((n) => {
                      const fsa=p.id==="GB:fsa" && s.name==="Food Standards Agency food alerts";
                      const facts=fsa?foodAlertEvidence(n.foodAlert,n.date):null;
                      return <li key={n.url}>
                        {facts ? <>
                          {n.foodAlert?.kind && <small>{n.foodAlert.kind}</small>}
                          <Outside url={n.url}>{n.title}</Outside>
                          <p>{facts.scope}</p>
                          <small>{facts.dates}</small>
                          {facts.action && <p>{facts.action}</p>}
                        </> : <>
                          <small>{new Intl.DateTimeFormat("en-GB", {
                            dateStyle: "long",
                            timeZone: "UTC",
                          }).format(new Date(n.date))}</small>
                          <Outside url={n.url}>{n.title}</Outside>
                        </>}
                      </li>;
                    })}
                  </ul>
                </>
              )}
              {p.id === "AU:sa-cfs" && s.role === "service" ? (
                <CfsDistricts place={p} row={r} now={now} collectionCurrent={collectionCurrent} />
              ) : !!s.bulletins?.length && (
                <ul>
                  {s.bulletins.map((b, i) => (
                    <li key={i}>
                      <strong>{b.label}</strong> · {b.detail}{b.url && <> · <Outside url={b.url}>Publisher notice</Outside></>}
                    </li>
                  ))}
                </ul>
              )}
              {!!s.updates?.length && (
                <ul className="stories" aria-label={s.name + " updates"}>
                  {s.updates.map((notice) => (
                    <li key={notice.url}>
                      <small>{clockText(notice.date, p.timezone, true)}</small>
                      <Outside url={notice.url}>{notice.title}</Outside>
                    </li>
                  ))}
                </ul>
              )}
              <small className="source-time">
                {s.attemptedAt && s.attemptedAt !== s.checkedAt && <>Last attempted: {clockText(s.attemptedAt, p.timezone, true)}<br /></>}
                {s.checkedAt ? "Last successful read: " + clockText(s.checkedAt, p.timezone, true) : "No successful read recorded."}
                {s.attribution && <> · {s.attribution}</>}
              </small>
            </li>
          ))}
        </ul>
        {(p.status || p.website) && (
          <Outside url={p.status || p.website}>
            {p.status
              ? r.sources.some((s) => s.report)
                ? "Official historical report"
                : r.sources.some((s) => s.feedUrl)
                  ? "Official publisher page"
                  : "Official reference page (not a verified live feed)"
              : "Official website (reference)"}
          </Outside>
        )}
        {p.alternative && p.alternative.url !== p.status && !example && (
          <div>
            <Outside url={p.alternative.url}>{p.alternative.label}</Outside>
          </div>
        )}
        {p.newsroom && !example && (
          <div>
            <Outside url={p.newsroom}>Official newsroom</Outside>
          </div>
        )}
      </section>
      {sectorNews.length > 0 && (
        <section>
          <h3>Sector news</h3>
          <p>
            These updates cover the wider sector. They may concern other
            services.
          </p>
          <ul className="stories">
            {sectorNews.map((s) => (
              <li key={s.url}>
                <small>
                  {s.source} · {clockText(s.date, p.timezone, true)}
                </small>
                <Outside url={s.url}>{s.title}</Outside>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!example && (
        <>
          <p>
            <a className="out" href={"#personal/" + p.id}>
              Am I affected? Free checks
            </a>
          </p>
          <Correction id={p.id} />
        </>
      )}
      <p className="fine">
        Clear Skies summarises public reports. Check the linked sources for the
        full story.
      </p>
    </>
  );
}
function Guide() {
  return (
    <>
      <div className="guide-banner">
        <Icon name="book" size={30} />
        <div>
          <h2 id="dialog-title">The weather guide</h2>
          <p>
            Read the five forecast levels or open a fictional example to see how
            it appears in the feed.
          </p>
        </div>
      </div>
      <p className="emergency-notice"><strong>For immediate danger, contact local emergency services directly.</strong> <a href="#emergency">Emergency contacts and official warnings</a></p>
      <section aria-labelledby="forecast-levels-title">
        <h3 id="forecast-levels-title">Forecast levels</h3>
        <ul className="guide-levels">
          {levels.map((name, i) => (
            <li key={name}>
              <Weather level={i} size={36} />
              <div>
                <h4>{name}</h4>
                <p>{explanations[i]}</p>
              </div>
              <a
                className="out"
                aria-label={"View fictional " + name + " example"}
                href={"#replay/" + i}
              >
                Example <Icon name="arrow" />
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="guide-coverage-title">
        <h3 id="guide-coverage-title">Coverage labels</h3>
        <CoverageKey />
      </section>
    </>
  );
}
const localPlaces = places.filter((p) => p.local),
  livePlaces = places.filter((p) => !p.local),
  pinKey = "clear-skies.pinned";
const companyIds = new Set(
  livePlaces.filter((p) => p.sector === "companies").map((p) => p.id),
);
function getPins(): string[] {
  try {
    const stored = localStorage.getItem(pinKey);
    if (stored === null) {
      const seeded = allDefaultPins();
      try {
        localStorage.setItem(pinKey, JSON.stringify(seeded));
        localStorage.setItem(seedFlag, "1");
      } catch {}
      return seeded;
    }
    try {
      const parsed = JSON.parse(stored);
      if (
        Array.isArray(parsed) &&
        parsed.length === 0 &&
        localStorage.getItem(seedFlag) !== "1"
      ) {
        const seeded = allDefaultPins();
        localStorage.setItem(pinKey, JSON.stringify(seeded));
        localStorage.setItem(seedFlag, "1");
        return seeded;
      }
    } catch {}
    const input: unknown = JSON.parse(stored);
    if (!Array.isArray(input)) return [];
    const pins = new Set<string>();
    for (const value of input) {
      if (typeof value !== "string") continue;
      const [list, scopedId] = value.split("|");
      if (scopedId) {
        if (companyLists.includes(list) && companyIds.has(scopedId))
          pins.add(list + "|" + scopedId);
        continue;
      }
      const id = livePlaces.find(
        (p) =>
          p.id === value ||
          p.uid === value ||
          (p.country === "GB" && p.oldId === value),
      )?.id;
      if (id && companyIds.has(id)) {
        // Old pins had no country. Retain them worldwide and wherever coverage is documented.
        for (const code of companyLists) {
          if (code === "WW" || companyMatchesCountries(id, [code]))
            pins.add(code + "|" + id);
        }
      } else if (id) pins.add(id);
      else if (/^(GB|ZA|AU|WW):submitted-[0-9a-f-]{36}$/.test(value))
        pins.add(value);
    }
    return [...pins];
  } catch {
    return [];
  }
}
function getCountries(): string[] {
  try {
    const raw = JSON.parse(
      localStorage.getItem("clear-skies.countries") || "null",
    );
    const code =
      Array.isArray(raw) &&
      raw.find((id) => countries.some((c) => c.code === id));
    if (code) return [code];
  } catch {}
  return ["GB"];
}
function App() {
  const [live, setLive] = useState<Snapshot>(saved),
    [online, setOnline] = useState(false),
    [now, setNow] = useState(Date.now),
    [selected, setSelected] = useState(getCountries),
    [setup, setSetup] = useState(() => loadSetup(getCountries()[0])),
    [setupNotice, setSetupNotice] = useState(""),
    [homeFilters, setHomeFilters] = useState(emptyDirectoryFilters),
    [area, setArea] = useState("all"),
    [sector, setSector] = useState("all"),
    [level, setLevel] = useState("all"),
    [query, setQuery] = useState(""),
    [hash, setHash] = useState(location.hash),
    [storedPins, setPins] = useState(getPins),
    [hidden, setHidden] = useState(readHidden),
    [preferenceError, setPreferenceError] = useState(""),
    [theme, setTheme] = useState<ThemeId>(() => {
      const id = readTheme();
      applyTheme(id);
      return id;
    });
  // The fixed mobile navigation may wrap to more rows at enlarged text sizes.
  // Reserve its measured height so the final content remains reachable.
  useEffect(()=>{
    const nav=document.querySelector<HTMLElement>(".mobile-tabs");
    if(!nav)return;
    const update=()=>document.documentElement.style.setProperty("--mobile-nav-height",nav.getBoundingClientRect().height+"px");
    update();
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(update):null;
    observer?.observe(nav);
    // Some browsers do not fully honour scroll-padding when advancing keyboard
    // focus. After native scrolling settles, reveal only an obscured focused
    // control. Never change focus or keep scrolling after a pointer scroll.
    let pendingFrame=0;
    const reveal=(event:FocusEvent)=>{
      const target=event.target;
      if(!(target instanceof HTMLElement)||nav.contains(target)||target.closest("dialog[open]"))return;
      cancelAnimationFrame(pendingFrame);
      pendingFrame=requestAnimationFrame(()=>{
        if(document.activeElement!==target||!target.matches(":focus-visible"))return;
        const bar=nav.getBoundingClientRect();
        if(bar.height<=0||getComputedStyle(nav).position!=="fixed")return;
        const top=8,bottom=bar.top-8,box=target.getBoundingClientRect();
        if(bottom<=top||box.width<=0||box.height<=0)return;
        // Align an oversized control by its start; otherwise reveal it fully.
        if(box.height>bottom-top){
          if(box.top<top||box.top>=bottom)window.scrollBy({top:box.top-top,behavior:"instant"});
        }else if(box.bottom>bottom)window.scrollBy({top:box.bottom-bottom,behavior:"instant"});
        else if(box.top<top)window.scrollBy({top:box.top-top,behavior:"instant"});
      });
    };
    document.addEventListener("focusin",reveal);
    window.addEventListener("resize",update);
    return ()=>{cancelAnimationFrame(pendingFrame);document.removeEventListener("focusin",reveal);observer?.disconnect();window.removeEventListener("resize",update);document.documentElement.style.removeProperty("--mobile-nav-height");};
  },[]);
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLElement | null>(null),
    detailOrigin = useRef("");
  const replayRoute =
    /^#replay(?:\/([0-4]))?(?:\/(example-(?:[0-2]|za|au)))?$/.exec(hash);
  const example = !!replayRoute,
    frame = Number(replayRoute?.[1] || 0);
  const view: Snapshot = example ? replay.frames[frame] : live;
  const allPlaces: Place[] = example
    ? replay.places
    : [...livePlaces, ...(live.approvedPlaces || [])];
  const directory = allPlaces.filter(
    (p) =>
      (selected.includes(p.country) ||
        (!example && p.country === "WW" && p.id.startsWith("WW:submitted-"))) &&
      (example || !hidden.includes(p.id)),
  );
  const p = allPlaces
    .filter((p) => example || !hidden.includes(p.id))
    .find((p) =>
      example
        ? p.id === replayRoute?.[2]
        : [p.id, p.uid, p.country === "GB" ? p.oldId : null].some(
            (id) => id && hash === "#place/" + id,
          ),
    );
  const isGuide = hash === "#guide";
  const pageHash = p || isGuide ? detailOrigin.current : hash;
  const helpSection = helpRoute(pageHash, standalone);
  const help = helpSection === "help";
  const emergency = pageHash === "#emergency";
  const support = helpSection === "support";
  const feedback = helpSection === "feedback";
  const localArea =
    !standalone && reportAreas.find((a) => pageHash === "#local/" + a.id);
  const admin = !standalone && pageHash === "#admin";
  const companiesView = /^#companies(?:\/|$)/.test(pageHash);
  const useful = pageHash === "#useful";
  const browse = /^#places(?:\?|$)/.test(pageHash),
    personal = /^#personal(?:\/|$)/.test(pageHash),
    about = pageHash === "#about",
    manage =
      /^#providers(?:\?|$)/.test(pageHash) || pageHash === "#providers/request",
    open = !!p || isGuide;
  const times = example ? Date.parse(view.at) : now;
  // Expire an open Home at the same boundary as the independent monitor,
  // even between clock ticks or during a slow forecast request.
  useEffect(() => {
    if (!online) return;
    const expiry = Date.parse(live.at) + MAX_FORECAST_AGE;
    const remaining = expiry - Date.now();
    if (remaining <= 0 || remaining > MAX_FORECAST_AGE + 60000) return;
    const timer = setTimeout(() => setNow(Date.now()), remaining);
    return () => clearTimeout(timer);
  }, [live.at, online]);
  function toggleHidden(id: string) {
    const next = hidden.includes(id)
      ? hidden.filter((item) => item !== id)
      : [...hidden, id];
    setHidden(next);
    try {
      saveHidden(next);
      setPreferenceError("");
    } catch {
      setPreferenceError(
        "Changes apply for this session. The browser could not save them.",
      );
    }
  }
  const activeList = listFromHash(pageHash, selected[0]);
  const pins = pinsForLists(storedPins, selected);
  function toggle(id: string, lists: string[] = selected) {
    setPins((prev) => {
      const keys = companyIds.has(id)
        ? lists.map((code) => code + "|" + id)
        : [id];
      const target = companyIds.has(id)
        ? (lists.find(
            (code) => code === "WW" || companyMatchesCountries(id, [code]),
          ) || "WW") +
          "|" +
          id
        : id;
      const already = keys.some((key) => prev.includes(key));
      const next = already
        ? prev.filter((pin) => !keys.includes(pin))
        : [...prev, target];
      try {
        localStorage.setItem(pinKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }
  useEffect(() => {
    function nav(event: HashChangeEvent) {
      const from = new URL(event.oldURL).hash;
      if (!location.hash.startsWith("#place/") && location.hash !== "#guide")
        detailOrigin.current = "";
      else if (!from.startsWith("#place/") && from !== "#guide")
        detailOrigin.current =
          from === "#help" ||
          from === "#emergency" ||
          from === "#feedback" ||
          from === "#feedback/management" ||
          from === "#admin" ||
          reportAreas.some((a) => from === "#local/" + a.id) ||
          /^#providers(?:\?|$)/.test(from) ||
          from === "#providers/request" ||
          from === "#about" ||
          /^#places(?:\?|$)/.test(from) ||
          /^#(?:companies|personal)(?:\/|$)/.test(from)
            ? from
            : "";
      setHash(location.hash);
    }
    const remember = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('a[href^="#"]');
      if (a && !dialog.current?.open) opener.current = a;
    };
    const syncHidden = (e: StorageEvent) => {
      if (!e.key || e.key === pinKey) setPins(getPins());
      if (!e.key || e.key === hiddenPreference) setHidden(readHidden());
    };
    window.addEventListener("storage", syncHidden);
    window.addEventListener("hashchange", nav);
    document.addEventListener("click", remember);
    let alive = true;
    const c = new AbortController();
    async function update() {
      if (standalone) return;
      try {
        const res = await fetch("/api/forecast", {
          cache: "no-store",
          signal: c.signal,
        });
        if (!res.ok) throw Error();
        let v = await res.json();
        const hasSnapshot = !!v.at;
        if (
          !hasSnapshot &&
          Array.isArray(v.approvedPlaces) &&
          Array.isArray(v.rows)
        ) {
          const fallback = saved();
          const baseRows = fallback.rows.filter(
            (r) => !r.id.includes(":submitted-"),
          );
          v = {
            ...fallback,
            approvedPlaces: v.approvedPlaces,
            rows: [...baseRows, ...v.rows],
          };
        }
        if (!valid(v)) throw Error();
        if (alive) {
          setNow(Date.now());
          setLive(v);
          setOnline(hasSnapshot);
          try {
            localStorage.setItem(key, JSON.stringify(v));
          } catch {}
        }
      } catch {
        if (alive) setOnline(false);
      }
    }
    window.addEventListener("provider-published", update);
    void update();
    const syncClock = () => setNow(Date.now());
    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("pageshow", syncClock);
    const tick = setInterval(syncClock, 30000),
      refresh = setInterval(update, 60000);
    return () => {
      alive = false;
      window.removeEventListener("provider-published", update);
      c.abort();
      clearInterval(tick);
      clearInterval(refresh);
      document.removeEventListener("visibilitychange", syncClock);
      window.removeEventListener("pageshow", syncClock);
      window.removeEventListener("storage", syncHidden);
      window.removeEventListener("hashchange", nav);
      document.removeEventListener("click", remember);
    };
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) {
      d.close();
      const last = opener.current;
      const target = last?.isConnected
        ? last
        : last?.dataset.place
          ? document.querySelector<HTMLElement>(
              '[data-place="' + CSS.escape(last.dataset.place) + '"]',
            )
          : last;
      target?.focus({ preventScroll: true });
    }
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  useEffect(() => {
    if (
      !companiesView &&
      !browse &&
      !about &&
      !admin &&
      !feedback &&
      !support &&
      !help &&
      !emergency &&
      !localArea
    )
      return;
    document
      .getElementById(
        companiesView
          ? "companies-title"
          : localArea
            ? "local-title"
            : emergency
              ? "emergency-title"
              : help
              ? "help-title"
              : support
                ? "support-title"
                : feedback
              ? "feedback-title"
              : browse
                ? "browse-title"
                : about
                  ? "about-title"
                  : "admin-title",
      )
      ?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [companiesView, browse, about, admin, feedback, support, help, emergency, localArea]);
  useEffect(() => {
    if (hash === "#my-places") {
      const saved = document.getElementById("home-saved");
      if (saved instanceof HTMLDetailsElement) saved.open = true;
      document.getElementById("my-places")?.focus();
    }
  }, [hash]);
  function close() {
    const dest = example ? "#replay/" + frame : detailOrigin.current;
    history.replaceState(null, "", location.pathname + location.search + dest);
    setHash(dest);
  }
  function reset() {
    setArea("all");
    setSector("all");
    setLevel("all");
    setQuery("");
  }
  const collectionCurrent = example || forecastIsCurrent(view.at, times, online);
  const byId = new Map(view.rows.map((r) => [r.id, currentRow(r, times, collectionCurrent)]));
  const visible = allPlaces.filter((p) => example || !hidden.includes(p.id));
  const incidents = sharedIncidents(visible, byId);
  const inlineDirectory = example || standalone;
  const filtered = directory.filter(
    (p) =>
      (area === "all" || p.country === area) &&
      (sector === "all" || p.sector === sector) &&
      (level === "all" || byId.get(p.id)?.level === Number(level)) &&
      [p.name, ...p.news_aliases].some((n) =>
        n.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const pinned = example ? [] : directory.filter((p) => pins.includes(p.id));
  const pinnedCompanies = example
    ? []
    : livePlaces.filter(
        (p) =>
          p.country === "WW" &&
          pins.includes(p.id) &&
          !hidden.includes(p.id) &&
          (p.sector !== "companies" || companyMatchesCountries(p.id, selected)),
      );
  const regionalByService = new Map(
    directory
      .filter((p) => p.status)
      .map((p) => [p.name + "|" + p.status, p.id]),
  );
  const aliases = new Map<string, string>();
  const companyServices = visible.filter((p) => {
    if (
      p.sector !== "companies" ||
      !isServiceListing(p) ||
      !companyMatchesCountries(p.id, selected)
    )
      return false;
    const regional = p.status && regionalByService.get(p.name + "|" + p.status);
    if (!regional) return true;
    aliases.set(p.id, regional);
    return false;
  });
  const homePins = new Set(pins.map((id) => aliases.get(id) || id));
  const homeSaved = [
    ...directory,
    ...pinnedCompanies.filter((p) => !aliases.has(p.id)),
  ].filter((p) => homePins.has(p.id));
  function toggleHome(id: string) {
    const canonical = aliases.get(id) || id;
    const savedIds = pins.filter(
      (pin) => (aliases.get(pin) || pin) === canonical,
    );
    if (!savedIds.length) toggle(canonical);
    else savedIds.forEach((pin) => toggle(pin));
  }
  const countryRows = [...byId.values()].filter((r) =>
    directory.some((p) => p.id === r.id),
  );
  function changeCountry(code: string) {
    const next = [code];
    setHomeFilters(emptyDirectoryFilters);
    setSelected(next);
    try {
      if (localStorage.getItem(pinKey) === null)
        localStorage.setItem(pinKey, JSON.stringify(storedPins));
      localStorage.setItem("clear-skies.countries", JSON.stringify(next));
    } catch {}
    if (!next.includes(area)) setArea("all");
  }
  function applySetup(next: Setup, country: string, chosen: string[], candidates: Candidate[]) {
    const nextPins=addConfirmedPins(storedPins,chosen,candidates,country,allPlaces);
    setSetup(next);
    setPins(nextPins);
    changeCountry(country);
    const stored=putSetup(next);
    if(!setup.skipped)requestAnimationFrame(()=>document.getElementById("briefing-heading")?.focus());
    try {localStorage.setItem(pinKey,JSON.stringify(nextPins));if(!setup.skipped)setSetupNotice(stored?"Setup saved. Your chosen places are ready.":"Setup applies for this session; the browser could not save all preferences.");return stored;} catch {if(!setup.skipped)setSetupNotice("Setup applies for this session; the browser could not save all preferences.");return false;}
  }
  function changeRegion(region: string) {
    const next=updateConfirmedRegion(setup,selected[0],region);
    setSetup(next);putSetup(next);
  }
  function skipSetup() {
    const next={...setup,skipped:true};
    setSetup(next);const stored=putSetup(next);
    if(!setup.skipped)setSetupNotice(stored?"Setup skipped. Use the forecast or edit setup later.":"Setup skipped for this session; the browser could not save the preference.");
    if(!setup.skipped)requestAnimationFrame(()=>document.getElementById("briefing-heading")?.focus());
  }
  function drill(code: string, id: string) {
    if (!inlineDirectory) {
      setHomeFilters({ ...emptyDirectoryFilters, sector: id });
      requestAnimationFrame(() => {
        const directory = document.getElementById("home-directory");
        if (directory instanceof HTMLDetailsElement) directory.open = true;
        document.getElementById("services-title")?.focus();
      });
      return;
    }
    setArea(code);
    setSector(id);
    setLevel("all");
    setQuery("");
    requestAnimationFrame(() => {
      const heading = document.getElementById("list-heading");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "start" });
    });
  }
  function cards(ps: Place[]) {
    return (
      <div className="grid-cards">
        {ps.map((p) => (
          <Card
            key={p.id}
            p={p}
            r={byId.get(p.id)!}
            href={example ? "#replay/" + frame + "/" + p.id : "#place/" + p.id}
            now={times}
          />
        ))}
      </div>
    );
  }
  const row = p ? byId.get(p.id) : null;
  function replacePageHash(next: string) {
    history.replaceState(null, "", next);
    setHash(next);
  }
  const pageTitle = useful
    ? "useful-title"
    : emergency
    ? "emergency-title"
    : help
    ? "help-title"
    : support
    ? "support-title"
    : localArea
      ? "local-title"
      : feedback
        ? "feedback-title"
        : browse
          ? "browse-title"
          : about
            ? "about-title"
            : admin
              ? "admin-title"
              : companiesView
                ? "companies-title"
                : manage
                  ? "my-places-title"
                  : personal
                    ? "personal-title"
                    : inlineDirectory
                      ? "list-heading"
                      : "home-title";
  return (
    <>
      <a
        href={"#" + (pageTitle || "list-heading")}
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById(pageTitle || "list-heading")?.focus();
        }}
      >
        {useful
          ? "Skip to Useful today"
          : localArea
          ? "Skip to local reports"
          : emergency
            ? "Skip to emergency contacts"
            : help
            ? "Skip to help and feedback"
            : support
              ? "Skip to support"
              : feedback
            ? "Skip to feedback"
            : admin
              ? "Skip to provider requests"
              : about
                ? "Skip to About"
                : companiesView
                  ? "Skip to companies"
                  : manage
                    ? "Skip to My places"
                    : personal
                      ? "Skip to personal checks"
                      : inlineDirectory
                        ? "Skip to places"
                        : "Skip to forecast"}
      </a>
      <header>
        <div className="mast">
          <a className="brand" href="#" aria-label="Clear Skies forecast">
            <Mark />
            Clear Skies
          </a>
          <nav className="top-nav" aria-label="Main navigation">
            <a
              href="#"
              className={
                !localArea &&
                !useful &&
                !browse &&
                !companiesView &&
                !manage &&
                !about &&
                !example &&
                !admin &&
                !personal &&
                !support &&
                !feedback &&
                !help &&
                !emergency &&
                !isGuide
                  ? "current"
                  : ""
              }
            >
              Forecast
            </a>
            <a href="#useful" className={useful ? "current" : ""} aria-current={useful ? "page" : undefined}>Useful today</a>
            <a
              href="#personal"
              aria-current={personal ? "page" : undefined}
              className={personal ? "current" : ""}
            >
              Am I affected?
            </a>
            <a
              href="#providers"
              aria-current={manage ? "page" : undefined}
              className={manage ? "current" : ""}
            >
              My places
            </a>
            <a
              href="#places"
              className={browse ? "current" : ""}
              aria-current={browse ? "page" : undefined}
            >
              Browse
            </a>
            <a
              href="#about"
              className={about ? "current" : ""}
              aria-current={about ? "page" : undefined}
            >
              About
            </a>
            {!standalone && (
              <a href="#help" className={helpSection || emergency ? "current" : ""}
                aria-current={help ? "page" : support || feedback || emergency ? "location" : undefined}>
                Help &amp; feedback
              </a>
            )}
          </nav>
        </div>
      </header>
      <main className="wrap">
        {useful ? (
          <UsefulToday country={selected[0]} onCountryChange={changeCountry} />
        ) : localArea ? (
          <LocalReports key={localArea.id} area={localArea} />
        ) : emergency ? (
          <EmergencyContacts />
        ) : help ? (
          <HelpEntry />
        ) : support ? (
          <Support route={pageHash} />
        ) : feedback ? (
          <Feedback
            key={pageHash}
            management={pageHash === "#feedback/management"}
          />
        ) : admin ? (
          <ProviderAdmin
            coveragePanel={(token) =>
              <AdminCoverage
                token={token}
                onChecked={() => window.dispatchEvent(new Event("provider-published"))}
                places={allPlaces}
                rows={byId}
                snapshot={view.at}
                online={online}
              />
            }
            onPublish={() =>
              window.dispatchEvent(new Event("provider-published"))
            }
          />
        ) : about ? (
          <About />
        ) : browse ? (
          <Browse
            storedPins={storedPins}
            togglePin={toggle}
            selectedCountries={selected}
            setup={setup}
            upcoming={localPlaces}
            places={visible}
            rows={byId}
            incidents={incidents}
            hash={pageHash}
            onFilter={replacePageHash}
            now={times}
          />
        ) : personal ? (
          <Personal
            places={visible.filter(
              (p) =>
                p.sector !== "companies" ||
                companyMatchesCountries(p.id, selected),
            )}
            pins={[...pinned, ...pinnedCompanies].map((p) => p.id)}
            rows={byId}
            incidents={incidents}
            providerId={pageHash.split("/")[1]}
            now={times}
          />
        ) : manage ? (
          <>
            {!example && <GuidedSetup active={selected[0]} prefs={setup} allPlaces={allPlaces} hidden={hidden} pins={storedPins} rows={byId} now={times} onSave={applySetup} onSkip={skipSetup} full />}
            <FeedSettings
              selectedCountries={selected}
              sector={
                new URLSearchParams(pageHash.split("?")[1]).get("sector") || ""
              }
              setSector={(value) =>
                replacePageHash(
                  value
                    ? "#providers?sector=" + encodeURIComponent(value)
                    : "#providers",
                )
              }
              requestFocus={pageHash === "#providers/request"}
              places={allPlaces}
              rows={byId}
              incidents={incidents}
              hidden={hidden}
              storedPins={storedPins}
              togglePin={toggle}
              toggle={toggleHidden}
            />
            {preferenceError && <p role="alert">{preferenceError}</p>}
          </>
        ) : companiesView ? (
          <CompanyWatchlists
            activeList={activeList}
            hash={pageHash}
            onSearch={replacePageHash}
            rows={byId}
            pins={pinsForLists(storedPins, [activeList])}
            hidden={hidden}
            togglePin={(id) => toggle(id, [activeList])}
          />
        ) : (
          <>
            <div className="forecast-board">
              {!example && (
                <YourPlaces
                  notices={view.ukNotices}
                  key={selected[0]}
                  onRegion={changeRegion}
                  collectionCurrent={collectionCurrent}
                  collectedAt={view.at}
                  country={selected[0]}
                  places={visible}
                  rows={byId}
                  pins={[
                    ...new Set([
                      ...homePins,
                      ...pinsForLists(storedPins, ["WW"]),
                    ]),
                  ]}
                  region={setup.byCountry[selected[0]]?.region || ""}
                  now={times}
                  theme={theme}
                  onTheme={(id) => {
                    saveTheme(id);
                    setTheme(id);
                  }}
                  onCountry={changeCountry}
                  onTogglePin={toggleHome}
                />
              )}
              {example && (
              <section className="atlas-title">
                <div>
                  <p className="dateline">HOW TO READ A FORECAST</p>
                  <h1 id="home-title" tabIndex={-1}>Example forecast</h1>
                </div>
              </section>
              )}
              {example && (
                <div className="replay-bar">
                  <strong>These providers and reports are fictional.</strong>
                  <label>
                    Example level{" "}
                    <select
                      aria-label="Example level"
                      value={frame}
                      onChange={(e) => {
                        location.hash = "replay/" + e.target.value;
                      }}
                    >
                      {levels.map((s, i) => (
                        <option value={i} key={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                  <a href="#">Return to live forecast</a>
                </div>
              )}
              {!example && (
                <>
                  {setupNotice && <p role="status">{setupNotice}</p>}
                  {!standalone && (
                    <details className="briefing-details" id="home-directory">
                      <summary>Find or manage services and their sources</summary>
                    <ServiceDirectory
                      key={selected[0]}
                      country={
                        countries.find((c) => c.code === selected[0])!.name
                      }
                      places={[...directory, ...companyServices]}
                      pins={[...homePins]}
                      rows={byId}
                      toggle={toggleHome}
                      filters={homeFilters}
                      change={setHomeFilters}
                    />
                    </details>
                  )}
                </>
              )}
              <details className="briefing-details" open={example || standalone || undefined}>
                <summary>Country overview and all sector checks</summary>
              <div className="country-summaries">
                {countries
                  .filter((c) => selected.includes(c.code))
                  .map((c) => {
                    const members = directory.filter(
                      (p) => p.country === c.code,
                    );
                    const localIncidents = sharedIncidents(
                      members.filter(
                        (p) =>
                          countryLevel(byId.get(p.id)!) ===
                          byId.get(p.id)!.level,
                      ),
                      byId,
                    );
                    return (
                      <section key={c.code}>
                        <CountryOverview
                          code={c.code}
                          localReports={!example && !standalone}
                          members={members}
                          rows={byId}
                          incidents={localIncidents}
                          now={times}
                          drill={area + ":" + sector}
                          select={(id) => drill(c.code, id)}
                        />
                        {localIncidents.map((i) => (
                          <IncidentNote
                            key={i.key}
                            incident={i}
                            places={members}
                            pins={pins}
                            timezone={c.timezone}
                            replayFrame={example ? frame : undefined}
                          />
                        ))}
                      </section>
                    );
                  })}
              </div>
              </details>
            </div>
            <span className="sr-only" role="status" aria-live="polite">
              {collectionCurrent ? <>
                Forecast updated {view.at}.{" "}
                {countryRows.filter((r) => countryLevel(r) > 0).length} places
                with a reported change.
              </> : <>Forecast out of date. Current conditions unconfirmed.</>}
            </span>
            {inlineDirectory && (
              <section id="places">
                <div className="section-heading">
                  <a className="browse-companies" href="#companies">
                    Browse companies &amp; AI <Icon name="arrow" />
                  </a>
                  <div className="title-line">
                    <h2 id="list-heading" tabIndex={-1}>
                      {example ? "Example places" : "All places"}
                    </h2>
                    <span className="count">{filtered.length}</span>
                  </div>
                </div>
                {
                  <div className="search-tools">
                    <label>
                      Find a place
                      <input
                        type="search"
                        placeholder="Search a bank, shop or service"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <label>
                      Sector
                      <select
                        aria-label="Sector"
                        value={sector}
                        onChange={(e) => {
                          setArea("all");
                          setSector(e.target.value);
                        }}
                      >
                        <option value="all">
                          All sectors ({directory.length})
                        </option>
                        {sectors.map((s) => (
                          <option value={s.id} key={s.id}>
                            {s.name} (
                            {directory.filter((p) => p.sector === s.id).length})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Weather level
                      <select
                        aria-label="Weather level"
                        value={level}
                        onChange={(e) => setLevel(e.target.value)}
                      >
                        <option value="all">All levels</option>
                        {[-1, -2, -3, -4, 0, 1, 2, 3, 4].map((i) => (
                          <option value={i} key={i}>
                            {statusName(i)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                }
                {area !== "all" && (
                  <button className="pin" onClick={reset}>
                    Clear {area} sector filter
                  </button>
                )}
                {countries
                  .filter((c) => selected.includes(c.code))
                  .map((c) => {
                    const ps = filtered.filter((p) => p.country === c.code);
                    if (!ps.length) return null;
                    const reveal =
                      !!query || sector !== "all" || level !== "all";
                    const changing = (p: Place) =>
                      byId.get(p.id)!.level > 0 ||
                      byId.get(p.id)!.level === -3 ||
                      incidents.some((i) => i.ids.includes(p.id));
                    return (
                      <Disclosure
                        key={[
                          c.code,
                          sector,
                          level,
                          !!query,
                          area,
                          example,
                          frame,
                        ].join("/")}
                        title={c.name + " · " + ps.length}
                        initial={reveal || ps.some(changing)}
                        className="country-fold"
                      >
                        {sectors.map((s) => {
                          const ss = ps.filter((p) => p.sector === s.id);
                          if (!ss.length) return null;
                          const active = ss
                              .filter(changing)
                              .sort(
                                (a, b) =>
                                  byId.get(b.id)!.level - byId.get(a.id)!.level,
                              ),
                            quiet = ss.filter((p) => !changing(p));
                          return (
                            <Disclosure
                              key={s.id}
                              title={s.name + " · " + ss.length}
                              initial={reveal || active.length > 0}
                            >
                              {active.length > 0 && cards(active)}
                              {quiet.length > 0 &&
                                (reveal || !active.length ? (
                                  cards(quiet)
                                ) : (
                                  <Disclosure
                                    title={quiet.length + " other listings"}
                                    initial={false}
                                  >
                                    {cards(quiet)}
                                  </Disclosure>
                                ))}
                            </Disclosure>
                          );
                        })}
                      </Disclosure>
                    );
                  })}
                {filtered.some((p) => p.country === "WW") && (
                  <section>
                    <h3>Worldwide providers</h3>
                    {cards(filtered.filter((p) => p.country === "WW"))}
                  </section>
                )}
                {!example &&
                  query.trim() &&
                  findCompanies(query).some(
                    (c) =>
                      companyMatchesCountries("WW:" + c.id, selected) &&
                      !hidden.includes("WW:" + c.id),
                  ) && (
                    <p>
                      <a
                        href={
                          "#companies/all?q=" + encodeURIComponent(query.trim())
                        }
                      >
                        See company watchlist results for “{query.trim()}”
                      </a>
                    </p>
                  )}
                {!filtered.length && (
                  <div className="empty">
                    <h3>No matching places</h3>
                    <button className="primary" onClick={reset}>
                      Show all places
                    </button>
                  </div>
                )}
                {!example && (
                  <UpcomingPlaces
                    places={localPlaces.filter((p) =>
                      selected.includes(p.country),
                    )}
                  />
                )}
              </section>
            )}
          </>
        )}
      </main>
      <nav className="mobile-tabs" aria-label="Mobile shortcuts">
        {[
          ["#", "layers", "Home"],
          ["#providers", "pin", "My places"],
          ["#places", "book", "Browse"],
          ["#personal", "info", "Am I affected?"],
          ...(!standalone ? [["#help", "message", "Help & feedback"]] : []),
        ].map(([url, icon, label]) => (
          <a
            key={url}
            href={url}
            aria-current={
              (hash || "#") === url ||
              (hash === "#my-places" && url === "#") ||
              (browse && url === "#places") ||
              (personal && url === "#personal")
                ? "page"
                : (helpSection || emergency) && url === "#help" ? "location"
                : undefined
            }
          >
            <Icon name={icon} size={21} />
            <span className="mobile-tab-label">{label}</span>
          </a>
        ))}
      </nav>
      <footer>
        <div className="wrap footer-row">
          <span>
            <Mark /> Clear Skies
          </span>
          {!standalone && <a href="#help">Help &amp; feedback</a>}
          {!standalone && <a href="#admin">Provider admin</a>}
          <p>Not affiliated with these organisations.</p>
          <a href="#emergency">Emergency contacts</a>
          <a href="#guide">Weather guide</a>
          <a href="#useful">Useful today</a>
        </div>
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <article
          className={
            "dialog-card" +
            (p || isGuide ? " provider-sheet" : "") +
            (isGuide ? " weather-guide" : "")
          }
          key={hash}
        >
          <div className="dialog-top">
            <button className="back" onClick={close}>
              <Icon name="back" />
              {help
                ? "Back to Help & feedback"
                : feedback
                ? "Back to Feedback"
                : admin
                  ? "Back to Provider admin"
                  : browse
                    ? "Back to Browse"
                    : about
                      ? "Back to About"
                      : manage
                        ? "Back to My places"
                        : companiesView
                          ? "Back to Companies & AI"
                          : personal
                            ? "Back to Am I affected?"
                            : "Back to forecast"}
            </button>
            {!standalone && (
              <a className="dialog-feedback" href="#help">
                Help &amp; feedback
              </a>
            )}
            <button className="close" aria-label="Close" onClick={close}>
              <Icon name="close" />
            </button>
          </div>
          {isGuide ? (
            <Guide />
          ) : p && row ? (
            <Detail
              p={p}
              r={row}
              now={times}
              collectionCurrent={collectionCurrent}
              example={example}
              pinned={
                !pageHash
                  ? homePins.has(aliases.get(p.id) || p.id)
                  : pinsForLists(
                      storedPins,
                      companiesView ? [activeList] : selected,
                    ).includes(p.id)
              }
              toggle={() =>
                !pageHash
                  ? toggleHome(p.id)
                  : toggle(p.id, companiesView ? [activeList] : selected)
              }
              members={visible}
              incidents={incidents.filter((i) => i.ids.includes(p.id))}
              sectorNews={view.sectorNews[p.country + ":" + p.sector] || []}
            />
          ) : null}
        </article>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && !standalone && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
