"""Telegram endpoints: connection test and manual broadcast."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.api import deps
from app.db import SignalRepository
from app.models.schemas import TelegramMessage
from app.services.notifier import TelegramNotifier

router = APIRouter(prefix="/api/telegram", tags=["telegram"])


@router.get("/status")
def status(notifier: TelegramNotifier = Depends(deps.get_notifier)) -> dict:
    return {"enabled": notifier.enabled,
            "channel": notifier.chat_id if notifier.enabled else None}


@router.post("/test")
def test(notifier: TelegramNotifier = Depends(deps.get_notifier)) -> dict:
    if not notifier.enabled:
        raise HTTPException(400, "Telegram belum dikonfigurasi (isi .env)")
    try:
        notifier.send_test()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(502, str(exc))
    return {"status": "sent"}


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
