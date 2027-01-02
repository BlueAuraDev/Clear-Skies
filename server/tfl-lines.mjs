const modes = new Set(["tube", "dlr", "overground", "elizabeth-line", "tram"]);
const descriptions = new Set([
  "Closed", "Suspended", "Part Suspended", "Planned Closure", "Part Closure",
  "Severe Delays", "Reduced Service", "Bus Service", "Minor Delays",
  "Special Service", "Part Closed", "Service Closed", "Change of frequency",
]);

function invalid() {
  throw Error("Invalid TfL line status");
}

// Keep first-party line facts only. A rail replacement service does not
// establish the status of any bus route, stop or passenger's journey.
export function tflLines(lines, now) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 100) invalid();
  const seen = new Set(), changes = new Set();
  let expiry = Infinity, covered = true, changed = false;
  for (const line of lines) {
    if (!Array.isArray(line?.lineStatuses) || !line.lineStatuses.length) invalid();
    const named = modes.has(line.modeName) && typeof line.name === "string" &&
      /^[A-Za-z0-9][A-Za-z0-9 &’'.()-]{0,59}$/.test(line.name);
    if (named) seen.add(line.modeName);
    else covered = false;
    let current = false;
    for (const status of line.lineStatuses) {
      if (!Number.isInteger(status?.statusSeverity)) invalid();
      const periods = status.validityPeriods ?? [];
      if (!Array.isArray(periods)) invalid();
      let active = !periods.length;
      for (const period of periods) {
        const from = Date.parse(period?.fromDate), to = Date.parse(period?.toDate);
        if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) invalid();
        if (from > now) expiry = Math.min(expiry, from);
        if (from <= now && now < to) {
          active = true;
          expiry = Math.min(expiry, to);
        }
      }
      if (!active) continue;
      current = true;
      // TfL uses severity 0 for "Special Service": a real status, listed
      // as a line change like any other. Only negative values are invalid.
      if (status.statusSeverity < 0) invalid();
      if (status.statusSeverity === 10) continue;
      changed = true;
      if (!named) continue;
      const description = descriptions.has(status.statusSeverityDescription)
        ? status.statusSeverityDescription : "Service change";
      const planned = status.disruption?.category === "PlannedWork";
      changes.add(line.name + " · " + description + (planned ? " (planned work)" : ""));
    }
    if (!current) covered = false;
  }
  const complete = covered && seen.size === modes.size;
  const list = [...changes].sort();
  if (list.length > 100) invalid();
  const serviceText = changed
    ? "TfL reports " + (list.length ? list.slice(0, 6).join(", ") : "a line change") +
      (list.length > 6 ? " and " + (list.length - 6) + " more " + (list.length === 7 ? "change" : "changes") : "") + "."
    : complete ? "TfL lists good service on the rail and tram lines checked."
    : "TfL line coverage is incomplete.";
  return {
    items: [], indicator: changed ? "minor" : "none", serviceText,
    ...(list.length > 6 ? { tflLineChanges: list } : {}),
    tflCoverageComplete: complete,
    ...(Number.isFinite(expiry) ? { validUntil: new Date(expiry).toISOString() } : {}),
  };
}
