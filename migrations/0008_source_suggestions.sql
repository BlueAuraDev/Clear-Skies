CREATE TABLE IF NOT EXISTS source_suggestions (
  id INTEGER PRIMARY KEY,
  target TEXT NOT NULL,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('challenge','replace','add','new')),
  current_url TEXT NOT NULL,
  proposed_url TEXT NOT NULL,
  reason TEXT NOT NULL,
  website TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')),
  reviewed INTEGER
);
CREATE INDEX IF NOT EXISTS source_suggestions_queue ON source_suggestions(status,id);
CREATE INDEX IF NOT EXISTS source_suggestions_time ON source_suggestions(created);
CREATE INDEX IF NOT EXISTS source_suggestions_target ON source_suggestions(target);
CREATE UNIQUE INDEX IF NOT EXISTS source_suggestions_pending ON source_suggestions(target,kind,current_url,proposed_url,reason) WHERE status='pending';
CREATE TRIGGER IF NOT EXISTS source_suggestions_new_provider AFTER INSERT ON source_suggestions WHEN NEW.kind='new'
BEGIN
  INSERT INTO provider_requests(name,country,website,created) VALUES(NEW.name,NEW.country,NEW.website,NEW.created)
  ON CONFLICT(name,country) DO NOTHING;
END;
