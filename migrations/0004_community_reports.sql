CREATE TABLE IF NOT EXISTS community_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission TEXT NOT NULL UNIQUE,
  organisation TEXT NOT NULL,
  category TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS community_reports_place_time ON community_reports(organisation,created);
CREATE INDEX IF NOT EXISTS community_reports_retention ON community_reports(created);
