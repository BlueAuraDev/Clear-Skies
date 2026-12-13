CREATE TABLE IF NOT EXISTS provider_requests (
  name TEXT COLLATE NOCASE NOT NULL,
  country TEXT NOT NULL,
  website TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (name,country)
);
CREATE INDEX IF NOT EXISTS provider_requests_time ON provider_requests(created);
