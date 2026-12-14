import type { Place, Row } from "../src/types";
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
