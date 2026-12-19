"""Live endpoints: state, scan, config and holdings."""
from __future__ import annotations

import asyncio
import json
import threading
import uuid

from fastapi import APIRouter, Depends
from fastapi.requests import Request
from fastapi.responses import StreamingResponse

from app.api import deps
from app.core.config import Settings
from app.core.logging import get_logger
from app.db import ConfigRepository, SignalRepository
from app.models.schemas import ConfigUpdate, HoldingsUpdate, ScanRequest
from app.services import live
from app.services.notifier import TelegramNotifier
from app.services.progress import get_progress_store

router = APIRouter(prefix="/api/live", tags=["live"])
log = get_logger("api.live")


def _config(repo: ConfigRepository, settings: Settings) -> dict:
    return repo.seed_if_empty(live.default_config(settings))


def _scan(cfg: dict) -> dict:
    try:
        return live.scan(cfg, offline=True)
    except Exception as exc:
        log.warning("offline scan failed (%s); retrying online", exc)
        return live.scan(cfg, offline=False)


def _fill_holdings(state: dict, config_repo: ConfigRepository) -> dict:
    """Inject holdings from the config repo into the state if missing.

    Holdings are authoritative in the config repo (saved via /api/live/holdings).
    The signal doc may be missing them after a fresh scan that has no holdings.
    """
    if state.get("holdings"):
        return state
    cfg = config_repo.get()
    if cfg and cfg.get("holdings"):
        hmap = cfg["holdings"]
        state["holdings"] = [
            {"ticker": tk, "lots": v.get("lots", 0), "avg_cost": v.get("avg_cost", 0),
             "price": 0, "value": 0, "pnl": 0, "pnl_pct": 0, "stop_price": None, "stop_hit": False}
            for tk, v in hmap.items() if v.get("lots", 0) > 0
        ]
    return state


def _merge_holdings_from_signal(cfg: dict,
                                signal_repo: SignalRepository) -> dict:
    """Restore holdings from the previous signal into cfg before scanning."""
    if cfg.get("holdings"):
        return cfg
    prev = signal_repo.latest()
    if prev and prev.get("holdings"):
        cfg["holdings"] = {
            h["ticker"]: {"lots": h.get("lots", 0), "avg_cost": h.get("avg_cost", 0)}
            for h in prev["holdings"]
        }
    return cfg


@router.get("/state")
def get_state(config_repo: ConfigRepository = Depends(deps.get_config_repo),
              signal_repo: SignalRepository = Depends(deps.get_signal_repo),
              settings: Settings = Depends(deps.get_settings)) -> dict:
    state = signal_repo.latest()
    if not state or "instructions" not in state:
        cfg = _config(config_repo, settings)
        cfg = _merge_holdings_from_signal(cfg, signal_repo)
        state = _scan(cfg)
        signal_repo.save(state, live.history_entry(state))
    state = _fill_holdings(state, config_repo)
    return state


@router.get("/history")
def get_history(signal_repo: SignalRepository = Depends(deps.get_signal_repo)) -> list:
    return signal_repo.history()


@router.get("/config")
def get_config(config_repo: ConfigRepository = Depends(deps.get_config_repo),
               settings: Settings = Depends(deps.get_settings)) -> dict:
    return _config(config_repo, settings)


@router.post("/config")
def update_config(body: ConfigUpdate,
                  config_repo: ConfigRepository = Depends(deps.get_config_repo),
                  signal_repo: SignalRepository = Depends(deps.get_signal_repo),
                  settings: Settings = Depends(deps.get_settings)) -> dict:
    cfg = _config(config_repo, settings)
    cfg.update(body.model_dump(exclude_none=True))
    config_repo.save(cfg)
    state = _scan(cfg)
    signal_repo.save(state, live.history_entry(state))
    return state


@router.post("/holdings")
def update_holdings(body: HoldingsUpdate,
                    config_repo: ConfigRepository = Depends(deps.get_config_repo),
                    signal_repo: SignalRepository = Depends(deps.get_signal_repo),
                    settings: Settings = Depends(deps.get_settings)) -> dict:
    cfg = _config(config_repo, settings)
    cfg["holdings"] = {k: v.model_dump() for k, v in body.holdings.items()}
    config_repo.save(cfg)
    state = _scan(cfg)
    signal_repo.save(state, live.history_entry(state))
    return state


def _run_scan_in_background(scan_id: str, cfg: dict, offline: bool,
                            signal_repo: SignalRepository, notifier: TelegramNotifier,
                            config_repo: ConfigRepository) -> None:
    progress = get_progress_store()
    try:
        state = live.scan(cfg, offline=offline,
                          on_progress=lambda msg: progress.push(scan_id, msg))
        state["source"] = "Manual · tombol Scan dashboard"
        # Preserve holdings from config repo if scan produced none
        if not state.get("holdings"):
            cfg2 = config_repo.get()
            if cfg2 and cfg2.get("holdings"):
                hmap = cfg2["holdings"]
                state["holdings"] = [
                    {"ticker": tk, "lots": v.get("lots", 0), "avg_cost": v.get("avg_cost", 0),
                     "price": 0, "value": 0, "pnl": 0, "pnl_pct": 0,
                     "stop_price": None, "stop_hit": False}
                    for tk, v in hmap.items() if v.get("lots", 0) > 0
                ]
        signal_repo.save(state, live.history_entry(state))
        if notifier.enabled:
            try:
                notifier.send_signal(state)
            except Exception as exc:
                log.warning("telegram notify failed: %s", exc)
        progress.push(scan_id, "Scan selesai.")
    except Exception as exc:
        log.exception("background scan failed")
        progress.push(scan_id, f"ERROR: {exc}")
    finally:
        progress.finish(scan_id)


@router.post("/holdings/restore")
def restore_holdings(body: dict,
                     config_repo: ConfigRepository = Depends(deps.get_config_repo),
                     signal_repo: SignalRepository = Depends(deps.get_signal_repo),
                     settings: Settings = Depends(deps.get_settings)) -> dict:
    """One-shot restore: accepts {holdings: [...]} array to re-populate config."""
    items = body.get("holdings", [])
    hmap = {}
    for h in items:
        tk = h.get("ticker", "").strip().upper()
        if tk:
            hmap[tk] = {"lots": h.get("lots", 0), "avg_cost": h.get("avg_cost", 0)}
    cfg = _config(config_repo, settings)
    cfg["holdings"] = hmap
    config_repo.save(cfg)
    log.info("restored %d holdings from manual data", len(hmap))
    return {"restored": len(hmap), "holdings": hmap}


@router.post("/scan")
def run_scan(body: ScanRequest,
             config_repo: ConfigRepository = Depends(deps.get_config_repo),
             signal_repo: SignalRepository = Depends(deps.get_signal_repo),
             notifier: TelegramNotifier = Depends(deps.get_notifier),
             settings: Settings = Depends(deps.get_settings)) -> dict:
    cfg = _config(config_repo, settings)
    cfg = _merge_holdings_from_signal(cfg, signal_repo)
    scan_id = uuid.uuid4().hex[:12]
    progress = get_progress_store()
    progress.create(scan_id)

    if body.notify and notifier.enabled:
        try:
            notifier.send_start("Manual · tombol Scan dashboard")
        except Exception as exc:
            log.warning("start notification failed: %s", exc)

    thread = threading.Thread(target=_run_scan_in_background,
                              args=(scan_id, cfg, body.offline, signal_repo, notifier, config_repo),
                              daemon=True)
    thread.start()

    return {"scan_id": scan_id}


@router.get("/scan/{scan_id}/stream")
async def stream_scan(scan_id: str, request: Request):
    progress = get_progress_store()

    async def event_stream():
        cursor = 0
        while True:
            if await request.is_disconnected():
                break
            lines, cursor, done = progress.read_new(scan_id, cursor)
            for line in lines:
                yield f"data: {json.dumps({'text': line})}\n\n"
            if done:
                yield "event: done\ndata: {}\n\n"
                break
            await asyncio.sleep(0.5)
        progress.cleanup(scan_id)

    return StreamingResponse(event_stream(), media_type="text/event-stream")