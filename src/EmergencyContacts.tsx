import {useState} from "react";
import {emergencyDirectory, emergencyScope, telephoneLink, verifiedOn, type Contact, type OfficialLink} from "./emergency-directory";
function Links({links}:{links:OfficialLink[]}) {
  return <ul className="emergency-list">{links.map(l=><li key={l.url+l.label}>
    <a href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a><p>{l.scope}</p>
  </li>)}</ul>;
}
function Contacts({contacts}:{contacts:Contact[]}) {
  return <ul className="emergency-list">{contacts.map(c=><li key={c.number+c.label}>
    <strong>{c.label}</strong>{" · "}{telephoneLink(c) ? <a className="emergency-number" href={telephoneLink(c)}>{c.number}</a> : <span className="emergency-number">{c.number}</span>}
    <p>{c.scope}</p><a href={c.source} target="_blank" rel="noopener noreferrer">Official source ↗</a>
  </li>)}</ul>;
}
export function EmergencyDetails({country,region}:{country:string;region:string}) {
  const scope=emergencyScope(country,region);
  if(!scope.country) return <p>Choose the country you are physically in to see its verified numbers and official resources.</p>;
  return <>
    <section className="places-panel emergency-panel" aria-labelledby="emergency-national">
      <h2 id="emergency-national">{scope.country.name} · Immediate danger</h2>
      <Contacts contacts={scope.country.emergency}/>
    </section>
    <section className="places-panel emergency-panel" aria-labelledby="emergency-assistance">
      <h2 id="emergency-assistance">Non-emergency assistance and official warnings</h2>
      {scope.country.assistance.length>0 && <Contacts contacts={scope.country.assistance}/>}
      <Links links={scope.country.links}/>
    </section>
    {scope.region && <section className="places-panel emergency-panel" aria-labelledby="emergency-region">
      <h2 id="emergency-region">{scope.region.name} · Local contacts and warnings</h2>
      {scope.region.assistance && <><h3>Non-life-threatening assistance</h3><Contacts contacts={scope.region.assistance}/></>}
      <Links links={scope.region.links}/>
    </section>}
  </>;
}
export function EmergencyContacts() {
  // Travellers choose the place they are physically in; never use saved
  // forecast country, timezone or browser location for emergency numbers.
  const [country,setCountry]=useState(""), [region,setRegion]=useState("");
  const selected=emergencyScope(country,region).country;
  return <section className="feedback-page emergency-page" aria-labelledby="emergency-title">
    <div className="directory-heading">
      <h1 id="emergency-title" tabIndex={-1}>Emergency contacts and official warnings</h1>
      <p className="emergency-notice"><strong>If you are in immediate danger, call your local emergency services. Do not wait for Clear Skies or support.</strong></p>
      <p>Choose the country you are physically in now, not your usual or saved forecast country. If needed, choose its region. Clear Skies does not dispatch emergency services.</p>
      <p>Official contact information verified {verifiedOn}. Phone numbers are included in the app and do not depend on a current forecast. Official website links require a connection.</p>
    </div>
    <div className="places-panel emergency-selectors">
      <label>Current country <select value={country} onChange={e=>{setCountry(e.target.value);setRegion("");}}>
        <option value="">Choose your current country</option>
        {Object.entries(emergencyDirectory).map(([id,c])=><option key={id} value={id}>{c.name}</option>)}
      </select></label>
      {selected && <label>Current region (optional) <select value={region} onChange={e=>setRegion(e.target.value)}>
        <option value="">Choose a region</option>
        {Object.entries(selected.regions).map(([id,r])=><option key={id} value={id}>{r.name}</option>)}
      </select></label>}
    </div>
    <EmergencyDetails country={country} region={region}/>
    <p><a href="#">Back to forecast</a></p>
  </section>;
}
