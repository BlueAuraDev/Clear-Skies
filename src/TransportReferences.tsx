import { useState } from "react";
import { addReferencePair, brixtonReferencePairs, findTransportReferences, readTransportSelection, toggleTransportSelection, transportReferences, transportStorageKey, type TransportReference } from "./transport-references";

export function TransportReferences({ directoryQuery = "" }: { directoryQuery?: string }) {
  const [query,setQuery] = useState("");
  const [kind,setKind] = useState<"all"|"rail"|"bus">("all");
  const [ids,setIds] = useState<string[]>(()=>{
    try { return readTransportSelection(window.localStorage); } catch { return []; }
  });
  const [storageProblem,setStorageProblem] = useState(false);
  const matches=findTransportReferences(query,kind);
  const saved=transportReferences.filter(p=>ids.includes(p.id));
  const matchingDirectoryQuery = directoryQuery.trim() !== "" && findTransportReferences(directoryQuery).length > 0;
  const [opened,setOpened] = useState<boolean | null>(null);
  const open=opened ?? (matchingDirectoryQuery || saved.length>0);
  function save(next:string[]) {
    setIds(next);
    try { window.localStorage.setItem(transportStorageKey,JSON.stringify(next)); setStorageProblem(false); }
    catch { setStorageProblem(true); }
  }
  function toggle(id:string) { save(toggleTransportSelection(ids,id)); }
  function entry(p:TransportReference) {
    const checked=ids.includes(p.id);
    return <li key={p.id}>
      <label className="service-check">
        <input type="checkbox" checked={checked} onChange={()=>toggle(p.id)} aria-label={"Save transport reference "+p.name} />
      </label>
      <div>
        <strong>{p.name}</strong><br />
        <small>{p.direction} · {p.kind==="rail"?"Station code":"Stop ID"} {p.code}</small><br />
        <small>{p.kind==="rail"?"Operator":"Routes"}: {p.routes.join(", ")}</small><br />
        <small>Official reference only · {p.publisher} · Listing verified {p.listingVerifiedAt} · Not monitored</small><br />
        <a href={p.url} target="_blank" rel="noreferrer">Open {p.kind==="rail"?"National Rail departures":"TfL stop and arrivals"}</a>
      </div>
    </li>;
  }
  return <section className="places-panel transport-references" aria-labelledby="transport-reference-title">
    <h2 id="transport-reference-title">Find a station or bus stop</h2>
    <p>London pilot: seven verified references around Streatham Hill and Brixton. Save exact stops on this device. This is not full UK coverage, a live service check, or a monitoring subscription. Check the publisher for departures and disruptions.</p>
    <button type="button" className="text-button" aria-expanded={open} aria-controls="transport-reference-options" onClick={()=>setOpened(!open)}>{open?"Hide":"Browse"} pilot stations and stops{saved.length ? " · "+saved.length+" saved":""}</button>
    {open && <div id="transport-reference-options">
      <section aria-label="Example two-way bus reference groups">
        <h3>Streatham Hill ↔ Brixton</h3>
        <p>Choose both boarding stops for a verified route group. Returning from Brixton uses Stop P; these routes reach Streatham Hill Stop D. Other routes are not ruled out. These are reference links, not live journey advice.</p>
        {brixtonReferencePairs.map(pair=>{
          const outward=transportReferences.find(p=>p.id===pair.outbound)!;
          const returning=transportReferences.find(p=>p.id===pair.return)!;
          const both=ids.includes(pair.outbound)&&ids.includes(pair.return);
          return <div key={pair.id}><strong>Routes {pair.routes.join(", ")}</strong>
            <p>To Brixton: <a href={outward.url} target="_blank" rel="noreferrer">{outward.name}</a><br />
            From Brixton: <a href={returning.url} target="_blank" rel="noreferrer">{returning.name}</a></p>
            <button type="button" className="text-button" disabled={both} onClick={()=>save(addReferencePair(ids,pair.id))}>{both?"Both boarding stops saved":"Save both boarding stops for routes "+pair.routes.join(", ")}</button>
          </div>;
        })}
      </section>
      <div className="service-filters">
        <label>Find an exact transport place
          <input type="search" placeholder="Station, stop letter, ID or route" value={query} onChange={e=>setQuery(e.target.value)} />
        </label>
        <label>Transport type
          <select value={kind} onChange={e=>setKind(e.target.value as "all"|"rail"|"bus")}>
            <option value="all">All transport</option><option value="rail">Rail stations</option><option value="bus">Bus stops</option>
          </select>
        </label>
      </div>
      <p role="status">{matches.length} matching pilot references. Choose the stop letter and direction; similar names are separate places.</p>
      {saved.length>0 && <section aria-label="Saved transport references"><h3>Saved on this device</h3><ul className="service-list">{saved.map(entry)}</ul></section>}
      {matches.length>0?<ul className="service-list">{matches.filter(p=>!saved.some(s=>s.id===p.id)).map(entry)}</ul>:<p>No pilot places match. This does not mean your station or stop does not exist.</p>}
      {storageProblem && <p role="status">This browser could not save your selection. It will only last while this page is open.</p>}
      <p><small>Rail departures are not connected to Clear Skies: National Rail Darwin requires authorised access. Bus predictions and disruptions are not collected by this pilot.</small></p>
    </div>}
  </section>;
}
