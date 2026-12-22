import { countryNames, regions, recommend, type Setup } from "../shared/onboarding.mjs";
import type { Place } from "./types";

// Explicit country previews never change saved settings. Without a URL filter,
// open the existing active forecast country and its saved region.
export function browseSelection(request: string | null, active: string, setup: Setup, places: Place[]) {
  const fallback = Object.hasOwn(countryNames, active) ? active : "GB";
  const value = request && (request === "all" || request === "WW" || Object.hasOwn(countryNames,request)) ? request : fallback;
  const country = value === "all" ? "" : value;
  const region = setup.byCountry[country]?.region || "";
  const regionName = regions[country]?.[region] || "";
  // Recommendation lists have verified publisher remit, not address coverage.
  // Never exclude all other local/national providers for lack of geographic metadata.
  const essentials = new Set((regionName ? recommend(country,region,[],places) : []).map(p=>p.id));
  return {value,country,regionName,essentials};
}
