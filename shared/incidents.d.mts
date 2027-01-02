import type { Place, Row, Source } from "../src/types";
export type SharedIncident = {
  key: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  checkedAt: string;
  level: number;
  ids: string[];
  relationship?: string;
  aggregate?: boolean;
};
export const MAX_FORECAST_AGE: number;
export function forecastIsCurrent(collectedAt: string, now: number, online?: boolean): boolean;
export function currentServiceRow(row: Row, now: number, forecastCurrent?: boolean): Row;
export function reportEvidenceLabel(row: Row): string;
export function countryLevel(row: Row): number;
export function sharedIncidents(
  places: Place[],
  rows: Map<string, Row>,
): SharedIncident[];
export function savedPlacesStatus(
  places: Place[],
  rows: Map<string, Row>,
  incidents: SharedIncident[],
): { tone: "neutral" | "red" | "amber" | "green"; label: string };

export function freshSource(source: Source, now: number): boolean;
