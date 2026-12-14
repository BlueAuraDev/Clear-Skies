"""Exercise a Clear Skies D1 SQL export inside a disposable SQLite database."""
import json
from pathlib import Path
import sqlite3
import sys

def verify(path):
    with sqlite3.connect(":memory:") as db:
        db.executescript(Path(path).read_text())
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("A restored foreign key is broken")
        data = db.execute("SELECT payload FROM snapshots WHERE id='latest'").fetchone()
        snapshot = json.loads(data[0]) if data else {}
        rows = snapshot.get("rows") or []
        if not rows or not snapshot.get("at") or len({r["id"] for r in rows}) != len(rows):
            raise ValueError("The restored forecast is missing or has duplicate providers")
        for table in ("feedback", "source_suggestions", "community_reports", "corrections",
                      "provider_requests", "provider_reviews", "events", "feed_checks", "operations_log",
                      "support_capacity", "support_threads", "support_messages"):
            db.execute(f"SELECT count(*) FROM {table}").fetchone()
        if not db.execute("SELECT 1 FROM feed_checks WHERE success IS NOT NULL LIMIT 1").fetchone():
            raise ValueError("Missing successful source check history")
        # Exercise the actual review-queue trigger on the disposable copy.
        db.execute("""INSERT INTO source_suggestions(target,name,country,kind,current_url,
            proposed_url,reason,created) VALUES('restore-drill','Restore drill','GB','new',
            '','https://example.org/status','restore drill',0)""")
        if not db.execute("SELECT 1 FROM provider_requests WHERE name='Restore drill' AND country='GB'").fetchone():
            raise ValueError("Restored provider-request trigger failed")
        db.execute("INSERT INTO support_threads(id,secret_hash,topic,opening,created,updated) VALUES('restore-probe','local','question','Hello',0,0)")
        assert db.execute("SELECT 1 FROM support_messages WHERE thread='restore-probe' AND client_id='ack'").fetchone()
        assert db.execute("SELECT 1 FROM operations_log WHERE reference='restore-probe' AND action='Support message'").fetchone()
        print(f"Restore passed: {len(rows)} forecast rows, snapshot {snapshot['at']}, integrity, references and review trigger OK.")

if __name__ == "__main__":
    verify(sys.argv[1])
