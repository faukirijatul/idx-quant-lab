"""Backtest endpoints: serve the latest result, optionally recompute it."""
from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException

from app.api import deps
from app.core.config import get_settings
from app.db import BacktestRepository
from app.services import backtest as bt

router = APIRouter(prefix="/api/backtest", tags=["backtest"])


@router.get("")
def get_backtest(repo: BacktestRepository = Depends(deps.get_backtest_repo)) -> dict:
    # The dashboard needs the FULL result (strategies + detail/trades). The repo only
    # stores a small audit snapshot ({meta, ranking}) — serving that breaks the UI
    # (DATA.detail undefined). Prefer the persisted results.json, fall back to repo.
    result = bt.load_backtest()
    if result and result.get("detail"):
        return result
    result = repo.latest()
    if not result:
        raise HTTPException(404, "Belum ada hasil backtest. Jalankan: make backtest")
    if not result.get("detail") and result.get("detailed"):
        result = {**result, "detail": result["detailed"]}
    return result


@router.post("/run")
def run_backtest(repo: BacktestRepository = Depends(deps.get_backtest_repo)) -> dict:
    """Recompute the backtest over the cached data and persist a snapshot."""
    if not get_settings().backtest_enabled:
        raise HTTPException(
            403, "Backtest dimatikan di server ini. Jalankan `make backtest` di laptop.")
    if not get_settings().backtest_run_enabled:
        raise HTTPException(
            403, "Menjalankan backtest dikunci di server ini (hasil berasal dari snapshot "
                 "laptop). Jalankan `make backtest` di laptop, lalu upload ulang snapshotnya.")
    result = bt.run_backtest(write=True)
    run_id = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    repo.save({"meta": result["meta"], "ranking": result["ranking"]}, run_id=run_id)
    return {"status": "ok", "run_id": run_id, "meta": result["meta"]}
