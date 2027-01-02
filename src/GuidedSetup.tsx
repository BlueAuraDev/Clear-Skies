import { displayCategory } from "./service-directory";
import {useState,useEffect} from "react";
import {COUNTRIES,countryNames,regions,storageKey,readSetup,initialSetup,saveSetup,postcodeCandidates,recommend,recommendedEssentialIds,personalProviderCandidates,type Setup,type Candidate} from "../shared/onboarding.mjs";
import postalAreas from "../shared/au-postal-areas.json";
import gbDistricts from "../shared/gb-postcode-districts.json";
import type {Place, Row} from "./types";
import { SourceSummary } from "./SourceSummary";
import { recommendationCoverage } from "./recommendation-coverage";
import "./guided-setup.css";
export function loadSetup(active:string):Setup {try{return initialSetup(localStorage.getItem(storageKey),localStorage.getItem("clear-skies.countries"),active,localStorage.getItem("clear-skies.briefing-regions.v1"));}catch{return readSetup(null,active);}}
export function putSetup(value:Setup){try{localStorage.setItem(storageKey,JSON.stringify(value));return true;}catch{return false;}}
function InstallGuide(){
 return <details className="setup-install"><summary>Install on iPhone, Android or desktop (optional)</summary>
  <p>Open this link in your browser. You can keep using it there; no app store, account or notification permission is needed.</p>
  <ul>
   <li><strong>iPhone or iPad · Safari:</strong> Open the page menu or Share, choose Add to Home Screen, turn on Open as Web App if shown, then Add. <a href="https://support.apple.com/en-gb/guide/iphone/iphea86e5236/ios" target="_blank" rel="noopener noreferrer">Apple instructions</a>.</li>
   <li><strong>Android · Chrome:</strong> Open the menu, choose Install and create shortcut (or Install app), then Install. <a href="https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid" target="_blank" rel="noopener noreferrer">Google instructions</a>.</li>
   <li><strong>Desktop · Chrome:</strong> Use the install icon or the menu's install option if offered. <a href="https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DDesktop" target="_blank" rel="noopener noreferrer">Google instructions</a>.</li>
   <li><strong>Mac · Safari:</strong> Share → Add to Dock, or File → Add to Dock, then Add. <a href="https://support.apple.com/en-gb/104996" target="_blank" rel="noopener noreferrer">Apple instructions</a>.</li>
  </ul>
  <p>Menu labels vary by browser/version. If the install option does not appear, bookmark this site and continue using the browser. Browser and installed-app storage may differ; setup preferences stay on the device and are not synced.</p>
 </details>;
}
export function CountrySwitch({active,prefs,change}:{active:string;prefs:Setup;change:(country:string)=>void}){
 const saved=COUNTRIES.filter(c=>prefs.savedCountries.includes(c)||c===active);
 return <nav className="setup-countries" aria-label="Saved forecast countries">{saved.map(c=>
  <button key={c} type="button" aria-pressed={c===active} onClick={()=>change(c)}>{countryNames[c]}</button>
 )}</nav>;
}
export function GuidedSetup({active,prefs,allPlaces,hidden,pins,rows,now,onSave,onSkip,full=false}:{
 active:string;prefs:Setup;allPlaces:Place[];hidden:string[];pins:string[];rows:Map<string,Row>;now:number;
 onSave:(prefs:Setup,country:string,chosen:string[],candidates:Candidate[])=>boolean;
 onSkip:()=>void;full?:boolean;
}){
 const [open,setOpen]=useState(full||!prefs.skipped);
 const [country,setCountry]=useState(active);
 const [saved,setSaved]=useState([...prefs.savedCountries]);
 const [region,setRegion]=useState(prefs.byCountry[active]?.region??"");
 const [chosenInterests,setInterests]=useState<string[]>(prefs.byCountry[active]?.interests??[]);
 const [postcode,setPostcode]=useState("");
 const [chosen,setChosen]=useState<string[]>([]);
 const [message,setMessage]=useState("");
 const [personalChosen,setPersonalChosen]=useState<string[]>([]);
 const [personalQuery,setPersonalQuery]=useState("");
 const [personalType,setPersonalType]=useState("");
 useEffect(()=>{setCountry(active);setRegion(prefs.byCountry[active]?.region??"");setInterests(prefs.byCountry[active]?.interests??[]);setPostcode("");setChosen([]);setPersonalChosen([]);setPersonalQuery("");setPersonalType("");setSaved([...prefs.savedCountries]);},[active,prefs]);
 function selectCountry(c:string){setCountry(c);setRegion(prefs.byCountry[c]?.region??"");setInterests(prefs.byCountry[c]?.interests??[]);setPostcode("");setChosen([]);setPersonalChosen([]);setPersonalQuery("");setPersonalType("");setMessage("");}
 const lookup=postcodeCandidates(country,postcode,country==="GB"?gbDistricts.groups:postalAreas.groups);
 const allEssentials=recommend(country,region,[],allPlaces,hidden);
 const candidates=allEssentials.filter(c=>!c.optionalProvider);
 const suggestedProviders=allEssentials.filter(c=>c.optionalProvider);
 const standardIds=recommendedEssentialIds(candidates,pins);
 const chosenSet=new Set(chosen);
 const personal=personalProviderCandidates(country,allPlaces,hidden).filter(c=>!allEssentials.some(r=>r.id===c.id));
 const categories=[...new Set(personal.map(c=>displayCategory(c.category)))].sort();
 const filteredPersonal=personalQuery.trim()||personalType ? personal.filter(c=>(!personalType||displayCategory(c.category)===personalType)&&(!personalQuery.trim()||(c.name+" "+c.category).toLowerCase().includes(personalQuery.trim().toLowerCase()))) : [];
 const personalResults=filteredPersonal.slice(0,12);
 function toggleChoice(id:string,checked:boolean){setChosen(old=>checked?[...new Set([...old,id])]:old.filter(x=>x!==id));}
 function togglePersonal(id:string,checked:boolean){setPersonalChosen(old=>checked?[...new Set([...old,id])]:old.filter(x=>x!==id));}
 function chooseRegion(r:string){setRegion(r);setChosen(old=>old.filter(id=>allEssentials.some(c=>c.id===id&&c.scope!=="Regional candidate")));}
 function save(){
  const updated=saveSetup(prefs,{country,savedCountries:saved,region,selectedInterests:chosenInterests});
  const success=onSave(updated,country,[...chosen,...personalChosen],[...allEssentials,...personal]);
  setPostcode("");setChosen([]);setPersonalChosen([]);setPersonalQuery("");setPersonalType("");setMessage(success?"Setup saved on this device. Your other saved countries and places are unchanged.":"Setup applies for this session; the browser could not save all preferences.");setOpen(full);
 }
 return <section className="guided-setup card" aria-labelledby={full?"settings-setup-title":"home-setup-title"}>
  <div className="setup-intro">
   <h2 id={full?"settings-setup-title":"home-setup-title"}>{prefs.skipped?"Edit your places and countries":"Make Clear Skies yours"}</h2>
   <p>Choose a country and region, then review our recommended essential updates. Add your own providers if you want. Nothing is saved until you confirm.</p>
   {!open || prefs.skipped ? <button type="button" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?"Hide setup":prefs.skipped?"Edit setup":"Get started"}</button> : null}
   {open&&<button type="button" className="setup-skip" onClick={()=>{setPostcode("");setChosen([]);setPersonalChosen([]);onSkip();setOpen(false);setMessage("Setup skipped. Your forecast and current places are unchanged.");}}>Skip for now</button>}
   <p><a href="#emergency">Emergency contacts and official warnings</a></p>
   <InstallGuide/>
  </div>
  {open&&<div className="setup-steps">
   <fieldset><legend>1. Countries you follow</legend>
    <p>Follow as many as you like. The forecast shows one active country at a time; changing countries keeps their places and confirmed regions.</p>
    {COUNTRIES.map(c=><label key={c} className="setup-check"><input type="checkbox" checked={saved.includes(c)||country===c} disabled={country===c} onChange={e=>setSaved(old=>e.target.checked?[...new Set([...old,c])]:old.filter(x=>x!==c))}/> {countryNames[c]}{country===c?" (being set up)":""}</label>)}
    <label>Set up and show this country
     <select value={country} onChange={e=>selectCountry(e.target.value)}>{COUNTRIES.map(c=><option key={c} value={c}>{countryNames[c]}</option>)}</select>
    </label>
   </fieldset>
   <fieldset><legend>2. Your region (optional)</legend>
    {(country==="AU"||country==="GB")?<>
     <label>{country==="AU"?"Australian postcode (optional)":"Great Britain postcode district (optional, first part only)"}<input type="text" inputMode={country==="AU"?"numeric":"text"} autoComplete="off" maxLength={country==="AU"?4:8} value={postcode} onChange={e=>setPostcode(e.target.value)} placeholder={country==="AU"?"e.g. 4000":"e.g. NW1"} /></label>
     <div aria-live="polite" role="status">
      {lookup.state==="unsupported"?"Northern Ireland postcode lookup is not licensed in this build. Choose Northern Ireland manually.":lookup.state==="invalid"?(country==="AU"?"Enter four digits, or select a region manually.":"Enter a valid postcode district such as NW1, or select a region manually."):lookup.state==="unknown"?"No reliably mapped statistical postcode area or district; select a region yourself.":lookup.state==="matched"?<>
       <p>{lookup.regions.length>1?"This approximate area crosses regional borders. Choose your region:":"Suggested region. Confirm it before saving:"}</p>
       {lookup.regions.map(r=><button key={r} type="button" className="setup-region" aria-pressed={region===r} onClick={()=>chooseRegion(r)}>{regions[country][r]}</button>)}
      </>:null}
     </div>
     {country==="AU"?<p className="setup-note">{postalAreas.attribution} {postalAreas.edition}. <a href={postalAreas.source} target="_blank" rel="noopener noreferrer">Data</a> · <a href={postalAreas.license} target="_blank" rel="noopener noreferrer">Licence</a>. Statistical Postal Areas are approximate, may exclude postcodes and cannot identify a supplier or address.</p>:
     <p className="setup-note">{gbDistricts.attribution.join(" ")} {gbDistricts.edition}. <a href={gbDistricts.source} target="_blank" rel="noopener noreferrer">OS data</a> · <a href={gbDistricts.regionLookup} target="_blank" rel="noopener noreferrer">ONS lookup</a> · <a href={gbDistricts.license} target="_blank" rel="noopener noreferrer">Licence</a>. This uses only the outward district; it does not validate your full postcode or address. Northern Ireland and uncertain districts use manual selection.</p>}
    </>:<p>Local postcode lookup is not available for {countryNames[country]} in this build. Choose a region manually; no postcode or address is requested.</p>}
    <label>Confirm your region<select value={region} onChange={e=>chooseRegion(e.target.value)}><option value="">Whole country / not sure</option>{Object.entries(regions[country]).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
    <p className="setup-note">Postcode checks stay entirely in this browser; only your confirmed region is saved. For exact address coverage use the provider's own checker.</p>
   </fieldset>
   <fieldset><legend>3. Recommended essential updates</legend>
    <p>We suggest public safety, weather, travel, energy and government information for your country and region. Some are news only or not checked yet. This app does not replace official emergency alerts.</p>
    <button type="button" disabled={!standardIds.length||standardIds.every(id=>chosenSet.has(id))} onClick={()=>setChosen(old=>[...new Set([...old,...standardIds])])}>Select recommended essentials ({standardIds.length})</button>
    <p role="status">{chosen.filter(id=>standardIds.includes(id)).length} recommended updates selected to review. Save below to confirm, or untick any you do not want.</p>
    {candidates.length===0?<p>No matching recommendations are available; you can still choose personal services below.</p>:<>
     {["National and broader-area essentials","Regional essentials"].map((name,i)=>{
      const list=candidates.filter(c=>i===1?c.scope==="Regional candidate":c.scope!=="Regional candidate");
      return list.length?<div key={name} className="setup-essential-group"><h3>{name}</h3><ul className="setup-suggestions">{list.map(c=><li key={c.id}><label className="setup-check">
       <input type="checkbox" checked={pins.includes(c.id)||chosenSet.has(c.id)} disabled={pins.includes(c.id)} onChange={e=>toggleChoice(c.id,e.target.checked)}/>
       <span><strong>{c.name}</strong>{pins.includes(c.id)?" · Already in My places":""}<small>{c.scope} · {c.why}<br/>{recommendationCoverage(c.coverage,rows.get(c.id),now)}</small></span>
      </label><details className="setup-source"><summary>Source and last check</summary><SourceSummary row={rows.get(c.id)}/><a href={"#place/"+c.id}>Provider report</a></details></li>)}</ul></div>:null;
     })}
    </>}
    {region&&!candidates.some(c=>c.scope==="Regional candidate")&&<p>No verified regional recommendation is ready for this region. Country-wide information remains available.</p>}
    <p>Leave these unselected if you wish. Your existing saved places stay unchanged.</p>
   </fieldset>
   <fieldset><legend>4. Add services you use (optional)</legend>
    <p>Choose just your own bank, energy, water, mobile, broadband, travel or shopping services. We do not guess your providers.</p>
    {suggestedProviders.length>0&&<div className="setup-essential-group"><h3>Possible providers for your area</h3><p>These are not part of the recommended selection. Only tick suppliers you actually use.</p><ul className="setup-suggestions">{suggestedProviders.map(c=><li key={c.id}><label className="setup-check"><input type="checkbox" checked={pins.includes(c.id)||chosenSet.has(c.id)} disabled={pins.includes(c.id)} onChange={e=>toggleChoice(c.id,e.target.checked)}/><span><strong>{c.name}</strong>{pins.includes(c.id)?" · Already in My places":""}<small>{c.why}<br/>{recommendationCoverage(c.coverage,rows.get(c.id),now)}</small></span></label><details className="setup-source"><summary>Source and last check</summary><SourceSummary row={rows.get(c.id)}/><a href={"#place/"+c.id}>Provider report</a></details></li>)}</ul></div>}
    <label>Service type<select value={personalType} onChange={e=>setPersonalType(e.target.value)}><option value="">All types</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Find a provider<input type="search" value={personalQuery} onChange={e=>setPersonalQuery(e.target.value)} placeholder="Search by provider name"/></label>
    {!personalQuery.trim()&&!personalType?<p>Choose a service type or search by name to see available providers.</p>:<>
     {personalResults.length?<ul className="setup-suggestions">{personalResults.map(c=><li key={c.id}><label className="setup-check">
       <input type="checkbox" checked={pins.includes(c.id)||personalChosen.includes(c.id)} disabled={pins.includes(c.id)} onChange={e=>togglePersonal(c.id,e.target.checked)}/>
       <span><strong>{c.name}</strong>{pins.includes(c.id)?" · Already in My places":""}<small>{displayCategory(c.category)} · {recommendationCoverage(c.coverage,rows.get(c.id),now)}</small></span>
      </label></li>)}</ul>:<p>No matching providers in this country's directory.</p>}
     {filteredPersonal.length>12&&<p>Showing 12 of {filteredPersonal.length}; narrow your search to find another provider.</p>}
    </>}
    {personalChosen.length>0&&<div><p aria-live="polite">{personalChosen.length} additional service{personalChosen.length===1?"":"s"} selected.</p><ul className="setup-selected">{personal.filter(c=>personalChosen.includes(c.id)).map(c=><li key={c.id}>{c.name} <button type="button" onClick={()=>togglePersonal(c.id,false)} aria-label={"Remove "+c.name}>Remove</button></li>)}</ul></div>}
    <p><a href="#providers">Manage your providers in My places later</a>. This step can be left blank.</p>
   </fieldset>
   <div className="setup-actions"><button className="primary" type="button" onClick={save}>Save setup and selected places</button></div>
  </div>}
  <p role="status" aria-live="polite">{message}</p>
 </section>;
}
