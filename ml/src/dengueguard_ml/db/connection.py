"""Database connection + transaction management (SQLite and PostgreSQL).

* PostgreSQL (the project's Neon database): ``postgresql://...`` - needs ``psycopg[binary]`` (optional).
  A ``postgresql+asyncpg://`` URL as used by the FastAPI backend is accepted and converted
  (the asyncpg-only ``ssl=`` query option becomes libpq's ``sslmode=``).
* SQLite: ``sqlite:///relative.db`` / ``sqlite:////abs/path.db`` / ``sqlite:///:memory:``
  (used for local development and the automated tests).

SQL in this package uses ``?`` placeholders; they are converted to ``%s`` for PostgreSQL.
The API is synchronous. From async FastAPI routes call it through ``anyio.to_thread.run_sync`` /
``asyncio.to_thread`` so the event loop is not blocked.
"""
from __future__ import annotations

import logging
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Sequence
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

log = logging.getLogger(__name__)


class DatabaseError(RuntimeError):
    """Connection or query failure (wraps the driver's exception)."""


def normalize_url(url: str) -> tuple[str, str]:
    """Return ``(dialect, driver_url)``. ``dialect`` is 'sqlite' or 'postgres'."""
    if not url:
        raise DatabaseError("Database URL is empty. Set DENGUEGUARD_DATABASE_URL (see .env.example).")
    scheme = url.split(":", 1)[0].lower()
    if scheme.startswith("sqlite"):
        return "sqlite", url
    if scheme.startswith(("postgres", "postgresql")):
        parts = urlsplit(url)
        base = "postgresql"  # drop "+asyncpg" / "+psycopg" driver suffixes
        query = []
        for k, v in parse_qsl(parts.query, keep_blank_values=True):
            if k == "ssl":
                k = "sslmode"
                v = {"true": "require", "1": "require", "false": "disable", "0": "disable"}.get(v.lower(), v)
            query.append((k, v))
        return "postgres", urlunsplit((base, parts.netloc, parts.path, urlencode(query), parts.fragment))
    raise DatabaseError(f"Unsupported database URL scheme '{scheme}' (use sqlite or postgresql)")


def _sqlite_path(url: str) -> str:
    rest = url.split("://", 1)[1] if "://" in url else url
    if rest.startswith("/"):
        rest = rest[1:]          # sqlite:///x.db -> x.db ; sqlite:////abs -> /abs
    return rest or ":memory:"


class Session:
    """A connection inside a transaction. Obtain from ``Database.transaction()``."""

    def __init__(self, conn: Any, dialect: str):
        self._conn = conn
        self.dialect = dialect

    def _sql(self, sql: str) -> str:
        return sql.replace("?", "%s") if self.dialect == "postgres" else sql

    def execute(self, sql: str, params: Sequence[Any] = ()) -> int:
        """Run a statement, return affected row count."""
        try:
            cur = self._conn.cursor()
            cur.execute(self._sql(sql), tuple(params))
            n = cur.rowcount
            cur.close()
            return n
        except Exception as e:  # noqa: BLE001
            raise DatabaseError(f"{e} | SQL: {sql[:200]}") from e

    def executemany(self, sql: str, rows: Sequence[Sequence[Any]]) -> None:
        try:
            cur = self._conn.cursor()
            cur.executemany(self._sql(sql), [tuple(r) for r in rows])
            cur.close()
        except Exception as e:  # noqa: BLE001
            raise DatabaseError(f"{e} | SQL: {sql[:200]}") from e

    def query(self, sql: str, params: Sequence[Any] = ()) -> list[dict]:
        try:
            cur = self._conn.cursor()
            cur.execute(self._sql(sql), tuple(params))
            if cur.description is None:
                cur.close()
                return []
            cols = [c[0] for c in cur.description]
            rows = [dict(zip(cols, r)) if not isinstance(r, dict) else r for r in cur.fetchall()]
            cur.close()
            return rows
        except Exception as e:  # noqa: BLE001
            raise DatabaseError(f"{e} | SQL: {sql[:200]}") from e

    def query_one(self, sql: str, params: Sequence[Any] = ()) -> dict | None:
        rows = self.query(sql, params)
        return rows[0] if rows else None

    def insert_returning_id(self, sql: str, params: Sequence[Any] = (), id_column: str = "id") -> int:
        """INSERT ... and return the new primary key (works on SQLite >= 3.35 and PostgreSQL)."""
        row = self.query_one(f"{sql} RETURNING {id_column}", params)
        if row is None:
            raise DatabaseError("INSERT returned no id")
        return int(row[id_column])


class Database:
    """Entry point. One instance per process is fine; connections are short-lived."""

    def __init__(self, url: str, *, retries: int = 3, retry_delay: float = 0.5):
        self.dialect, self.url = normalize_url(url)
        self.retries = retries
        self.retry_delay = retry_delay
        self._lock = threading.RLock()
        self._memory_conn: sqlite3.Connection | None = None

    # ---------------------------------------------------------------- raw connection
    def _connect(self) -> Any:
        last: Exception | None = None
        for attempt in range(1, self.retries + 1):
            try:
                if self.dialect == "sqlite":
                    path = _sqlite_path(self.url)
                    if path == ":memory:":
                        if self._memory_conn is None:
                            self._memory_conn = self._open_sqlite(":memory:")
                        return self._memory_conn
                    Path(path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
                    return self._open_sqlite(path)
                try:
                    import psycopg
                    from psycopg.rows import dict_row
                except ImportError as e:
                    raise DatabaseError(
                        "PostgreSQL URL given but 'psycopg' is not installed. "
                        "Run: pip install \"psycopg[binary]>=3.1\""
                    ) from e
                return psycopg.connect(self.url, row_factory=dict_row, connect_timeout=10)
            except DatabaseError:
                raise
            except Exception as e:  # noqa: BLE001
                last = e
                log.warning("DB connect attempt %d/%d failed: %s", attempt, self.retries, e)
                time.sleep(self.retry_delay * attempt)
        raise DatabaseError(f"Could not connect to the database after {self.retries} attempts: {last}")

    @staticmethod
    def _open_sqlite(path: str) -> sqlite3.Connection:
        conn = sqlite3.connect(path, timeout=15, check_same_thread=False, isolation_level=None)
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 15000")
        if path != ":memory:":
            conn.execute("PRAGMA journal_mode = WAL")
        return conn

    # ---------------------------------------------------------------- transactions
    @contextmanager
    def transaction(self) -> Iterator[Session]:
        """Commit on success, roll back on any exception."""
        with self._lock if self.dialect == "sqlite" and self._memory_conn is not None else _null():
            conn = self._connect()
            try:
                if self.dialect == "sqlite":
                    conn.execute("BEGIN IMMEDIATE")
                yield Session(conn, self.dialect)
                conn.commit() if self.dialect == "postgres" else conn.execute("COMMIT")
            except BaseException:
                try:
                    conn.rollback() if self.dialect == "postgres" else conn.execute("ROLLBACK")
                except Exception:  # noqa: BLE001
                    pass
                raise
            finally:
                if not (self.dialect == "sqlite" and self._memory_conn is conn):
                    conn.close()

    def close(self) -> None:
        if self._memory_conn is not None:
            self._memory_conn.close()
            self._memory_conn = None

    def ping(self) -> bool:
        try:
            with self.transaction() as s:
                s.query("SELECT 1 AS ok")
            return True
        except Exception as e:  # noqa: BLE001
            log.error("DB ping failed: %s", e)
            return False


@contextmanager
def _null() -> Iterator[None]:
    yield
