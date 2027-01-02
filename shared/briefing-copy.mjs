// Reject stock advice that hands the original question back to the reader.
// Keep this narrow. Never use this filter on emergency or food safety instructions.
export function isBriefingFiller(text) {
  if (!text) return false;
  const copy = text.normalize("NFKC").replace(/\s+/g, " ").trim();
  return (
    /\b(?:allow (?:some )?extra time|check (?:x|the latest|the affected feature)|compare (?:your|the) (?:stops|unit rates|tariff|dates and routes)|compare both reports|check which features|watch local (?:fuel )?prices|arrange a separate connection)\b/i.test(
      copy,
    ) ||
    /\b(?:check|consult|visit|open|see|use|review|read|look up|look for|refer to|contact|ask)\b[^.!?]{0,80}\b(?:map|planner|journey plan|supplier|council|provider|operator|website|website update|updates?|status page|service page|official page|official source|service details|your route|your stops|local dates|travel advice|eligibility|timetable)\b/i.test(
      copy,
    ) ||
    /^(?:please )?(?:check|compare|contact|look up|verify|monitor|double-check)\b(?!.*\b(?:batch|lot|unauthorised|unexpected|unrecognised)\b)/i.test(
      copy,
    ) ||
    /\b(?:nothing to do|as normal|journey planner|allow more time)\b/i.test(
      copy,
    )
  );
}
