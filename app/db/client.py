"""Persistence layer: a small document-store abstraction with two backends.

MongoStore talks to MongoDB Atlas; FileStore keeps JSON files under state/store/.
The app picks Mongo when reachable and transparently falls back to files, so the
tool keeps working offline.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

from app.core import paths
from app.core.logging import get_logger

log = get_logger("db")


class FileStore:
    """JSON-file backend. Each collection is a dict of {id: document}."""

    def __init__(self, base: Path | None = None):
        self.base = base or (paths.STATE / "store")
        self.base.mkdir(parents=True, exist_ok=True)

    @property
    def backend(self) -> str:
        return "file"

    def _path(self, collection: str) -> Path:
        return self.base / f"{collection}.json"

    def _read(self, collection: str) -> dict:
        p = self._path(collection)
        return json.loads(p.read_text()) if p.exists() else {}

    def _write(self, collection: str, data: dict) -> None:
        self._path(collection).write_text(json.dumps(data, indent=2, default=str))

    def get(self, collection: str, doc_id: str) -> dict | None:
        return self._read(collection).get(doc_id)

    def put(self, collection: str, doc_id: str, doc: dict) -> None:
        data = self._read(collection)
        data[doc_id] = doc
        self._write(collection, data)

    def append(self, collection: str, doc: dict, doc_id: str | None = None) -> str:
        doc_id = doc_id or f"{int(time.time() * 1000)}"
        self.put(collection, doc_id, doc)
        return doc_id

    def all(self, collection: str) -> list[dict]:
        return list(self._read(collection).values())

    def ping(self) -> bool:
        return True

    def close(self) -> None:
        pass


class MongoStore:
    """MongoDB backend. One collection per logical store."""

    def __init__(self, uri: str, dbname: str):
        from pymongo import MongoClient

        self.client = MongoClient(uri, serverSelectionTimeoutMS=4000, appname="idx-quant-lab")
        self.db = self.client[dbname]

    @property
    def backend(self) -> str:
        return "mongodb"

    def ping(self) -> bool:
        self.client.admin.command("ping")
        return True

    def get(self, collection: str, doc_id: str) -> dict | None:
        return self.db[collection].find_one({"_id": doc_id})

    def put(self, collection: str, doc_id: str, doc: dict) -> None:
        self.db[collection].replace_one({"_id": doc_id}, {"_id": doc_id, **doc}, upsert=True)

    def append(self, collection: str, doc: dict, doc_id: str | None = None) -> str:
        if doc_id:
            self.put(collection, doc_id, doc)
            return doc_id
        return str(self.db[collection].insert_one(dict(doc)).inserted_id)

    def all(self, collection: str) -> list[dict]:
        return list(self.db[collection].find({}))

    def close(self) -> None:
        self.client.close()


def build_store(settings) -> object:
    """Return a MongoStore if configured and reachable.

    Raises RuntimeError if MONGODB_URI is set but MongoDB is unreachable,
    so the app fails to start with a clear message instead of silently
    falling back to the file store (which would give misleading auth errors).
    """
    if not settings.mongo_enabled:
        log.info("MONGODB_URI empty -> using file store")
        return FileStore()
    try:
        store = MongoStore(settings.mongodb_uri, settings.mongodb_db)
        store.ping()
        log.info("connected to MongoDB (%s)", settings.mongodb_db)
        return store
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(
            f"MONGODB_URI diatur tetapi MongoDB tidak terjangkau: {exc}"
        ) from exc
