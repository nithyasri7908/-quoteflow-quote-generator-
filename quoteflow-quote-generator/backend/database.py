"""SQLite database access and duplicate-prevention logic for QUOTEFLOW."""

from __future__ import annotations

import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

HISTORY_LIMIT = 10


def normalize_text(value: str) -> str:
    """Collapse surrounding and repeated whitespace for consistent storage."""
    return re.sub(r"\s+", " ", value.strip())


def get_database_path() -> str:
    """Resolve the SQLite database path from DATABASE_PATH or local default."""
    configured = os.environ.get("DATABASE_PATH", "").strip()
    if configured:
        return os.path.abspath(configured)
    default_dir = Path(__file__).resolve().parent / "data"
    return str(default_dir / "quotes.db")


@contextmanager
def get_connection(db_path: Optional[str] = None) -> Iterator[sqlite3.Connection]:
    """Yield a configured SQLite connection and close it reliably."""
    resolved_path = db_path or get_database_path()
    if resolved_path != ":memory:":
        os.makedirs(os.path.dirname(resolved_path), exist_ok=True)

    conn = sqlite3.connect(resolved_path, timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        yield conn
    finally:
        conn.close()


def init_db(db_path: Optional[str] = None) -> None:
    """Create the quotes table and index if they do not already exist."""
    with get_connection(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS quotes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                quote_text TEXT NOT NULL UNIQUE,
                author TEXT NOT NULL,
                fetched_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_quotes_fetched_at
            ON quotes (fetched_at DESC, id DESC);
            """
        )
        conn.commit()


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": int(row["id"]),
        "quote_text": str(row["quote_text"]),
        "author": str(row["author"]),
        "fetched_at": str(row["fetched_at"]),
    }


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def save_unique_quote(
    raw_quote_text: str,
    raw_author: str,
    fetched_at: Optional[str] = None,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Save a quote only if its normalized text does not already exist."""
    quote_text = normalize_text(raw_quote_text)
    author = normalize_text(raw_author)
    if not quote_text or not author:
        raise ValueError("Quote text and author must be non-empty.")

    timestamp = fetched_at or datetime.now(timezone.utc).isoformat()

    with get_connection(db_path) as conn:
        existing = conn.execute(
            """
            SELECT id, quote_text, author, fetched_at
            FROM quotes
            WHERE LOWER(quote_text) = LOWER(?)
            LIMIT 1;
            """,
            (quote_text,),
        ).fetchone()

        if existing is not None:
            return {
                "quote": _row_to_dict(existing),
                "is_duplicate": True,
                "message": "Already in your history.",
            }

        try:
            cursor = conn.execute(
                """
                INSERT INTO quotes (quote_text, author, fetched_at)
                VALUES (?, ?, ?);
                """,
                (quote_text, author, timestamp),
            )
            conn.commit()
            inserted = conn.execute(
                """
                SELECT id, quote_text, author, fetched_at
                FROM quotes
                WHERE id = ?;
                """,
                (cursor.lastrowid,),
            ).fetchone()
            if inserted is None:
                raise sqlite3.DatabaseError("Inserted quote could not be read back.")
            return {
                "quote": _row_to_dict(inserted),
                "is_duplicate": False,
                "message": "Saved to your history.",
            }
        except sqlite3.IntegrityError:
            conn.rollback()
            preserved = conn.execute(
                """
                SELECT id, quote_text, author, fetched_at
                FROM quotes
                WHERE LOWER(quote_text) = LOWER(?)
                LIMIT 1;
                """,
                (quote_text,),
            ).fetchone()
            if preserved is not None:
                return {
                    "quote": _row_to_dict(preserved),
                    "is_duplicate": True,
                    "message": "Already in your history.",
                }
            raise


def get_quote_history(
    search_query: Optional[str] = None,
    limit: int = HISTORY_LIMIT,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Return up to the latest 10 unique quotes ordered by fetched_at descending."""
    safe_limit = max(1, min(50, int(limit)))
    cleaned = normalize_text(search_query) if search_query else ""

    with get_connection(db_path) as conn:
        if cleaned:
            pattern = f"%{_escape_like(cleaned)}%"
            rows: List[sqlite3.Row] = conn.execute(
                """
                SELECT id, quote_text, author, fetched_at
                FROM quotes
                WHERE quote_text LIKE ? ESCAPE '\\'
                   OR author LIKE ? ESCAPE '\\'
                ORDER BY fetched_at DESC, id DESC
                LIMIT ?;
                """,
                (pattern, pattern, safe_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, quote_text, author, fetched_at
                FROM quotes
                ORDER BY fetched_at DESC, id DESC
                LIMIT ?;
                """,
                (safe_limit,),
            ).fetchall()

    quotes = [_row_to_dict(row) for row in rows]
    return {
        "quotes": quotes,
        "count": len(quotes),
    }


def get_quote_stats(db_path: Optional[str] = None) -> Dict[str, Any]:
    """Return total unique quotes, displayed history count, and latest fetch date."""
    with get_connection(db_path) as conn:
        total_row = conn.execute("SELECT COUNT(*) AS total FROM quotes;").fetchone()
        latest_row = conn.execute(
            """
            SELECT fetched_at
            FROM quotes
            ORDER BY fetched_at DESC, id DESC
            LIMIT 1;
            """
        ).fetchone()

    total_unique = int(total_row["total"]) if total_row else 0
    return {
        "total_unique_quotes": total_unique,
        "displayed_history_count": min(total_unique, HISTORY_LIMIT),
        "latest_quote_date": str(latest_row["fetched_at"]) if latest_row else None,
    }


def check_db_health(db_path: Optional[str] = None) -> bool:
    """Verify SQLite connectivity with a lightweight SELECT 1 check."""
    try:
        with get_connection(db_path) as conn:
            row = conn.execute("SELECT 1 AS ok;").fetchone()
            return bool(row and row["ok"] == 1)
    except sqlite3.Error:
        return False
