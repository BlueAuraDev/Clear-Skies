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

// All countries is an explicit full catalogue preview. Country filters still
// require verified country remit; worldwide entries are never relabelled local.
export function browseListingMatches(place: Place, country: string, matchesCompany: (id:string,countries:string[])=>boolean) {
  if(place.local)return false;
  if(!country)return true;
  return place.sector==="companies" ? country==="WW"||matchesCompany(place.id,[country]) : place.country===country;
}
export function browseCompanyLists(place: Place, matchesCompany:(id:string,countries:string[])=>boolean) {
  return [...Object.keys(countryNames).filter(code=>matchesCompany(place.id,[code])),"WW"];
}
