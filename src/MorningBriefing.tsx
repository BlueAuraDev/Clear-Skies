import { regions as setupRegions } from "../shared/onboarding.mjs";
import { countryRegions, morningBriefing, type BriefingGroup, type MorningItem } from "./morning-briefing";
import { clockText, type Place, type Row } from "./types";

const titles: Record<BriefingGroup, string> = {act:"Act now", prepare:"Prepare today", watch:"Keep watch"};
function Item({item, country}: {item:MorningItem;country:string}) {
  const area = item.emergencyAlertArea ? "Official alert area: "+item.emergencyAlertArea+" · check whether your location is affected" : item.geography.kind === "national" ? "Nationwide impact reported" :
    item.geography.kind === "regional" ? item.geography.regions.map(r => countryRegions[country]?.[r]).join(", ") + (item.geography.basis==="reported-impact" ? " · reported affected area, not necessarily your address" : " · publisher covers this area; affected locations vary") :
    "We cannot tell which local areas are affected";
  return <li className="briefing-item">
    <span className="briefing-area">{area}{item.saved ? " · Saved service" : ""}</span>
    <h4>{item.title}</h4><p>{item.detail}</p>
    <p><strong>What to do:</strong> {item.action}</p>
    {item.fireDistricts && <details className="briefing-source"><summary>Listed CFS districts ({item.fireDistricts.length})</summary><ul>{item.fireDistricts.map(d=><li key={d}>{d}</li>)}</ul></details>}
    <details className="briefing-source"><summary>Sources and check time</summary><p>{item.scope}</p>
    <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">{item.source} ↗</a>
    <small>Checked {clockText(item.checkedAt, "UTC", true)}</small>
    {item.relatedSource && <p><a href={item.relatedSource.url} target="_blank" rel="noopener noreferrer">{item.relatedSource.name} ↗</a><small>Checked {clockText(item.relatedSource.checkedAt,"UTC",true)}</small></p>}
    </details>
  </li>;
}
export function MorningBriefing({country,countryName,places,saved,rows,now,collectedAt,online,confirmedRegion,onRegionChange}:{
  country:string;countryName:string;places:Place[];saved:Place[];rows:Map<string,Row>;now:number;collectedAt:string;online:boolean;confirmedRegion:string;onRegionChange:(region:string)=>void;
}) {
  const options = countryRegions[country];
  const selectionOptions=setupRegions[country];
  const region=options?.[confirmedRegion]?confirmedRegion:"";
  const briefing = morningBriefing({country,selectedRegion:region,region:places,saved,rows,now,collectedAt,online});
  const otherHeading = "Other " + countryName + " reports";
  return <section className={"morning-briefing"+(briefing.relevantGroups[0].items.length?" has-urgent":"")} aria-labelledby="briefing-heading">
    <p className="eyebrow">Your morning briefing · {countryName}{selectionOptions?.[confirmedRegion] ? " · " + selectionOptions[confirmedRegion] : ""}</p>
    <p className="briefing-time">Forecast collected {clockText(collectedAt,"UTC",true)} · <a href="#emergency">Emergency contacts and official warnings</a></p>
    <h2 id="briefing-heading" tabIndex={-1}>{!briefing.fresh ? "A current briefing is not available" : briefing.relevantTotal ? "Today's actions" : "No confirmed problem to act on in these checks"}</h2>
    {!briefing.fresh ? <p>The forecast is delayed or offline. Check official publishers directly before relying on service availability.</p> : !briefing.relevantTotal&&<p>No reports does not mean every service is working.</p>}
    {briefing.fresh && <>
      <div className="briefing-section">
        <h3 className="sr-only">For your country and selected places</h3>
        <div className="briefing-indicators" role="group" aria-label="Today's reports">
          {briefing.relevantGroups.map(g=><span key={g.key} className={"briefing-indicator briefing-indicator-"+g.key}>
            <span aria-hidden="true">{g.key==="act"?"!":g.key==="prepare"?"◷":"◉"}</span><strong>{g.items.length}</strong><span className="briefing-indicator-label">{titles[g.key]}</span>
          </span>)}
          <span className="briefing-indicator">{briefing.savedCount>0 ? <><strong>{briefing.savedCount-briefing.incomplete}/{briefing.savedCount}</strong><span className="briefing-indicator-label">saved services with current status checks</span></> : <span className="briefing-indicator-label">No saved services</span>}</span>
        </div>
        {briefing.relevantGroups.filter(g=>g.items.length).map(g=><div className={"briefing-group briefing-"+g.key} key={g.key} id={"briefing-"+g.key}>
          <h4>{titles[g.key]}</h4>
          {g.key==="act" || g.items[0]?.fireDistricts ? <ul>{g.items.slice(0,1).map(item=><Item key={item.providerId+item.sourceUrl+item.title+item.detail} item={item} country={country}/>)}</ul> :
             <details className="briefing-details briefing-first"><summary>{g.items[0]?.title ?? "No report"}</summary><ul>{g.items.slice(0,1).map(item=><Item key={item.providerId+item.sourceUrl+item.title+item.detail} item={item} country={country}/>)}</ul></details>}
          {g.items.length>1 && <details className="briefing-details briefing-more"><summary>{g.items.length-1} more {titles[g.key].toLowerCase()} reports</summary><ul>{g.items.slice(1).map(item=><Item key={item.providerId+item.sourceUrl+item.title+item.detail} item={item} country={country}/>)}</ul></details>}
        </div>)}
      </div>
      {briefing.sections.filter(s=>s.key==="other" && s.total>0).map(s=><details className="briefing-details briefing-other" key={s.key}>
        <summary>{otherHeading} ({s.total}{s.groups[0].items.length>0?" · "+s.groups[0].items.length+" urgent":""}{s.groups.some(g=>g.items.some(i=>i.emergencyAlertArea))?" · official phone alert":""})</summary>
        <p>These concern other areas, or we cannot tell from the report whether your area is affected.</p>
        {s.groups.filter(g=>g.items.length).map(g=><div className={"briefing-group briefing-"+g.key} key={g.key}>
          <h4>{titles[g.key]}</h4><ul>{g.items.map(item=><Item key={item.providerId+item.sourceUrl+item.title+item.detail} item={item} country={country}/>)}</ul>
          {g.additional>0 && <p>{g.additional} more reports. See service and source checks below.</p>}
        </div>)}
      </details>)}
      {briefing.references.length>0 && <details className="briefing-details briefing-other">
        <summary>Local notices and maps ({briefing.references.length})</summary>
        <p>Official publishers list notices, but we cannot tell whether your address or route is affected. These are not confirmed problems for you.</p>
        <ul>{briefing.references.map(item=><li key={item.providerId+item.sourceUrl}>
          <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">{item.provider} · official notices ↗</a>
          <small> · Checked {clockText(item.checkedAt,"UTC",true)}</small>
        </li>)}</ul>
      </details>}
    </>}
    {selectionOptions && <details className="briefing-location" open={!confirmedRegion || undefined}><summary>Change your area</summary><label className="briefing-region">My {country==="AU"?"state or territory":"region"}
      <select value={Object.hasOwn(selectionOptions,confirmedRegion)?confirmedRegion:""} onChange={e=>onRegionChange(e.target.value)}>
        <option value="">Whole country / not sure</option>
        {Object.entries(selectionOptions).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label>{confirmedRegion&&!region&&<p>Your region is saved. We cannot yet match every report to this area; national and saved service reports remain available.</p>}</details>}
    <div className="briefing-coverage">
      {briefing.fresh&&briefing.relevantTotal>0&&<p>Other services may still have problems; these are limited checks.</p>}
      {briefing.savedCount>0 && <p>{briefing.incomplete} of {briefing.savedCount} saved services still need a current status check.</p>}
      {country==="AU" && <a href="https://www.nema.gov.au/about-us/media-centre/ausalert-now-operational" target="_blank" rel="noopener noreferrer">About AusAlert ↗</a>}
    </div>
  </section>;
}
