import {useState,useEffect} from "react";
import {COUNTRIES,countryNames,regions,interests,storageKey,readSetup,initialSetup,saveSetup,postcodeCandidates,recommend,type Setup,type Candidate} from "../shared/onboarding.mjs";
import postalAreas from "../shared/au-postal-areas.json";
import gbDistricts from "../shared/gb-postcode-districts.json";
import type {Place} from "./types";
import "./guided-setup.css";
export function loadSetup(active:string):Setup {try{return initialSetup(localStorage.getItem(storageKey),localStorage.getItem("clear-skies.countries"),active,localStorage.getItem("clear-skies.briefing-regions.v1"));}catch{return readSetup(null,active);}}
export function putSetup(value:Setup){try{localStorage.setItem(storageKey,JSON.stringify(value));return true;}catch{return false;}}
function InstallGuide(){
 return <details className="setup-install"><summary>Install Clear Skies on your device (optional)</summary>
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
export function GuidedSetup({active,prefs,allPlaces,hidden,pins,onSave,onSkip,full=false}:{
 active:string;prefs:Setup;allPlaces:Place[];hidden:string[];pins:string[];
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
 useEffect(()=>{setCountry(active);setRegion(prefs.byCountry[active]?.region??"");setInterests(prefs.byCountry[active]?.interests??[]);setPostcode("");setChosen([]);setSaved([...prefs.savedCountries]);},[active,prefs]);
 function selectCountry(c:string){setCountry(c);setRegion(prefs.byCountry[c]?.region??"");setInterests(prefs.byCountry[c]?.interests??[]);setPostcode("");setChosen([]);setMessage("");}
 const lookup=postcodeCandidates(country,postcode,country==="GB"?gbDistricts.groups:postalAreas.groups);
 const candidates=recommend(country,region,chosenInterests,allPlaces,hidden);
 const chosenSet=new Set(chosen);
 const unpinned=candidates.filter(c=>!pins.includes(c.id));
 function save(){
  const updated=saveSetup(prefs,{country,savedCountries:saved,region,selectedInterests:chosenInterests});
  const success=onSave(updated,country,chosen,candidates);
  setPostcode("");setChosen([]);setMessage(success?"Setup saved on this device. Your other saved countries and places are unchanged.":"Setup applies for this session; the browser could not save all preferences.");setOpen(full);
 }
 return <section className="guided-setup card" aria-labelledby={full?"settings-setup-title":"home-setup-title"}>
  <div className="setup-intro">
   <h2 id={full?"settings-setup-title":"home-setup-title"}>{prefs.skipped?"Edit your places and countries":"Make Clear Skies yours"}</h2>
   <p>Pick a country and optional region, choose what matters, then review suggested places. You can skip and use the forecast immediately.</p>
   <button type="button" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?"Hide setup":prefs.skipped?"Edit setup":"Get started"}</button>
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
     <label>{country==="AU"?"Australian postcode (optional)":"Great Britain postcode district (optional, first part only)"}<input type="text" inputMode={country==="AU"?"numeric":"text"} autoComplete="off" maxLength={country==="AU"?4:8} value={postcode} onChange={e=>setPostcode(e.target.value)} placeholder={country==="AU"?"e.g. 4000":"e.g. SW2"} /></label>
     <div aria-live="polite" role="status">
      {lookup.state==="unsupported"?"Northern Ireland postcode lookup is not licensed in this build. Choose Northern Ireland manually.":lookup.state==="invalid"?(country==="AU"?"Enter four digits, or select a region manually.":"Enter a valid postcode district such as SW2, or select a region manually."):lookup.state==="unknown"?"No reliably mapped statistical postcode area or district; select a region yourself.":lookup.state==="matched"?<>
       <p>{lookup.regions.length>1?"This approximate area crosses regional borders. Choose your region:":"Suggested region. Confirm it before saving:"}</p>
       {lookup.regions.map(r=><button key={r} type="button" className="setup-region" aria-pressed={region===r} onClick={()=>{setRegion(r);setChosen([]);}}>{regions[country][r]}</button>)}
      </>:null}
     </div>
     {country==="AU"?<p className="setup-note">{postalAreas.attribution} {postalAreas.edition}. <a href={postalAreas.source} target="_blank" rel="noopener noreferrer">Data</a> · <a href={postalAreas.license} target="_blank" rel="noopener noreferrer">Licence</a>. Statistical Postal Areas are approximate, may exclude postcodes and cannot identify a supplier or address.</p>:
     <p className="setup-note">{gbDistricts.attribution.join(" ")} {gbDistricts.edition}. <a href={gbDistricts.source} target="_blank" rel="noopener noreferrer">OS data</a> · <a href={gbDistricts.regionLookup} target="_blank" rel="noopener noreferrer">ONS lookup</a> · <a href={gbDistricts.license} target="_blank" rel="noopener noreferrer">Licence</a>. This uses only the outward district; it does not validate your full postcode or address. Northern Ireland and uncertain districts use manual selection.</p>}
    </>:<p>Local postcode lookup is not available for {countryNames[country]} in this build. Choose a region manually; no postcode or address is requested.</p>}
    <label>Confirm your region<select value={region} onChange={e=>{setRegion(e.target.value);setChosen([]);}}><option value="">Whole country / not sure</option>{Object.entries(regions[country]).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
    <p className="setup-note">Postcode checks stay entirely in this browser; only your confirmed region is saved. For exact address coverage use the provider's own checker.</p>
   </fieldset>
   <fieldset><legend>3. What matters to you? (optional)</legend>
    {Object.entries(interests).map(([code,label])=><label className="setup-check" key={code}><input type="checkbox" checked={chosenInterests.includes(code)} onChange={e=>{setInterests(old=>e.target.checked?[...old,code]:old.filter(x=>x!==code));setChosen([]);}}/> {label}</label>)}
   </fieldset>
   <fieldset><legend>4. Choose suggested places</legend>
    <p>Recommendations are based on known broad listing geography, not confirmed service availability at your address. The listed coverage describes our current sources, not an all-clear.</p>
    {candidates.length===0?<p>No matching recommendations are available. You can still use My places.</p>:<>
     {unpinned.length>0&&<button type="button" onClick={()=>setChosen(unpinned.map(c=>c.id))}>Select all {unpinned.length} suggestions</button>}
     <ul className="setup-suggestions">{candidates.map(c=><li key={c.id}><label className="setup-check">
      <input type="checkbox" checked={pins.includes(c.id)||chosenSet.has(c.id)} disabled={pins.includes(c.id)} onChange={e=>setChosen(old=>e.target.checked?[...old,c.id]:old.filter(x=>x!==c.id))}/>
      <span><strong>{c.name}</strong>{pins.includes(c.id)?" · Already in My places":""}<small>{c.scope} · {c.why}<br/>{c.coverage}</small></span>
     </label></li>)}</ul>
    </>}
    {region&&!candidates.some(c=>c.scope==="Regional candidate")&&<p>No verified regional recommendation is ready for this region. Country-wide information remains available.</p>}
    <p><a href="#providers">Add or remove your own providers in My places</a>. We do not guess your bank, broadband, retailer or utility supplier.</p>
   </fieldset>
   <div className="setup-actions"><button className="primary" type="button" onClick={save}>Save setup and selected places</button><button type="button" onClick={()=>{setPostcode("");setChosen([]);onSkip();setOpen(false);setMessage("Setup skipped. Your forecast and current places are unchanged.");}}>Skip for now</button></div>
  </div>}
  <p role="status" aria-live="polite">{message}</p>
  <InstallGuide/>
 </section>;
}
