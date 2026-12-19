"""SQLite session store. Every dashboard number is an aggregate over rows in this table."""
from __future__ import annotations
import json, os, sqlite3, threading
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, student_name TEXT, status TEXT NOT NULL, summary TEXT NOT NULL,
  n_documents INTEGER NOT NULL, n_selected INTEGER NOT NULL, n_requirements INTEGER NOT NULL,
  n_verified INTEGER NOT NULL, evidence_strength TEXT NOT NULL, processing_ms INTEGER NOT NULL, payload TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at DESC);
"""
LIST_COLS = ("id, created_at, student_name, status, summary, n_documents, n_selected, n_requirements, "
             "n_verified, evidence_strength, processing_ms")


class SessionStore:
    def __init__(self, path: str):
        self.path = path
        if path != ":memory:":
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self._lock = threading.Lock()
        self._mem = sqlite3.connect(":memory:", check_same_thread=False) if path == ":memory:" else None
        with self._conn() as c:
            c.executescript(SCHEMA)

    @contextmanager
    def _conn(self):
        with self._lock:
            c = self._mem or sqlite3.connect(self.path)
            c.row_factory = sqlite3.Row
            try:
                with c:
                    yield c
            finally:
                if not self._mem:
                    c.close()

    def save(self, s: dict) -> None:
        with self._conn() as c:
            c.execute("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
                s["session_id"], s["created_at"], s["student_name"], s["status"], s["summary"],
                len(s["documents"]), len(s["selected"]), len(s["requirements"]),
                sum(r["verdict"] == "verified" for r in s["requirements"]),
                s["evidence_strength"], s["processing_ms"], json.dumps(s)))

    def get(self, sid: str) -> dict | None:
        with self._conn() as c:
            row = c.execute("SELECT payload FROM sessions WHERE id=?", (sid,)).fetchone()
        return json.loads(row["payload"]) if row else None

    def delete(self, sid: str) -> bool:
        with self._conn() as c:
            return c.execute("DELETE FROM sessions WHERE id=?", (sid,)).rowcount > 0

    def list(self, limit: int = 20, offset: int = 0) -> tuple[list[dict], int]:
        with self._conn() as c:
            rows = c.execute(f"SELECT {LIST_COLS} FROM sessions ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?",
                             (limit, offset)).fetchall()
            total = c.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
        return [dict(r) for r in rows], total

    def stats(self) -> dict:
        with self._conn() as c:
            t = c.execute("SELECT COUNT(*) n, COALESCE(SUM(n_documents),0) docs, AVG(processing_ms) ms, "
                          "AVG(n_selected) sel, MAX(created_at) last FROM sessions").fetchone()
            by_status = {r["status"]: r["n"] for r in c.execute("SELECT status, COUNT(*) n FROM sessions GROUP BY status")}
            by_strength = {r["evidence_strength"]: r["n"] for r in
                           c.execute("SELECT evidence_strength, COUNT(*) n FROM sessions GROUP BY evidence_strength")}
            v = c.execute("SELECT COALESCE(SUM(n_verified),0) v, COALESCE(SUM(n_requirements),0) r FROM sessions").fetchone()
        n = t["n"]
        return {"total_sessions": n, "documents_processed": t["docs"], "by_status": by_status,
                "by_evidence_strength": by_strength,
                "eligible_rate": (by_status.get("ELIGIBLE", 0) / n) if n else None,
                "avg_processing_ms": round(t["ms"]) if t["ms"] is not None else None,
                "avg_records_selected": round(t["sel"], 2) if t["sel"] is not None else None,
                "requirements_verified": v["v"], "requirements_total": v["r"], "last_session_at": t["last"]}
