import { coverageLabel } from "./forecast-view";
import type { Row } from "./types";

export function ListingStatus({ row }: { row?: Row }) {
  return (
    <span className={"listing-status pill p" + (row?.level ?? -1)}>
      {row ? coverageLabel(row) : "Coverage unconfirmed"}
    </span>
  );
}
