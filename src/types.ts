export type FoodAlert = { scope:string; published:string; updated:string; kind:string; action:string };
export type UKNotice = {
  topic: "money" | "government" | "scams" | "transport";
  department: string;
  providerId: string;
  name: string;
  headline: string;
  url: string;
  updated: string;
  checkedAt: string;
};
export type Source = {
  tflCoverageComplete?: boolean;
  floodAreas?: [number, number, number];
  name: string;
  url: string;
  kind: string;
  role?: string;
  readState?: "read" | "stale" | "unavailable" | "not_checked" | "unconfirmed";
  attemptedAt?: string | null;
  matchingNewsPending?: boolean;
  advisoryText?: string;
  freshForMinutes?: number;
  sourceUrl?: string;
  attribution?: string;
  feedUrl?: string;
  pageRead?: boolean;
  report?: boolean;
  announcements?: Array<Omit<Story, "source"> & {foodAlert?:FoodAlert}>;
  scope?: string;
  /** Verified incident impact, not the publisher's service footprint. */
  impactGeography?: { country: string; nationwide?: boolean; regions?: string[] };
  cfsSchedule?: {localDate:string; localExpiryDate:string; expiresAt:string; issuedAt:string; districts:Array<{name:string; rating:string; ban:boolean}>};
  bulletins?: Array<{ label: string; detail: string; url?: string; emergencyAlert?: {scope:string; broadcastDate:string; testNotice:boolean} }>;
  indicator?: string;
  updates?: Array<Omit<Story, "source">>;
  ok: boolean;
  checkedAt: string | null;
};
export type Story = {
  title: string;
  url: string;
  date: string;
  source: string;
};
export type Row = {
  id: string;
  level: number;
  summary: string;
  unknown: string;
  action: string;
  use: string;
  confidence: string;
  checkedAt: string | null;
  source: string;
  news: Story[];
  sources: Source[];
  partial: boolean;
  reviewPending?: boolean;
  currentIndependentOutageReport?: boolean;
  worldwideStatus?: boolean;
  tflLineChanges?: string[];
  evidence?: string;
};
export type Snapshot = {
  ukNotices?: UKNotice[];
  approvedPlaces?: Place[];
  version: number;
  at: string;
  day: string;
  daily: {
    clear: number;
    quiet: number;
    updates: number;
    pending: number;
    advisories: number;
  };
  rows: Row[];
  groups: {
    country: string;
    group: string;
    count: number;
    text: string;
    providers: { name: string; url: string }[];
  }[];
  sectorNews: Record<string, Story[]>;
};
export type Place = {
  country: string;
  timezone: string;
  info: boolean;
  uid?: string;
  oldId?: string;
  id: string;
  name: string;
  category: string;
  website: string;
  status: string;
  sector: string;
  coverage: string;
  groups: string[];
  local: boolean;
  watch: boolean;
  news_aliases: string[];
  newsroom: string;
  alternative?: { label: string; url: string };
};
export const levels = ["Clear", "Cloudy", "Rain", "Storm", "Worth checking"];
export const explanations = [
  "Nothing reported. Use it as normal.",
  "Some people are reporting problems. Nobody has confirmed anything yet.",
  "The service isn't working properly. Your details are not thought to be affected.",
  "A possible security issue has been reported. It isn't known yet whether customer details may have been affected.",
  "The company says some customer details may have been affected. A few short steps are ready.",
];
export const statusName = (n: number) =>
  n === -4
    ? "Information only"
    : n === -2
      ? "No matching news · status unconfirmed"
      : n === -3
        ? "Official local notices"
        : (levels[n] ?? "Coverage unconfirmed");
export const when = (s: string, options: Intl.DateTimeFormatOptions) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    ...options,
  });
const fmtCache = new Map<string, Intl.DateTimeFormat>();
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function clockText(time: string | number, zone: string, dated = false) {
  const date = new Date(time);
  if (!Number.isFinite(date.getTime())) return "Time unavailable";
  function stamp(z: string) {
    const key = z + dated;
    let f = fmtCache.get(key);
    if (!f) {
      f = new Intl.DateTimeFormat("en-GB", {
        timeZone: z,
        ...(dated
          ? ({ day: "numeric", month: "short", year: "numeric" } as const)
          : {}),
        hour: "2-digit",
        minute: "2-digit",
      });
      fmtCache.set(key, f);
    }
    return f.format(date) + " " + z;
  }
  return (
    stamp(zone) +
    (deviceZone && deviceZone !== zone
      ? " · Your time " + stamp(deviceZone)
      : "")
  );
}
export function checked(s: string | null, now: number, zone: string) {
  if (!s) return "No completed check yet";
  return "Checked " + clockText(s, zone, true);
}
