import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
export function localDB(path) {
  const dir = new URL("../.data/", import.meta.url);
  if (!path) mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(
    path ?? fileURLToPath(new URL("forecast.sqlite", dir)),
  );
  db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  db.exec(
    readFileSync(
      new URL("../migrations/0001_initial.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0002_coverage.sql", import.meta.url),
      "utf8",
    ),
  );
  return {
    all: (sql, ...args) => db.prepare(sql).all(...args),
    get: (sql, ...args) => db.prepare(sql).get(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    close: () => db.close(),
  };
}
