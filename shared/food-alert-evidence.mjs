// Preserve the difference between a published calendar date, updated timestamp,
// publisher listing date and a source check. No geographic inference.
export function foodDateStamp(raw) {
  if (typeof raw !== "string" || !raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const date = new Date(raw+"T00:00:00Z");
    return Number.isFinite(+date) && date.toISOString().slice(0,10)===raw
      ? new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(date)
      : "";
  }
  const date = new Date(raw);
  return Number.isFinite(+date) ? new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZoneName:"short"}).format(date) : "";
}
export function foodAlertEvidence(alert,legacyDate) {
  const scope=typeof alert?.scope==="string"&&alert.scope.trim()
    ? alert.scope : "Distribution not recorded in this result; check the official notice.";
  const published=foodDateStamp(alert?.published);
  const updated=foodDateStamp(alert?.updated);
  const listed=foodDateStamp(alert?.listedDate);
  const old=foodDateStamp(legacyDate);
  const dates=[
    published?"Published "+published:listed?"Publisher listing date "+listed:"Publication date not recorded",
    updated?"Updated "+updated:old?"Notice date recorded "+old:"",
  ].filter(Boolean).join(" · ");
  return {scope,dates,action:typeof alert?.action==="string"?alert.action:""};
}
