"""Keep a compressed copy of the SQLite world in PostgreSQL (set DATABASE_URL)."""
import gzip
import os
import sqlite3
import tempfile

TABLE = ("CREATE TABLE IF NOT EXISTS genesis_snapshots(id BIGSERIAL PRIMARY KEY,"
         " created TIMESTAMPTZ DEFAULT now(), data BYTEA NOT NULL)")
# keep the newest 12, plus the last snapshot of each of the newest 7 days
PRUNE = ("DELETE FROM genesis_snapshots WHERE id NOT IN"
         " (SELECT id FROM genesis_snapshots ORDER BY id DESC LIMIT 12) AND id NOT IN"
         " (SELECT max(id) FROM genesis_snapshots GROUP BY created::date ORDER BY 1 DESC LIMIT 7)")


class PgStore:
    def __init__(self, url: str):
        import psycopg  # only needed when DATABASE_URL is set
        self._connect = lambda: psycopg.connect(url, connect_timeout=15)
        with self._connect() as db:
            db.execute(TABLE)

    def put(self, data: bytes) -> None:
        with self._connect() as db:
            db.execute("INSERT INTO genesis_snapshots(data) VALUES (%s)", (data,))
            db.execute(PRUNE)

    def latest(self) -> bytes | None:
        with self._connect() as db:
            row = db.execute("SELECT data FROM genesis_snapshots ORDER BY id DESC LIMIT 1").fetchone()
        return bytes(row[0]) if row else None


def from_env():
    url = os.getenv("DATABASE_URL")
    return PgStore(url) if url else None


def backup(world, store) -> None:
    with tempfile.TemporaryDirectory() as folder:
        with open(world.save(os.path.join(folder, "s.db")), "rb") as f:
            store.put(gzip.compress(f.read()))


def restore(path: str, store) -> bool:
    """Fetch the latest copy if the local file is missing. Errors are NOT caught:
    failing to start is safer than creating a new world over a saved one."""
    if store is None or os.path.exists(path):
        return False
    data = store.latest()
    if data is None:
        return False
    partial = path + ".restore.tmp"
    with open(partial, "wb") as f:
        f.write(gzip.decompress(data))
    db = sqlite3.connect(partial)
    try:
        if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise RuntimeError("stored snapshot is damaged")
    finally:
        db.close()
    os.replace(partial, path)
    return True
