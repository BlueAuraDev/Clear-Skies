CREATE TABLE IF NOT EXISTS support_threads (
 id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, topic TEXT NOT NULL CHECK(topic IN ('question','issue')),
 opening TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'open', waiting INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS support_updated ON support_threads(waiting DESC,updated DESC,id);
CREATE TABLE IF NOT EXISTS support_messages (
 seq INTEGER PRIMARY KEY, thread TEXT NOT NULL REFERENCES support_threads(id),
 client_id TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL,
 UNIQUE(thread,client_id)
);
CREATE TRIGGER IF NOT EXISTS support_open AFTER INSERT ON support_threads BEGIN
 INSERT INTO support_messages(thread,client_id,author,body,status,created) VALUES(NEW.id,'opening','Contributor',NEW.opening,'open',NEW.created);
 INSERT INTO support_messages(thread,client_id,author,body,status,created) VALUES(NEW.id,'ack','Automatic acknowledgement','Thanks for getting in touch. The support team has your message and will reply here.','open',NEW.created);
END;
CREATE TRIGGER IF NOT EXISTS support_message_logged AFTER INSERT ON support_messages BEGIN
 UPDATE support_threads SET updated=NEW.created,status=NEW.status,
 waiting=CASE WHEN NEW.author='Team' THEN 0 ELSE 1 END WHERE id=NEW.thread AND NEW.author<>'Queue update';
 INSERT INTO operations_log(created,actor,action,reference,detail) VALUES(NEW.created,NEW.author,'Support message',NEW.thread,'Conversation status: '||NEW.status);
END;

-- The operator publishes confirmed provider limits. Silence alone means availability is unknown.
CREATE TABLE IF NOT EXISTS support_capacity (
 id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL CHECK(state IN ('available','limited')),
 checked INTEGER NOT NULL, reset_at INTEGER, review_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS support_capacity_added AFTER INSERT ON support_capacity BEGIN
 INSERT INTO operations_log(created,actor,action,reference,detail)
 VALUES(NEW.checked,'Operations','Support availability','support',NEW.state||' / reset '||COALESCE(NEW.reset_at,'unconfirmed')||' / review '||NEW.review_at);
END;
CREATE TRIGGER IF NOT EXISTS support_capacity_changed AFTER UPDATE ON support_capacity BEGIN
 INSERT INTO operations_log(created,actor,action,reference,detail)
 VALUES(NEW.checked,'Operations','Support availability','support',NEW.state||' / reset '||COALESCE(NEW.reset_at,'unconfirmed')||' / review '||NEW.review_at);
END;

-- Keep a dated copy of each distinct interruption on affected conversations.
CREATE VIEW IF NOT EXISTS support_pause AS SELECT
 'pause:'||COALESCE(reset_at,'unknown')||':'||review_at AS event_id,
 'Thanks for your patience. Automated replies have reached their usage limit. '||
 CASE WHEN reset_at IS NULL THEN 'The provider has not confirmed a refill date.'
 ELSE 'The provider reported a refill on '||strftime('%Y-%m-%d %H:%M UTC',reset_at/1000,'unixepoch')||'.' END||
 ' Queue review scheduled for '||strftime('%Y-%m-%d %H:%M UTC',review_at/1000,'unixepoch')||
 '. Your message is saved. The Feedback form also accepts screenshots.' AS notice
 FROM support_capacity WHERE id=1 AND state='limited';

CREATE TRIGGER IF NOT EXISTS support_pause_new_message AFTER INSERT ON support_messages
 WHEN NEW.author='Contributor' BEGIN
 INSERT INTO support_messages(thread,client_id,author,body,status,created)
 SELECT NEW.thread,event_id,'Queue update',notice,NEW.status,NEW.created FROM support_pause
 WHERE true ON CONFLICT(thread,client_id) DO NOTHING;
END;

CREATE TRIGGER IF NOT EXISTS support_pause_on_insert AFTER INSERT ON support_capacity
 WHEN NEW.state='limited' BEGIN
 INSERT INTO support_messages(thread,client_id,author,body,status,created)
 SELECT t.id,p.event_id,'Queue update',p.notice,t.status,NEW.checked FROM support_threads t,support_pause p
 WHERE t.waiting=1 ON CONFLICT(thread,client_id) DO NOTHING;
END;

CREATE TRIGGER IF NOT EXISTS support_pause_on_update AFTER UPDATE ON support_capacity
 WHEN NEW.state='limited' BEGIN
 INSERT INTO support_messages(thread,client_id,author,body,status,created)
 SELECT t.id,p.event_id,'Queue update',p.notice,t.status,NEW.checked FROM support_threads t,support_pause p
 WHERE t.waiting=1 ON CONFLICT(thread,client_id) DO NOTHING;
END;
