import type { Row } from "./types";
import { sourceSummary } from "./source-clarity";

export function SourceSummary({ row }: { row?: Row }) {
  return <small className="source-summary">{sourceSummary(row)}</small>;
}
