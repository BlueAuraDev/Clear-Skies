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
  db.exec(
    readFileSync(
      new URL("../migrations/0004_community_reports.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0005_provider_requests.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0006_provider_reviews.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0007_feedback.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0008_source_suggestions.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0009_beta_operations.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("../migrations/0010_support_chat.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec("BEGIN IMMEDIATE");

  try {
    db.exec(
      readFileSync(
        new URL("../migrations/0011_skye_support.sql", import.meta.url),
        "utf8",
      ),
    );
    if (
      !db
        .prepare(
          "SELECT name FROM pragma_table_info('events') WHERE name='country'",
        )
        .get()
    )
      db.exec(
        readFileSync(
          new URL("../migrations/0003_countries.sql", import.meta.url),
          "utf8",
        ),
      );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return {
    all: (sql, ...args) => db.prepare(sql).all(...args),
    get: (sql, ...args) => db.prepare(sql).get(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    close: () => db.close(),
  };
}
