import { regions as setupRegions } from "../shared/onboarding.mjs";
import { countryRegions, morningBriefing, type BriefingGroup, type MorningItem } from "./morning-briefing";
import { clockText, type Place, type Row } from "./types";

const titles: Record<BriefingGroup, string> = {act:"Act now", prepare:"Prepare today", watch:"Keep watch"};
function Item({item, country}: {item:MorningItem;country:string}) {
  const area = item.geography.kind === "national" ? "Nationwide impact reported" :
    item.geography.kind === "regional" ? item.geography.regions.map(r => countryRegions[country]?.[r]).join(", ") + " · publisher covers this area, not necessarily your address" :
    "We cannot tell which local areas are affected";
  return <li className="briefing-item">
    <span className="briefing-area">{area}{item.saved ? " · Saved service" : ""}</span>
    <h4>{item.title}</h4><p>{item.detail}</p>
    <p><strong>What to do:</strong> {item.action}</p>
    <details className="briefing-source"><summary>Source and scope</summary><p>{item.scope}</p></details>
    <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">{item.source} ↗</a>
    <small>Checked {clockText(item.checkedAt, "UTC", true)}</small>
    {item.relatedSource && <p><a href={item.relatedSource.url} target="_blank" rel="noopener noreferrer">{item.relatedSource.name} ↗</a><small>Checked {clockText(item.relatedSource.checkedAt,"UTC",true)}</small></p>}
  </li>;
}
export function MorningBriefing({country,countryName,places,saved,rows,now,collectedAt,online,confirmedRegion,onRegionChange}:{
  country:string;countryName:string;places:Place[];saved:Place[];rows:Map<string,Row>;now:number;collectedAt:string;online:boolean;confirmedRegion:string;onRegionChange:(region:string)=>void;
}) {
  const options = countryRegions[country];
  const selectionOptions=setupRegions[country];
  const region=options?.[confirmedRegion]?confirmedRegion:"";
  const briefing = morningBriefing({country,selectedRegion:region,region:places,saved,rows,now,collectedAt,online});
  const headings: Record<string,string> = {national:countryName + "-wide",local:options ? (region ? options[region] + " and saved services" : "Saved services") : countryName + " and saved services", other:"Other " + countryName + " reports"};
  return <section className="morning-briefing" aria-labelledby="briefing-heading">
    <p className="eyebrow">Your morning briefing</p>
    <h2 id="briefing-heading" tabIndex={-1}>{!briefing.fresh ? "A current briefing is not available" : briefing.relevantTotal ? "What you may need to act on today" : "No verified actionable report for your selected area and services"}</h2>
    <p>{!briefing.fresh ? "The forecast is delayed or offline. Check official publishers directly before relying on service availability." : "Reports and practical steps for today. No reports does not mean every service is working."}</p>
    {selectionOptions && <div><label className="briefing-region">My {country==="AU"?"state or territory":"region"}
      <select value={Object.hasOwn(selectionOptions,confirmedRegion)?confirmedRegion:""} onChange={e=>onRegionChange(e.target.value)}>
        <option value="">Whole country / not sure</option>
        {Object.entries(selectionOptions).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label>{confirmedRegion&&!region&&<p>Region saved for suggested places. Regional incident matching is not yet verified for this selection; the briefing remains based on country and saved services.</p>}</div>}
    {briefing.fresh && <>
      <div className="briefing-section">
        <h3>For your country and selected places</h3>
        {briefing.sections.filter(s=>s.key!=="other" && (options||s.key==="local")).map(s=><p key={s.key} className="briefing-scope-count"><strong>{headings[s.key]}:</strong> {s.total ? s.total+" actionable report"+(s.total===1?"":"s") : "No actionable report verified"}</p>)}
        {briefing.relevantGroups.filter(g=>g.items.length).map(g=><div className={"briefing-group briefing-"+g.key} key={g.key}>
          <h4>{titles[g.key]}</h4>
          <ul>{g.items.map(item=><Item key={item.providerId+item.sourceUrl+item.title+item.detail} item={item} country={country}/>)}</ul>
          {g.additional>0 && <p>{g.additional} more reports. See service and source checks below.</p>}
        </div>)}
      </div>
      {briefing.sections.filter(s=>s.key==="other" && s.total>0).map(s=><details className="briefing-details briefing-other" key={s.key}>
        <summary>{headings[s.key]} ({s.total})</summary>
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
    <div className="briefing-coverage">
      <p>Forecast collected {clockText(collectedAt,"UTC",true)}.</p>
      {briefing.savedCount>0 && <p>{briefing.incomplete} of {briefing.savedCount} saved services lack a current verified service-status check.</p>}
      <p><a href="#emergency">Emergency contacts and official warnings</a>. {country==="AU" && <a href="https://www.nema.gov.au/about-us/media-centre/ausalert-now-operational" target="_blank" rel="noopener noreferrer">About AusAlert ↗</a>}</p>
    </div>
  </section>;
}
