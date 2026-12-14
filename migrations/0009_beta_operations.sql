CREATE TABLE IF NOT EXISTS operations_log (
  seq INTEGER PRIMARY KEY,
  created INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  reference TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  event_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS operations_reference ON operations_log(reference,seq);
CREATE TABLE IF NOT EXISTS feedback_updates (
  feedback_id TEXT NOT NULL REFERENCES feedback(id),
  revision INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('reviewing','implemented','declined')),
  reply TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY(feedback_id,revision)
);
CREATE TRIGGER IF NOT EXISTS log_feedback AFTER INSERT ON feedback BEGIN
  INSERT INTO operations_log(created,actor,action,reference,event_key) VALUES(NEW.created,'Contributor','Feedback received',NEW.id,'feedback:'||NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS log_feedback_update AFTER INSERT ON feedback_updates BEGIN
  INSERT INTO operations_log(created,actor,action,reference,detail) VALUES(NEW.created,'Review team','Feedback '||NEW.status,NEW.feedback_id,NEW.reply);
END;
CREATE TRIGGER IF NOT EXISTS log_provider_request AFTER INSERT ON provider_requests BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(NEW.created,'Contributor','Provider requested',NEW.country||' · '||NEW.name);
END;
CREATE TRIGGER IF NOT EXISTS log_provider_review AFTER INSERT ON provider_reviews BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(NEW.reviewed,'Review team','Provider '||NEW.decision,NEW.country||' · '||NEW.name);
END;
CREATE TRIGGER IF NOT EXISTS log_source_suggested AFTER INSERT ON source_suggestions BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(NEW.created,'Contributor','Source suggestion received','Suggestion '||NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS log_source_reviewed AFTER UPDATE OF status ON source_suggestions WHEN NEW.status<>OLD.status BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(NEW.reviewed,'Review team','Source suggestion '||NEW.status,'Suggestion '||NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS log_correction AFTER INSERT ON corrections BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(NEW.created,'Contributor','Correction received',NEW.organisation);
END;
CREATE TRIGGER IF NOT EXISTS log_community_report AFTER INSERT ON community_reports BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(NEW.created,'Contributor','Incident reported',NEW.organisation);
END;
CREATE TRIGGER IF NOT EXISTS log_snapshot AFTER INSERT ON snapshots WHEN NEW.id='latest' BEGIN
  INSERT INTO operations_log(created,actor,action,reference) VALUES(unixepoch()*1000,'Collector','Forecast refreshed',json_extract(NEW.payload,'$.at'));
END;
INSERT OR IGNORE INTO operations_log(created,actor,action,reference,event_key)
SELECT created,'Contributor','Feedback received',id,'feedback:'||id FROM feedback;
