import { sourceState, sourceType } from "./source-clarity";
import type { Row } from "./types";

// A directory entry's configured coverage is not proof of current collection.
export function recommendationCoverage(configured: string, row?: Row, now = Date.now()) {
  const sources = row?.sources ?? [];
  const official=sources.filter(s=>s.kind==="status"||s.kind==="company");
  if(official.length) {
    const status=official.filter(s=>sourceType(s)==="Official service-status feed");
    const recent=(s:typeof official[number])=>sourceState(s,now)==="read"&&Boolean(s.checkedAt)&&Date.parse(s.checkedAt!)<=now+60_000;
    const notices=official.filter(s=>!status.includes(s));
    const label=status.length
      ? "Official status source"+(status.some(recent)?" · recently read":" · current status check unconfirmed")
      : notices.every(s=>sourceType(s)==="Official historical report")
        ? "Official historical information · current status unconfirmed"
        : "Official notices or announcements"+(notices.some(recent)?" · recently read":" · current check unconfirmed")+" · not a live availability check";
    return label;
  }
  if(configured==="News only")return "News coverage only · no verified live status source";
  return (configured||"Coverage not listed")+" · no official source check confirmed yet";
}
