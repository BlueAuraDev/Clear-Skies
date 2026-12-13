export type Source = {
  name: string;
  url: string;
  kind: string;
  attribution?: string;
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
  evidence?: string;
};
export type Snapshot = {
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
    group: string;
    count: number;
    text: string;
    providers: { name: string; url: string }[];
  }[];
  sectorNews: Record<string, Story[]>;
};
export type Place = {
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
};
export const levels = ["Clear", "Cloudy", "Rain", "Storm", "Worth checking"];
export const explanations = [
  "Nothing reported in the sources checked. A small or local problem may take time to show up.",
  "People or news outlets are reporting a problem. The service has yet to confirm it.",
  "The service says something is not working properly. This is a service problem.",
  "The service has reported a possible security issue. It is still checking what happened.",
  "The service says some customer details may have been affected. Check its advice for the next steps.",
];
export const statusName = (n: number) =>
  n === -2
    ? "No recent news reports"
    : n === -3
      ? "Local notices"
      : (levels[n] ?? "Awaiting a check");
export const when = (s: string, options: Intl.DateTimeFormatOptions) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    ...options,
  });
export function checked(s: string | null, now: number) {
  if (!s) return "No completed check yet";
  const min = Math.max(0, Math.floor((now - Date.parse(s)) / 60000));
  if (min < 1) return "Checked just now";
  if (min < 60) return "Checked " + min + " min ago";
  return (
    "Checked " +
    when(s, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  );
}
