import { localDB } from "./local-db.mjs";
import { collect } from "./collect.mjs";
const db = localDB();
console.info(
  "Classifier not configured. Items needing a check will stay pending.",
);
try {
  const view = await collect(db, process.env);
  console.log(
    view
      ? JSON.stringify({
          checked: view.at,
          ...view.daily,
          sources: Object.fromEntries(
            view.rows.flatMap((r) =>
              r.sources.map((s) => [s.name, s.ok ? "read" : "unavailable"]),
            ),
          ),
        })
      : "Another check is running.",
  );
} finally {
  db.close();
}
