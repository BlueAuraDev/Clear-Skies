export type TransportReference = {
  id: string;
  country: "GB";
  region: "London";
  kind: "rail" | "bus";
  name: string;
  code: string;
  direction: string;
  routes: readonly string[];
  publisher: "National Rail" | "Transport for London";
  url: string;
  listingVerifiedAt: string;
  scope: "reference-only";
};
const checked = "2026-12-22";
const bus = (letter: string, name: string, direction: string, routes: string[]): TransportReference => ({
  id: "GB:transport:tfl:490001281" + letter, country: "GB", region: "London", kind: "bus",
  name: name + " · Stop " + letter, code: "490001281" + letter, direction, routes,
  publisher: "Transport for London", url: "https://tfl.gov.uk/bus/stop/490001281" + letter + "/streatham-hill-station",
  listingVerifiedAt: checked, scope: "reference-only",
});
export const transportReferences: readonly TransportReference[] = [
  {id:"GB:transport:rail:SRH",country:"GB",region:"London",kind:"rail",name:"Streatham Hill railway station",
    code:"SRH",direction:"All station departures",routes:["Southern"],publisher:"National Rail",
    url:"https://www.nationalrail.co.uk/live-trains/departures/streatham-hill/",listingVerifiedAt:checked,scope:"reference-only"},
  bus("C","Streatham Hill Station","Towards Norbury",["50","255"]),
  bus("Q","Streatham Hill Station","Towards Balham or Clapham Common",["50","255"]),
  bus("A","Streatham Hill Stn / Streatham Hill","Northbound (some routes towards Brixton)",["109","159","250","319","45","57","N109","N250"]),
  bus("B","Streatham Hill Stn / Streatham Hill","Northbound (some routes towards Brixton)",["133","201","333","417","N133","N137","P13"]),
  bus("D","Streatham Hill Stn / Streatham Hill","Southbound (check route destination)",["109","133","159","201","250","319","333","417","45","57","N109","N133","N137","N250","P13"]),
  {id:"GB:transport:tfl:490000031P",country:"GB",region:"London",kind:"bus",name:"Brixton Station · Stop P",
    code:"490000031P",direction:"Southbound towards Streatham Hill (selected verified routes only)",routes:["109","133","159","250","45","N109","N133"],
    publisher:"Transport for London",url:"https://tfl.gov.uk/bus/stop/490000031P/brixton-station?lineId=N250",listingVerifiedAt:checked,scope:"reference-only"},
];
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
export function findTransportReferences(query: string, kind: "all" | "rail" | "bus" = "all") {
  const words = key(query).split(" ").filter(Boolean);
  return transportReferences.filter(p => {
    // No route catchment inference: only explicitly catalogued identifiers and labels.
    const searchable = key([p.name,p.code,p.kind,p.region,p.direction,p.publisher,...p.routes].join(" "));
    return (kind === "all" || p.kind === kind) && words.every(w=>searchable.includes(w));
  });
}
export const transportStorageKey = "clear-skies-transport-references-v1";
export function validTransportSelection(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const allow = new Set(transportReferences.map(p=>p.id));
  return [...new Set(value.filter((id): id is string => typeof id === "string" && allow.has(id)))];
}
export function readTransportSelection(storage: Pick<Storage,"getItem">): string[] {
  try { return validTransportSelection(JSON.parse(storage.getItem(transportStorageKey) || "[]")); }
  catch { return []; }
}
export function toggleTransportSelection(ids: unknown, id: string): string[] {
  const clean=validTransportSelection(ids);
  if (!transportReferences.some(p=>p.id===id)) return clean;
  return clean.includes(id)?clean.filter(x=>x!==id):[...clean,id];
}

// Explicit, verified two-way directions from TfL ordered route sequences.
// No inference from proximity, operator name or a shared route number.
export const brixtonReferencePairs = [
  {id:"via-a",outbound:"GB:transport:tfl:490001281A",return:"GB:transport:tfl:490000031P",returnAlight:"GB:transport:tfl:490001281D",routes:["109","159","250","45","N109"]},
  {id:"via-b",outbound:"GB:transport:tfl:490001281B",return:"GB:transport:tfl:490000031P",returnAlight:"GB:transport:tfl:490001281D",routes:["133","N133"]},
] as const;
export function addReferencePair(ids:unknown,pairId:string):string[] {
  const existing=validTransportSelection(ids);
  const pair=brixtonReferencePairs.find(p=>p.id===pairId);
  return pair ? validTransportSelection([...existing,pair.outbound,pair.return]) : existing;
}
