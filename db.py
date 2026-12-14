import json
import os
import sqlite3
from contextlib import contextmanager
import bcrypt
from passlib.context import CryptContext

DB_PATH = os.getenv("DB_PATH", "research_store.db")
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_cursor():
    conn = get_conn()
    try:
        cur = conn.cursor()
        yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT    NOT NULL UNIQUE,
    full_name     TEXT    NOT NULL,
    password_hash TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
    last_login    TEXT
);

CREATE TABLE IF NOT EXISTS research_sessions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic         TEXT    NOT NULL,
    queries       TEXT,
    sources       TEXT,
    evidence      TEXT,
    report        TEXT,
    elapsed_sec   REAL,
    model_used    TEXT,
    temperature   REAL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rs_user
    ON research_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS document_sessions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename      TEXT    NOT NULL,
    file_size_kb  REAL,
    mime_type     TEXT,
    full_text     TEXT,
    summary       TEXT,
    key_findings  TEXT,
    key_topics    TEXT,
    metadata_info TEXT,
    question      TEXT,
    answer        TEXT,
    model_used    TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ds_user
    ON document_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_history (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role          TEXT    NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
    content       TEXT    NOT NULL,
    session_tag   TEXT    NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ch_user
    ON chat_history(user_id, session_tag, created_at);
"""


def init_db():
    """Called once at app startup to ensure all tables & indexes exist."""
    with db_cursor() as cur:
        cur.executescript(SCHEMA_SQL)


def _hash_password(password: str) -> str:
    try:
        return pwd_ctx.hash(password)
    except Exception:
        return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _verify_password(password: str, password_hash: str) -> bool:
    try:
        if pwd_ctx.verify(password, password_hash):
            return True
    except Exception:
        pass
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


# ── Auth ──────────────────────────────────────────────────────────────────────

def create_user(email: str, full_name: str, password: str) -> dict:
    norm_email = email.strip().lower()
    clean_name = full_name.strip()
    pw_hash = _hash_password(password)
    with db_cursor() as cur:
        cur.execute(
            "INSERT INTO users (email, full_name, password_hash) VALUES (?,?,?)",
            (norm_email, clean_name, pw_hash),
        )
        user_id = cur.lastrowid
        row = cur.execute(
            "SELECT id, email, full_name, created_at, last_login FROM users WHERE id=?",
            (user_id,),
        ).fetchone()
    return dict(row)


def verify_login(email: str, password: str) -> dict | None:
    norm_email = email.strip().lower()
    if not norm_email or not password:
        return None
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT id, email, full_name, password_hash, created_at, last_login FROM users WHERE LOWER(TRIM(email))=?",
            (norm_email,),
        ).fetchone()
        if not row:
            return None
        if not _verify_password(password, row["password_hash"]):
            return None
        cur.execute(
            "UPDATE users SET last_login = datetime('now') WHERE id=?",
            (row["id"],),
        )
        updated = cur.execute(
            "SELECT id, email, full_name, created_at, last_login FROM users WHERE id=?",
            (row["id"],),
        ).fetchone()
    return dict(updated)


def get_user_by_id(user_id: int) -> dict | None:
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT id, email, full_name, created_at, last_login FROM users WHERE id=?",
            (user_id,),
        ).fetchone()
    return dict(row) if row else None


def get_user_by_email(email: str) -> dict | None:
    norm_email = email.strip().lower()
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT id, email, full_name, created_at, last_login FROM users WHERE LOWER(TRIM(email))=?",
            (norm_email,),
        ).fetchone()
    return dict(row) if row else None


def update_user_password(email: str, new_password: str) -> bool:
    norm_email = email.strip().lower()
    pw_hash = _hash_password(new_password)
    with db_cursor() as cur:
        cur.execute(
            "UPDATE users SET password_hash=? WHERE LOWER(TRIM(email))=?",
            (pw_hash, norm_email),
        )
        return cur.rowcount > 0


# ── Research ──────────────────────────────────────────────────────────────────

def save_research(user_id, topic, queries, sources, evidence, report, elapsed, model, temp) -> int:
    with db_cursor() as cur:
        cur.execute(
            """INSERT INTO research_sessions
               (user_id,topic,queries,sources,evidence,report,elapsed_sec,model_used,temperature)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (
                user_id,
                topic,
                json.dumps(queries),
                json.dumps(sources),
                json.dumps(evidence),
                report,
                elapsed,
                model,
                temp,
            ),
        )
        return cur.lastrowid


def _deserialize_research(row) -> dict:
    d = dict(row)
    for key, default in [("queries", []), ("sources", []), ("evidence", [])]:
        raw = d.get(key)
        if isinstance(raw, str):
            try:
                d[key] = json.loads(raw)
            except Exception:
                d[key] = default
        elif raw is None:
            d[key] = default
    return d


def get_latest_research(user_id: int) -> dict | None:
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT * FROM research_sessions WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT 1",
            (user_id,),
        ).fetchone()
    return _deserialize_research(row) if row else None


def get_research_history(user_id: int, limit: int = 30) -> list[dict]:
    with db_cursor() as cur:
        rows = cur.execute(
            "SELECT id, user_id, topic, queries, sources, evidence, report, elapsed_sec, model_used, temperature, created_at "
            "FROM research_sessions WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    return [_deserialize_research(r) for r in rows]


def get_research_by_id(session_id: int, user_id: int) -> dict | None:
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT * FROM research_sessions WHERE id=? AND user_id=?",
            (session_id, user_id),
        ).fetchone()
    return _deserialize_research(row) if row else None


def delete_research(session_id: int, user_id: int) -> bool:
    with db_cursor() as cur:
        cur.execute(
            "DELETE FROM research_sessions WHERE id=? AND user_id=?",
            (session_id, user_id),
        )
        return cur.rowcount > 0


# ── Document ──────────────────────────────────────────────────────────────────

def save_document(
    user_id,
    filename,
    file_size_kb,
    mime,
    full_text,
    summary,
    key_findings,
    key_topics,
    metadata_info,
    question,
    answer,
    model,
) -> int:
    with db_cursor() as cur:
        cur.execute(
            """INSERT INTO document_sessions
               (user_id,filename,file_size_kb,mime_type,full_text,summary,
                key_findings,key_topics,metadata_info,question,answer,model_used)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                user_id,
                filename,
                file_size_kb,
                mime,
                (full_text or "")[:8000],
                summary,
                key_findings,
                json.dumps(key_topics) if isinstance(key_topics, list) else key_topics,
                metadata_info,
                question,
                answer,
                model,
            ),
        )
        return cur.lastrowid


def _deserialize_document(row) -> dict:
    d = dict(row)
    raw_topics = d.get("key_topics")
    if isinstance(raw_topics, str):
        try:
            d["key_topics"] = json.loads(raw_topics)
        except Exception:
            d["key_topics"] = []
    elif raw_topics is None:
        d["key_topics"] = []
    return d


def get_latest_document(user_id: int) -> dict | None:
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT * FROM document_sessions WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT 1",
            (user_id,),
        ).fetchone()
    return _deserialize_document(row) if row else None


def get_document_history(user_id: int, limit: int = 30) -> list[dict]:
    with db_cursor() as cur:
        rows = cur.execute(
            "SELECT * FROM document_sessions WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    return [_deserialize_document(r) for r in rows]


def get_document_by_id(doc_id: int, user_id: int) -> dict | None:
    with db_cursor() as cur:
        row = cur.execute(
            "SELECT * FROM document_sessions WHERE id=? AND user_id=?",
            (doc_id, user_id),
        ).fetchone()
    return _deserialize_document(row) if row else None


def delete_document(doc_id: int, user_id: int) -> bool:
    with db_cursor() as cur:
        cur.execute(
            "DELETE FROM document_sessions WHERE id=? AND user_id=?",
            (doc_id, user_id),
        )
        return cur.rowcount > 0


# ── Chat ──────────────────────────────────────────────────────────────────────

def save_chat_msg(user_id: int, role: str, content: str, session_tag: str):
    with db_cursor() as cur:
        cur.execute(
            "INSERT INTO chat_history (user_id,role,content,session_tag) VALUES (?,?,?,?)",
            (user_id, role, content, session_tag),
        )


def get_chat_history(user_id: int, session_tag: str, limit: int = 50) -> list[dict]:
    with db_cursor() as cur:
        rows = cur.execute(
            "SELECT id, role, content, session_tag, created_at FROM chat_history "
            "WHERE user_id=? AND session_tag=? "
            "ORDER BY created_at DESC, id DESC LIMIT ?",
            (user_id, session_tag, limit),
        ).fetchall()
    return [dict(r) for r in reversed(rows)]


def clear_chat_history(user_id: int, session_tag: str):
    with db_cursor() as cur:
        cur.execute(
            "DELETE FROM chat_history WHERE user_id=? AND session_tag=?",
            (user_id, session_tag),
        )
