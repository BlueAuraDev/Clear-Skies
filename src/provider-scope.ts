import type { Place } from "./types";

// Service areas describe the listing. A publisher's feed may cover less.
const scopeById: Record<string, string> = {
  "GB:tfl": "Tube, DLR, London Overground, Elizabeth line and trams. Buses, individual stops and personal journeys are outside this check",
  "GB:neso": "Electricity system · Great Britain",
  "GB:ukpn": "Electricity network · London, East and South East England",
  "GB:nie": "Electricity network · Northern Ireland",
  "GB:nged":
    "Electricity network · Midlands, South West England and South Wales",
  "GB:npg": "Electricity network · North East England and Yorkshire",
  "GB:enwl": "Electricity network · North West England",
  "GB:ssen": "Electricity network · northern Scotland and southern England",
  "GB:spen":
    "Electricity network · parts of Scotland, North Wales and North West England",
  "ZA:eskom": "National generation and load-shedding updates",
  "ZA:eskom-distribution": "Electricity distribution · Eskom supply areas",
  "ZA:cape-town-electricity":
    "Municipal electricity · City of Cape Town supply area",
  "ZA:city-power": "Municipal electricity · City Power supply area",
  "ZA:tshwane-electricity": "Municipal electricity · Tshwane supply area",
  "ZA:ethekwini-electricity": "Municipal electricity · eThekwini supply area",
  "AU:aemo": "Energy system and market operator · coverage varies by market",
  "AU:energex": "Electricity network · South East Queensland",
};
const suppliers = new Set([
  "GB:british-gas",
  "GB:eon-next",
  "GB:edf",
  "GB:ovo",
  "octopus",
  "GB:utilita",
  "AU:agl",
  "AU:origin",
  "AU:energyaustralia",
  "AU:alinta",
]);
export function listingScope(p: Place): string {
  if (scopeById[p.id]) return scopeById[p.id];
  if (suppliers.has(p.id)) return "One energy supplier";
  if (p.watch) return "Sector news";
  if (p.info) return "Information and contacts";
  return "Individual listing · geographic coverage unverified";
}
