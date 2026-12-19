"""Health & status endpoints."""
from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends

from app import __version__
from app.api import deps
from app.core.config import Settings

router = APIRouter(tags=["health"])


@router.get("/api/health")
def health(settings: Settings = Depends(deps.get_settings), store=Depends(deps.get_store)) -> dict:
    try:
        store.ping()
        store_ok = True
    except Exception:  # noqa: BLE001
        store_ok = False
    return {
        "status": "ok",
        "version": __version__,
        "time": dt.datetime.now().isoformat(timespec="seconds"),
        "storage": {"backend": store.backend, "reachable": store_ok},
        "telegram": {"enabled": settings.telegram_enabled},
        "mongo": {"configured": settings.mongo_enabled},
        "backtest_enabled": settings.backtest_enabled,
    }
