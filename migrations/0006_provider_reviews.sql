CREATE TABLE IF NOT EXISTS provider_reviews (
  name TEXT COLLATE NOCASE NOT NULL,
  country TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('approved','declined')),
  reviewed INTEGER NOT NULL,
  provider_id TEXT,
  sector TEXT,
  website TEXT,
  PRIMARY KEY (name,country),
  FOREIGN KEY (name,country) REFERENCES provider_requests(name,country)
);
CREATE INDEX IF NOT EXISTS reviewed_provider_id ON provider_reviews(provider_id);
