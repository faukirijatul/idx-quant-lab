"""Telegram endpoints: connection test and manual broadcast."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.api import deps
from app.core.config import Settings
from app.db import ConfigRepository, SignalRepository
from app.models.schemas import TelegramMessage, TelegramTestRequest
from app.services import live
from app.services.notifier import TelegramNotifier

router = APIRouter(prefix="/api/telegram", tags=["telegram"])


@router.get("/status")
def status(notifier: TelegramNotifier = Depends(deps.get_notifier)) -> dict:
    return {"enabled": notifier.enabled,
            "channel": notifier.chat_id if notifier.enabled else None}


@router.post("/test")
def test(body: TelegramTestRequest = TelegramTestRequest(),
         notifier: TelegramNotifier = Depends(deps.get_notifier),
         signal_repo: SignalRepository = Depends(deps.get_signal_repo),
         config_repo: ConfigRepository = Depends(deps.get_config_repo),
         settings: Settings = Depends(deps.get_settings)) -> dict:
    """Send one of the real message types so its exact production format can be previewed:
    connection = ping, start = 'SCAN DIMULAI', result = full signal from the latest state
    (running an online scan first if nothing is saved yet)."""
    if not notifier.enabled:
        raise HTTPException(400, "Telegram belum dikonfigurasi (isi .env)")
    kind = (body.type or "connection").strip().lower()
    try:
        if kind == "connection":
            notifier.send_test()
        elif kind == "start":
            notifier.send_start("Manual · tes dari dashboard")
        elif kind == "result":
            state = signal_repo.latest()
            if not state or "instructions" not in state:
                cfg = config_repo.seed_if_empty(live.default_config(settings))
                state = live.scan(cfg, offline=False)
                signal_repo.save(state, live.history_entry(state))
            notifier.send_signal({**state, "source": "Tes · pratinjau dari dashboard"})
        else:
            raise HTTPException(400, f"Jenis pesan tidak dikenal: {kind} "
                                     "(pilihan: connection, start, result)")
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(502, str(exc))
    return {"status": "sent", "type": kind}


@router.post("/notify")
def notify(body: TelegramMessage,
           notifier: TelegramNotifier = Depends(deps.get_notifier),
           signal_repo: SignalRepository = Depends(deps.get_signal_repo)) -> dict:
    if not notifier.enabled:
        raise HTTPException(400, "Telegram belum dikonfigurasi (isi .env)")
    try:
        if body.text:
            notifier.send(body.text)
        else:
            state = signal_repo.latest()
            if not state:
                raise HTTPException(404, "Belum ada sinyal. Jalankan scan dulu.")
            notifier.send_signal(state)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(502, str(exc))
    return {"status": "sent"}
