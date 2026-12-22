import type {Place,Row,Source} from "./types";
import {clockText} from "./types";
import {primaryEvidenceSources,sourceCheckTimes,sourceResult,sourceType,sourceConflict} from "./source-clarity";
function Check({source,row,now,zone,collectionCurrent}:{source:Source;row:Row;now:number;zone:string;collectionCurrent:boolean}) {
 const t=sourceCheckTimes(source);
 return <li className="provider-check"><strong>{sourceType(source)} · {source.name}</strong><p>{!collectionCurrent && "Last recorded result: "}{sourceResult(source,row,now)}</p>
 {t.same && t.lastSuccess ? <p><strong>Last checked successfully:</strong> {clockText(t.lastSuccess,zone,true)}</p> : <>
 <p><strong>Latest attempt:</strong> {t.latestAttempt?clockText(t.latestAttempt,zone,true)+" · "+t.outcome:"Not recorded"}</p>
 <p><strong>Last successful check:</strong> {t.lastSuccess?clockText(t.lastSuccess,zone,true):"No successful check recorded"}</p>
 </>}
 </li>;
}
export function ProviderCheckSummary({row,place,now,collectionCurrent=true}:{row:Row;place:Place;now:number;collectionCurrent?:boolean}) {
 const selected=primaryEvidenceSources(row);
 const official=selected.some(s=>sourceType(s)==="Official service-status feed");
 const conflict=sourceConflict(row,now);
 return <section className="provider-check-summary" aria-label="Latest source checks"><h3>Latest source checks</h3>
 {!collectionCurrent&&<p><strong>Forecast collection delayed or unavailable.</strong> These are the last recorded source checks; check the publisher for current information.</p>}
 {!official && <p><strong>Availability unconfirmed.</strong> No verified official live status feed is connected for this listing.</p>}
 {row.reviewPending&&<p><strong>Matching reports awaiting verification.</strong> This is not a confirmed incident.</p>}
 {conflict&&<p><strong>{collectionCurrent?"Sources disagree:":"Last recorded source difference:"}</strong> {conflict}</p>}
 {selected.length?<ul>{selected.map(s=><Check key={s.name+s.url} source={s} row={row} now={now} zone={place.timezone} collectionCurrent={collectionCurrent}/>)}</ul>:<p>No completed source check recorded.</p>}
 <p>Times above belong to the named source, not the service as a whole. More source details below.</p></section>;
}
