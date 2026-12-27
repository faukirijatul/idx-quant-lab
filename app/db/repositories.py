"""Repositories: typed access to each collection, backend-agnostic."""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import json
import secrets
from typing import Optional

from app.core import paths
from app.core.logging import get_logger

log = get_logger("db.repos")

CONFIG = "config"
SIGNALS = "signals"
HISTORY = "history"
BACKTESTS = "backtests"

USERS = "users"
TOKENS = "tokens"

CONFIG_ID = "live"
LATEST_ID = "latest"


def _clean(doc: dict | None) -> dict | None:
    if doc is None:
        return None
    return {k: v for k, v in doc.items() if k != "_id"}


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex()


def verify_password(password: str, salt: str, expected: str) -> bool:
    return hmac.compare_digest(hash_password(password, salt), expected)


def new_salt() -> str:
    return secrets.token_hex(16)


class UserRepository:
    """User accounts (admin/user) + login tokens."""

    def __init__(self, store):
        self.store = store

    def find_by_email(self, email: str) -> dict | None:
        email = email.strip().lower()
        return _clean(self.store.get(USERS, email))

    def create(self, email: str, password: str, name: Optional[str] = None, role: str = "user") -> dict:
        email = email.strip().lower()
        salt = new_salt()
        doc = {
            "_id": email,
            "email": email,
            "name": name or email.split("@")[0],
            "role": role,
            "salt": salt,
            "password_hash": hash_password(password, salt),
            "created_at": dt.datetime.now().isoformat(timespec="seconds"),
        }
        self.store.put(USERS, email, doc)
        return {"id": doc["_id"], "email": doc["email"], "name": doc.get("name"), "role": doc["role"]}

    def find_by_token(self, token: str) -> dict | None:
        doc = _clean(self.store.get(TOKENS, token))
        if not doc:
            return None
        user = self.find_by_email(doc.get("user_email", ""))
        return user

    def create_token(self, user_email: str) -> str:
        user_email = user_email.strip().lower()
        token = secrets.token_urlsafe(32)
        self.store.put(TOKENS, token, {"_id": token, "user_email": user_email})
        return token

    @staticmethod
    def to_out(user: dict) -> dict:
        return {"id": user.get("_id", user.get("id", user["email"])), "email": user["email"],
                "name": user.get("name"), "role": user["role"]}


class ConfigRepository:
    """Live engine configuration (mode, capital, holdings, ...)."""

    def __init__(self, store):
        self.store = store

    def get(self) -> dict | None:
        return _clean(self.store.get(CONFIG, CONFIG_ID))

    def save(self, config: dict) -> None:
        self.store.put(CONFIG, CONFIG_ID, config)

    def seed_if_empty(self, default: dict) -> dict:
        """Load config; on first run seed it from default (or config file).

        One-time migration: configs saved by the old strategy (top 5 / near-high 75% /
        IHSG SMA200 filter) are upgraded to the current strategy (top 3 / 85% / no trend
        filter). Capital, holdings and other user settings are preserved; the migrated
        doc is stamped with strategy_version so it only runs once.
        """
        current = self.get()
        if current:
            legacy = (current.get("top_n") == 5 and current.get("near_high_pct") == 75
                      and current.get("trend_filter") == 200)
            if legacy and current.get("strategy_version") != 2:
                current.update({"top_n": 3, "near_high_pct": 85, "trend_filter": 0,
                                "strategy_version": 2})
                self.save(current)
            return current
        seed = dict(default)
        if paths.LIVE_CONFIG.exists():
            try:
                seed.update(json.loads(paths.LIVE_CONFIG.read_text()))
            except Exception:  # noqa: BLE001
                pass
        self.save(seed)
        return seed


class SignalRepository:
    """Latest live state + append-only audit history."""

    def __init__(self, store):
        self.store = store

    def latest(self) -> dict | None:
        return _clean(self.store.get(SIGNALS, LATEST_ID))

    def save(self, state: dict, history: dict) -> None:
        self.store.put(SIGNALS, LATEST_ID, state)
        self.store.append(HISTORY, history, doc_id=f"{history['mode']}:{history['as_of']}")

    def history(self) -> list[dict]:
        rows = [_clean(d) for d in self.store.all(HISTORY)]
        return sorted(rows, key=lambda r: r.get("as_of", ""))


class BacktestRepository:
    """Snapshots of backtest runs."""

    def __init__(self, store):
        self.store = store

    def save(self, snapshot: dict, run_id: str | None = None) -> str:
        return self.store.append(BACKTESTS, snapshot, doc_id=run_id)

    def save_full(self, result: dict) -> None:
        """Persist the FULL backtest result (strategies + detail) as the shared
        snapshot the VPS dashboard serves to the Backtest tab. Stored under a
        fixed id so re-uploads from the laptop simply overwrite it."""
        self.store.put(BACKTESTS, "full_latest", result)

    def latest(self) -> dict | None:
        full = _clean(self.store.get(BACKTESTS, "full_latest"))
        if full and full.get("detail"):
            return full
        if paths.BACKTEST_JSON.exists():
            return json.loads(paths.BACKTEST_JSON.read_text())
        return None
