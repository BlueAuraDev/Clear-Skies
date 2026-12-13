import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import places from "../shared/places.json";
import first from "../shared/first-forecast.json";
import { checked, when, explanations, levels, statusName } from "./types";
import type { Row, Place, Snapshot } from "./types";
import { Icon, Mark, Weather } from "./icons";
import sectors from "../shared/sectors.json";
import replay from "../shared/replay.json";
import { Personal } from "./Personal";
import "./style.css";

const standalone = location.protocol === "file:";
const key = "clear-skies.forecast.v2";
function valid(v: unknown): v is Snapshot {
  const f = v as Snapshot;
  return (
    f?.version === 2 &&
    Number.isFinite(Date.parse(f.at)) &&
    Array.isArray(f.rows) &&
    f.rows.length === places.filter((p) => !p.local).length &&
    places
      .filter((p) => !p.local)
      .every((p) =>
        f.rows.some(
          (r) =>
            r.id === p.id &&
            r.level >= -3 &&
            r.level <= 4 &&
            Array.isArray(r.sources) &&
            Array.isArray(r.news),
        ),
      )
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
        <small>This is a fictional provider notice in the replay.</small>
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
      aria-label={p.name + ", " + statusName(r.level) + ". View report"}
    >
      <div className="card-head">
        <Weather level={r.level} />
        <div>
          <span className="type">{p.category}</span>
          <h3>{p.name}</h3>
        </div>
        <span className="card-arrow">
          <Icon name="arrow" size={15} />
        </span>
      </div>
      <span className={"pill p" + r.level}>{statusName(r.level)}</span>
      <span className="coverage-label">{p.coverage}</span>
      <p className="card-summary">{r.summary}</p>
      <p className="action">{r.action}</p>
      <div className="checked">
        <Icon name="clock" size={14} />
        {checked(r.checkedAt, now)}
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
          <small>Leave out any personal details.</small>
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
function Detail({
  p,
  r,
  now,
  example = false,
  pinned,
  toggle,
  sectorNews,
}: {
  p: Place;
  r: Row;
  now: number;
  example: boolean;
  pinned: boolean;
  toggle: () => void;
  sectorNews: Row["news"];
}) {
  return (
    <>
      <div className="detail-intro">
        <Weather level={r.level} size={54} />
        <div>
          <div className="type">{p.category}</div>
          <h2 id="dialog-title">{p.name}</h2>
        </div>
      </div>
      <div className="inline-meta">
        <span className={"pill p" + r.level}>{statusName(r.level)}</span>
        <span className="coverage-label">{p.coverage}</span>
        <span>{r.confidence}</span>
      </div>
      {example ? (
        <p className="notice">Fictional replay · example sources</p>
      ) : (
        <button className="pin" aria-pressed={pinned} onClick={toggle}>
          {pinned ? "Remove from My places" : "Pin to My places"}
        </button>
      )}
      {p.watch && (
        <p className="notice">
          Sector watch. There is no public service page for this sector.
        </p>
      )}
      <p className="detail-lead">{r.summary}</p>
      <p className="checked">
        <Icon name="clock" />
        {checked(r.checkedAt, now)}
      </p>
      {r.partial && (
        <p className="notice">
          The latest check is incomplete. See the sources below for their last
          updates.
        </p>
      )}
      <section className="advice">
        <h3>Can I use it today?</h3>
        <p>
          {r.use === "yes"
            ? "The source says you can use it."
            : r.use === "partly"
              ? "Some parts may be unavailable."
              : r.use === "no"
                ? "The source says it is unavailable."
                : r.level === 0
                  ? "The sources checked have no recent report of a problem."
                  : "We do not have a full answer yet."}
        </p>
        <h3>What to do</h3>
        <p>{r.action}</p>
      </section>
      <section>
        <h3>What has been reported</h3>
        <p>{r.summary}</p>
        {r.evidence && <Outside url={r.evidence}>{r.source}</Outside>}
        <h3>What isn’t known yet</h3>
        <p>{r.unknown}</p>
      </section>
      <section>
        <h3>What’s being reported</h3>
        {r.news.length ? (
          <>
            <ul className="stories">
              {r.news.map((s) => (
                <li key={s.url}>
                  <small>
                    {s.source} ·{" "}
                    {when(s.date, { dateStyle: "medium", timeStyle: "short" })}
                  </small>
                  <Outside url={s.url}>{s.title}</Outside>
                </li>
              ))}
            </ul>
            <small>Headlines are the publisher’s own words.</small>
          </>
        ) : (
          <p>No matching headlines to show from the feeds checked.</p>
        )}
      </section>
      <section>
        <h3>Where this comes from</h3>
        <ul className="source-list">
          {r.sources.map((s) => (
            <li key={s.name}>
              <Outside url={s.url}>{s.name}</Outside>
              <small>
                {s.ok ? "" : "Latest check unavailable · "}
                {checked(s.checkedAt, now)} {s.attribution}
              </small>
            </li>
          ))}
        </ul>
        <Outside url={p.status || p.website}>
          {p.status ? "Official service page" : "Official website"}
        </Outside>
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
                  {s.source} · {when(s.date, { dateStyle: "medium" })}
                </small>
                <Outside url={s.url}>{s.title}</Outside>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!example && (
        <>
          <History id={p.id} />
          <p>
            <a className="out" href="#personal">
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
      <div className="type">
        <Icon name="book" /> Field guide
      </div>
      <h2 id="dialog-title">The weather guide</h2>
      <p className="guide-intro">
        Five levels show what the sources say and whether there’s anything to
        do.
      </p>
      {levels.map((name, i) => (
        <div className="guide-row" key={name}>
          <Weather level={i} />
          <div>
            <h3>{name}</h3>
            <p>{explanations[i]}</p>
          </div>
        </div>
      ))}
      <div className="guide-row">
        <Weather level={-1} />
        <div>
          <h3>Awaiting a check</h3>
          <p>
            We need a completed check before we can give this place a weather
            level.
          </p>
        </div>
      </div>
    </>
  );
}
function History({ id }: { id: string }) {
  const [entries, setEntries] = useState<
    { observed: string; summary: string }[]
  >([]);
  useEffect(() => {
    const c = new AbortController();
    if (!standalone)
      fetch("/api/history/" + encodeURIComponent(id), { signal: c.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((v) => {
          if (Array.isArray(v)) setEntries(v);
        })
        .catch(() => {});
    return () => c.abort();
  }, [id]);
  return entries.length ? (
    <section>
      <h3>Recent changes</h3>
      <ul className="stories">
        {entries.map((e) => (
          <li key={e.observed}>
            <small>
              {when(e.observed, { dateStyle: "medium", timeStyle: "short" })}
            </small>
            {e.summary}
          </li>
        ))}
      </ul>
    </section>
  ) : null;
}
const livePlaces = places.filter((p) => !p.local),
  pinKey = "clear-skies.pinned";
function getPins(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(pinKey) || "[]");
    return Array.isArray(v)
      ? v.filter((id) => livePlaces.some((p) => p.id === id))
      : [];
  } catch {
    return [];
  }
}
function App() {
  const [live, setLive] = useState<Snapshot>(saved),
    [online, setOnline] = useState(false),
    [now, setNow] = useState(Date.now),
    [sector, setSector] = useState("all"),
    [level, setLevel] = useState("all"),
    [query, setQuery] = useState(""),
    [hash, setHash] = useState(location.hash),
    [pins, setPins] = useState(getPins);
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLElement | null>(null);
  const replayRoute = /^#replay(?:\/([0-4]))?(?:\/(example-[0-2]))?$/.exec(
    hash,
  );
  const example = !!replayRoute,
    frame = Number(replayRoute?.[1] || 0);
  const view: Snapshot = example ? replay.frames[frame] : live;
  const directory: Place[] = example ? replay.places : livePlaces;
  const p = directory.find((p) =>
    example ? p.id === replayRoute?.[2] : hash === "#place/" + p.id,
  );
  const isGuide = hash === "#guide",
    personal = hash === "#personal",
    open = !!p || isGuide || personal;
  const times = example ? Date.parse(view.at) : now;
  function toggle(id: string) {
    setPins((prev) => {
      const next = prev.includes(id)
        ? prev.filter((s) => s !== id)
        : [...prev, id];
      try {
        localStorage.setItem(pinKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }
  useEffect(() => {
    function nav() {
      setHash(location.hash);
    }
    const remember = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('a[href^="#"]');
      if (a && !dialog.current?.open) opener.current = a;
    };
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
        const v = await res.json();
        if (!valid(v)) throw Error();
        if (alive) {
          setLive(v);
          setOnline(true);
          try {
            localStorage.setItem(key, JSON.stringify(v));
          } catch {}
        }
      } catch {
        if (alive) setOnline(false);
      }
    }
    void update();
    const tick = setInterval(() => setNow(Date.now()), 30000),
      refresh = setInterval(update, 60000);
    return () => {
      alive = false;
      c.abort();
      clearInterval(tick);
      clearInterval(refresh);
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
      const target = last?.dataset.place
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
  function close() {
    const dest = example ? "#replay/" + frame : "";
    history.replaceState(null, "", location.pathname + location.search + dest);
    setHash(dest);
  }
  function reset() {
    setSector("all");
    setLevel("all");
    setQuery("");
  }
  const byId = new Map(view.rows.map((r) => [r.id, r]));
  const filtered = directory.filter(
    (p) =>
      (example || sector === "all" || p.sector === sector) &&
      (example || level === "all" || byId.get(p.id)?.level === Number(level)) &&
      (example ||
        [p.name, ...p.news_aliases].some((n) =>
          n.toLowerCase().includes(query.trim().toLowerCase()),
        )),
  );
  const pinned = example ? [] : filtered.filter((p) => pins.includes(p.id));
  const groups = [
    { name: "My places", members: pinned },
    ...sectors.map((s) => ({
      name: s.name,
      members: filtered
        .filter((p) => p.sector === s.id && !pinned.includes(p))
        .sort(
          (a, b) =>
            (byId.get(b.id)?.level ?? -1) - (byId.get(a.id)?.level ?? -1),
        ),
    })),
  ].filter((g) => g.members.length);
  const row = p ? byId.get(p.id) : null;
  return (
    <>
      <a href="#places" className="skip">
        Skip to places
      </a>
      <header>
        <div className="mast">
          <a className="brand" href="#" aria-label="Clear Skies forecast">
            <Mark />
            Clear Skies
          </a>
          <nav aria-label="Main navigation">
            <a
              href="#"
              className={!example && !personal && !isGuide ? "current" : ""}
            >
              Forecast
            </a>
            <a href="#personal" className={personal ? "current" : ""}>
              Am I affected?
            </a>
            <a href="#guide">Weather guide</a>
          </nav>
          <span className="edition">
            <Icon name="pin" />
            United Kingdom
          </span>
        </div>
      </header>
      <main className="wrap">
        <section className="hero">
          <div className="hero-inner">
            <p className="dateline">
              <span />
              {example
                ? "Fictional example forecast"
                : when(view.at, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
            </p>
            <h1>{example ? "Forecast replay" : "Your daily forecast"}</h1>
            <p className="forecast-line">
              {view.daily.updates}{" "}
              {view.daily.updates === 1 ? "place has" : "places have"} a
              reported change.
            </p>
            <p className="sub-line">
              {view.daily.clear} with a clear service check · {view.daily.quiet}{" "}
              with no recent news reports
            </p>
            <p className="sub-line">
              {view.daily.pending} awaiting a check
              {view.daily.advisories
                ? " · " + view.daily.advisories + " with local notices"
                : ""}
            </p>
            <div className="hero-stamp">
              <Icon name="clock" />
              {example
                ? "Example time"
                : online && now - Date.parse(live.at) < 1800000
                  ? "Forecast updated"
                  : "Saved forecast"}{" "}
              · {when(view.at, { hour: "2-digit", minute: "2-digit" })} UK
            </div>
          </div>
        </section>
        <span className="sr-only" role="status" aria-live="polite">
          {"Forecast updated " +
            view.at +
            ". " +
            view.daily.updates +
            " places with a reported change."}
        </span>
        <div className="replay-bar">
          {example ? (
            <>
              <strong>Fictional replay</strong>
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
              <a href="#">Return to UK forecast</a>
            </>
          ) : (
            <>
              <span>{livePlaces.length} places · 13 sectors and Retail</span>
              <a href="#replay/0">Try the fictional replay →</a>
            </>
          )}
        </div>
        {view.groups.map((g) => (
          <div className="common" key={g.group}>
            <strong>
              {g.group} · {g.count} reports
            </strong>
            <p>{g.text}</p>
            <details>
              <summary>Provider updates</summary>
              {g.providers.map((v) => (
                <Outside key={v.name} url={v.url}>
                  {v.name}
                </Outside>
              ))}
            </details>
          </div>
        ))}
        <section id="places">
          <div className="section-heading">
            <div className="title-line">
              <h2>{example ? "Example places" : "Your places"}</h2>
              <span className="count">{filtered.length}</span>
            </div>
          </div>
          {!example && (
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
                  onChange={(e) => setSector(e.target.value)}
                >
                  <option value="all">All sectors ({livePlaces.length})</option>
                  {sectors.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name} (
                      {livePlaces.filter((p) => p.sector === s.id).length})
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
                  {[-1, -2, -3, 0, 1, 2, 3, 4].map((i) => (
                    <option value={i} key={i}>
                      {statusName(i)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {groups.map((g) => (
            <section className="place-group" key={g.name}>
              <h3>
                {g.name} <span className="count">{g.members.length}</span>
              </h3>
              {g.members.every((p) => p.watch) && (
                <p className="group-note">
                  Sector watch. There is no public service page for this sector.
                </p>
              )}
              <div className="grid-cards">
                {g.members.map((p) => (
                  <Card
                    key={p.id}
                    p={p}
                    r={byId.get(p.id)!}
                    href={
                      example
                        ? "#replay/" + frame + "/" + p.id
                        : "#place/" + p.id
                    }
                    now={times}
                  />
                ))}
              </div>
            </section>
          ))}
          {!groups.length && (
            <div className="empty">
              <h3>No matching places</h3>
              <button className="primary" onClick={reset}>
                Show all places
              </button>
            </div>
          )}
          {!example && (
            <details className="coming">
              <summary>Coming soon · 4 local services</summary>
              <p>
                Local councils, NHS trusts, police and ambulance services will
                appear when you can choose your area on this device.
              </p>
            </details>
          )}
        </section>
      </main>
      <footer>
        <div className="wrap footer-row">
          <span>
            <Mark /> Clear Skies
          </span>
          <p>Not affiliated with these organisations.</p>
          <a href="#guide">Weather guide</a>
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
        <article className="dialog-card" key={hash}>
          <div className="dialog-top">
            <button className="back" onClick={close}>
              <Icon name="back" />
              Back to forecast
            </button>
            <button className="close" aria-label="Close" onClick={close}>
              <Icon name="close" />
            </button>
          </div>
          {isGuide ? (
            <Guide />
          ) : personal ? (
            <Personal />
          ) : p && row ? (
            <Detail
              p={p}
              r={row}
              now={times}
              example={example}
              pinned={pins.includes(p.id)}
              toggle={() => toggle(p.id)}
              sectorNews={view.sectorNews[p.sector] || []}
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
