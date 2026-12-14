CREATE TABLE IF NOT EXISTS feedback (
  id TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('bug', 'improvement')),
  message TEXT NOT NULL,
  image_count INTEGER NOT NULL,
  images TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_created ON feedback(created);
