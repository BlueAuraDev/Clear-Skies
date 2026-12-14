import evidence from "../shared/company-regions.json";
import countries from "../shared/countries.json";

const regions: Record<string, Record<string, string>> = evidence;

export function companyMatchesCountries(placeId: string, selected: string[]) {
  return selected.some((code) => Boolean(regions[placeId.slice(3)]?.[code]));
}

export function companyCoverage(id: string) {
  return countries.flatMap(({ code, name }) => {
    const url = regions[id]?.[code];
    return url ? [{ name, url }] : [];
  });
}

export const companyLists = [...countries.map((c) => c.code), "WW"];

export function listFromHash(hash: string, fallback: string) {
  const list = new URLSearchParams(hash.split("?")[1]).get("list");
  return list && companyLists.includes(list) ? list : fallback;
}

// Scoped company pins share the existing device preference with plain service IDs.
export function pinsForLists(stored: string[], lists: string[]) {
  return [
    ...new Set(
      stored.flatMap((pin) => {
        const [list, id] = pin.split("|");
        return id ? (lists.includes(list) ? [id] : []) : [pin];
      }),
    ),
  ];
}
