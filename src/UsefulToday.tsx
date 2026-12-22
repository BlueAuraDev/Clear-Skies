import { useEffect, useState, type ReactNode } from "react";
import "./useful-today.css";
import { foodAlertEvidence, foodDateStamp as stamp } from "../shared/food-alert-evidence.mjs";

type Source = { id:string; name:string; url:string; scope:string; license:string; attribution:string; state:"checked"|"unavailable"; checkedAt:string };
type BaseCard = { id:string; title:string; kind:string; scope:string; collected:string; action:string; source:string; url:string };
type FoodCard = BaseCard & { category:"food"; published?:string; updated?:string; listedDate?:string };
type DemandPoint = { mw:number; startUtc:string; endUtc:string };
type EnergyCard = BaseCard & { category:"energy"; targetDate:string; publication:string; peak:DemandPoint; trough:DemandPoint };
type Reference = { title:string; source:string; url:string; scope:string; detail:string };
type UsefulData = { version:1; country:string; checkedAt:string; cards:(FoodCard|EnergyCard)[]; sources:Source[]; references:Reference[] };
const names:Record<string,string> = { GB:"United Kingdom", AU:"Australia", ZA:"South Africa" };
const knownLink = (raw:string) => {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" ? u.href : undefined;
  } catch { return undefined; }
};
function External({url,children}: {url:string; children:ReactNode}) {
  const href = knownLink(url);
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : null;
}
const britishTime = (raw:string) => new Intl.DateTimeFormat("en-GB",{
  timeZone:"Europe/London",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short",
}).format(new Date(raw));
const validPoint=(p:DemandPoint)=>p && Number.isFinite(p.mw) && p.mw>0 && Number.isFinite(Date.parse(p.startUtc)) && Number.isFinite(Date.parse(p.endUtc));
function pointLine(label:string, point:DemandPoint) {
  return <p><strong>{label}: </strong>{britishTime(point.startUtc)} to {britishTime(point.endUtc)} · {point.mw.toLocaleString("en-GB")} MW</p>;
}

// The Home integration can use compact mode. It contains actionable verified items only:
// no news-only rows, reference links, or implied all-clear.
export function UsefulToday({country, compact=false, onCountryChange, example=false}: {
  country:string; compact?:boolean; onCountryChange?:(code:string)=>void; example?:boolean
}) {
  const [data,setData] = useState<UsefulData|null>(null);
  const [state,setState] = useState<"loading"|"ready"|"unavailable">("loading");
  useEffect(()=>{
    setData(null);
    if (example || location.protocol==="file:") { setState("unavailable"); return; }
    setState("loading");
    let alive=true, busy=false, active:AbortController|null=null;
    async function refresh() {
      if (busy || document.visibilityState==="hidden") return;
      busy=true; const ctrl=new AbortController(); active=ctrl;
      const timeout=window.setTimeout(()=>ctrl.abort(),35_000);
      try {
        const r=await fetch("/api/useful-today?country="+encodeURIComponent(country),{cache:"no-store",signal:ctrl.signal});
        if (!r.ok) throw Error("Unavailable");
        const json=await r.json() as UsefulData;
        if (json.version!==1 || json.country!==country || !Array.isArray(json.cards) || !Array.isArray(json.sources) || !Array.isArray(json.references) || json.cards.some(c=>c.category==="energy" && (!validPoint(c.peak)||!validPoint(c.trough)))) throw Error("Invalid data");
        // Reject stale snapshots rather than showing a previous browser result as today's advice.
        const age=Date.now()-Date.parse(json.checkedAt);
        if (!Number.isFinite(age) || age < -60_000 || age > 60_000) throw Error("Stale response");
        if (alive) {setData(json);setState("ready");}
      } catch {
        if (alive) {setData(null);setState("unavailable");}
      } finally {window.clearTimeout(timeout);busy=false;active=null;}
    }
    void refresh();
    const interval=window.setInterval(()=>void refresh(),5*60_000);
    const onVisible=()=>{if(document.visibilityState==="visible"){setData(null);setState("loading");void refresh();}};
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{alive=false;active?.abort();window.clearInterval(interval);document.removeEventListener("visibilitychange",onVisible);};
  },[country,example]);
  if (example) return null;
  // While switching region do not show last region's data.
  const current=data?.country===country?data:null;
  const food=current?.cards.filter(c=>c.category==="food")??[];
  const demand=current?.cards.filter(c=>c.category==="energy")??[];
  const cards=compact?[...food.slice(0,2),...demand.slice(0,1)]:[...food,...demand];
  const titleId=compact?"useful-home-title":"useful-title";
  const Heading=compact?"h2":"h1";
  const checked=current?.sources.filter(s=>s.state==="checked").length??0;
  const unavailable=current?.sources.filter(s=>s.state==="unavailable").length??0;
  const verifiedFood=food.filter(c=>current?.sources.some(s=>s.id===c.source&&s.state==="checked")).length;
  const verifiedDemand=demand.filter(c=>current?.sources.some(s=>s.id===c.source&&s.state==="checked")).length;
  const content=<section className={"useful-today"+(compact?" useful-compact":"")} aria-labelledby={titleId}>
    <div className="useful-heading">
      <div>
        <p className="eyebrow">Prepare · Food, shopping, energy &amp; water</p>
        <Heading id={titleId} tabIndex={-1}>Useful today</Heading>
        <p>What to check or plan for, separate from service health in {names[country]??country}.</p>
      </div>
      {compact?<a className="useful-more" href="#useful">All useful updates</a>:
        onCountryChange&&<label>Country <select value={country} onChange={e=>onCountryChange(e.target.value)}>{Object.entries(names).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>}
    </div>
    <div role="status" aria-live="polite" className="useful-state">
      {state==="loading" && !current ? "Checking official preparation sources…" :
       state==="unavailable" || !current ? "Preparation updates could not be checked. This is not an all-clear." :
       !current.sources.length ? "No automated preparation sources are connected for this country yet." :
       !cards.length ? "No preparation items were returned by the connected, limited checks. This is not an all-clear." :
       null}
      {current&&unavailable>0&&<p>Some preparation sources are unavailable; these results are incomplete.</p>}
    </div>
    {cards.length>0&&<ul className="useful-list">{cards.map(card=>{
      const source=current!.sources.find(s=>s.id===card.source);
      if (!source||source.state!=="checked") return null;
      return <li key={card.id} className="useful-card card">
        <p className="useful-kind">{card.kind}</p>
        <h3>{card.title}</h3>
        <p className="useful-scope">{card.category==="food"?foodAlertEvidence(card).scope:card.scope}</p>
        <p className="useful-action">{card.action}</p>
        {card.category==="food" ?
          <p className="useful-date">{foodAlertEvidence(card).dates}</p> :
          <div className="useful-forecast">
            <p><strong>Forecast for {stamp(card.targetDate)}, not observed demand.</strong></p>
            {pointLine("Highest forecast peak window",card.peak)}
            {pointLine("Lowest forecast trough window",card.trough)}
            <p>Published file: {card.publication}</p>
          </div>}
        <p className="useful-source"><External url={card.url}>{source.name} · {card.category==="food"?"Read the official notice":"View the forecast"}</External>
          {" · Collected "+stamp(card.collected)}</p>
        <p className="useful-attribution">{source.attribution} <External url={source.license}>Licence</External></p>
      </li>;
    })}</ul>}
    {compact && current&&food.length>2&&<p className="useful-more-row"><a href="#useful">{food.length-2} more sampled recall notices</a></p>}
    {!compact&&current&&<details className="useful-coverage">
      <summary>Sources and coverage{current.sources.length? " · "+checked+" of "+current.sources.length+" checked":""}</summary>
      <p>Only recent, limited recall samples and published demand forecasts where connected. These do not confirm current shop stock, local service availability or that food not listed is safe. Always use the official notice and product details.</p>
      {current.sources.map(s=><p key={s.id}><strong><External url={s.url}>{s.name}</External></strong> · {s.state==="checked"?"Publisher checked":"Unavailable"} · {stamp(s.checkedAt)}<br/>{s.scope}</p>)}
      {current.references.length>0&&<>
        <h3>Official places to check yourself</h3>
        <p>Reference only. These pages are not automated or today's alerts.</p>
        <ul className="useful-reference-list">{current.references.map(ref=><li key={ref.url}>
          <External url={ref.url}>{ref.title}</External><p>{ref.source} · {ref.scope}. {ref.detail}</p>
        </li>)}</ul>
      </>}
    </details>}
    {compact&&current&&<p className="useful-coverage-note">Limited sources only. Current stock and water rules are not automatically verified; <a href="#useful">see coverage and official links</a>.</p>}
  </section>;
  return compact ? <details className="briefing-details useful-home-disclosure">
    <summary>Useful today · {current ? verifiedFood+" sampled recall notices, "+verifiedDemand+" planning updates"+(unavailable?" · some checks unavailable":"") : state==="loading"?"checking sources":"checks unavailable"}</summary>
    {content}
  </details> : content;
}
