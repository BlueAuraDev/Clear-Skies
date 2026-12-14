import { statusName, type Place, type Row } from "./types";

export function currentRow(row: Row, now: number): Row {
  // Clear is supported by the service's own check, even when newer news exists.
  const direct = row.sources.find(
    (s) =>
      s.kind === "status" && (s.name === row.source || s.url === row.evidence),
  );
  const evidence =
    row.level === 0 ? direct : row.sources.find((s) => s.name === row.source);
  const stamp = row.level <= 0 && evidence ? evidence.checkedAt : row.checkedAt;
  if (
    (row.level >= 0 || row.level === -2 || row.level === -3) &&
    (!stamp ||
      !Number.isFinite(Date.parse(stamp)) ||
      now - Date.parse(stamp) > 3600000 ||
      (evidence && !evidence.ok) ||
      (row.level === 0 && !direct?.ok))
  ) {
    return {
      ...row,
      level: -1,
      partial: true,
      checkedAt: stamp ?? row.checkedAt,
      source: "Clear Skies",
      evidence: undefined,
      confidence: "Awaiting a check",
      summary: "A fresh source check is needed to confirm the current status.",
      use: "unknown",
      action:
        "Check the provider’s latest notice before relying on this service.",
    };
  }
  return stamp && stamp !== row.checkedAt ? { ...row, checkedAt: stamp } : row;
}
export { sharedIncidents, type SharedIncident } from "../shared/incidents.mjs";
export const coverageLabel = (r: Row) =>
  r.level === 0
    ? "checked clear"
    : r.level === -2
      ? "quiet news coverage"
      : r.level === -4
        ? "information only"
        : statusName(r.level).toLowerCase();
