import { useState } from "react";
import { countryRegions, morningBriefing, type BriefingGroup, type MorningItem } from "./morning-briefing";
import { clockText, type Place, type Row } from "./types";

const titles: Record<BriefingGroup, string> = {act:"Act now", prepare:"Prepare today", watch:"Keep watch"};
const regionKey = "clear-skies.briefing-regions.v1";
function loadRegions(): Record<string,string> {
  try {
    const value = JSON.parse(localStorage.getItem(regionKey) || "{}");
    return Object.fromEntries(Object.entries(value).filter(([c,r]) => typeof r === "string" && countryRegions[c]?.[r])) as Record<string,string>;
  } catch {return {};}
}
function Item({item, country}: {item:MorningItem;country:string}) {
  const area = item.geography.kind === "national" ? "Nationwide impact reported" :
    item.geography.kind === "regional" ? item.geography.regions.map(r => countryRegions[country]?.[r]).join(", ") + " · publisher area, check affected locality" :
    "Impact location not confirmed";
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
export function MorningBriefing({country,countryName,places,saved,rows,now,collectedAt,online}:{
  country:string;countryName:string;places:Place[];saved:Place[];rows:Map<string,Row>;now:number;collectedAt:string;online:boolean;
}) {
  const [regions,setRegions] = useState(loadRegions);
  const options = countryRegions[country];
  const region = options?.[regions[country]] ? regions[country] : "";
  const briefing = morningBriefing({country,selectedRegion:region,region:places,saved,rows,now,collectedAt,online});
  const changeRegion = (r:string) => {
    const next = {...regions,[country]:r};
    setRegions(next);
    try {localStorage.setItem(regionKey,JSON.stringify(next));} catch {}
  };
  const headings: Record<string,string> = {national:countryName + "-wide",local:options ? (region ? options[region] + " and saved services" : "Saved services") : countryName + " and saved services", other:"Other " + countryName + " reports"};
  return <section className="morning-briefing" aria-labelledby="briefing-heading">
    <p className="eyebrow">Your morning briefing</p>
    <p className="emergency-notice"><a href="#emergency">Emergency contacts and official warnings</a> · In immediate danger, contact your local emergency services directly.</p>
    <h2 id="briefing-heading">{!briefing.fresh ? "A current briefing is not available" : briefing.total ? "What you may need to act on today" : "No actionable report verified in current checks"}</h2>
    <p>{!briefing.fresh ? "The forecast is delayed or offline. Check official publishers directly before relying on service availability." : "Current reported impacts and practical next steps. Absence of a report is not confirmation that all services are working."}</p>
    {options && <label className="briefing-region">My state or territory
      <select value={region} onChange={e=>changeRegion(e.target.value)}>
        <option value="">Choose a state or territory</option>
        {Object.entries(options).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {briefing.fresh && briefing.sections.filter(s => options || s.key==="local").map(section => {
      if(section.key==="other" && !section.total) return null;
      const content = <><h3>{headings[section.key]}</h3>
        {section.key==="national" && <p>Only impacts explicitly confirmed across the country appear here.</p>}
        {section.key==="other" && <p>These may concern other regions or services whose impact location is not yet confirmed.</p>}
        {!section.total && <p>{section.key==="national" ? "No nationwide impact confirmed in these checks." : "No actionable report verified in this selection."}</p>}
        {section.groups.filter(g=>g.items.length).map(g=><div className={"briefing-group briefing-"+g.key} key={g.key}>
          <h4>{titles[g.key]}</h4>
          <ul>{g.items.map(item=><Item key={item.providerId+item.sourceUrl+item.title+item.detail} item={item} country={country}/>)}</ul>
          {g.additional>0 && <p>{g.additional} more reports. See service and source checks below.</p>}
        </div>)}
      </>;
      return section.key==="other" ? <details className="briefing-details briefing-other" key={section.key}><summary>{headings[section.key]} ({section.total})</summary><div className="briefing-section">{content}</div></details> : <div className="briefing-section" key={section.key}>{content}</div>;
    })}
    <div className="briefing-coverage">
      <p>Forecast collected {clockText(collectedAt,"UTC",true)}.</p>
      {briefing.savedCount>0 && <p>{briefing.incomplete} of {briefing.savedCount} saved services lack a current verified service-status check.</p>}
      <p>Clear Skies complements, not replaces, official emergency warnings. {country==="AU" && <a href="https://www.nema.gov.au/about-us/media-centre/ausalert-now-operational" target="_blank" rel="noopener noreferrer">About AusAlert ↗</a>}</p>
    </div>
  </section>;
}
