"""FastAPI dependency providers. State lives on ``app.state`` (set in lifespan)."""
from __future__ import annotations

from fastapi import Depends, HTTPException, Request

from app.core.config import Settings
from app.db import BacktestRepository, ConfigRepository, SignalRepository, UserRepository
from app.services.notifier import TelegramNotifier


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_store(request: Request):
    return request.app.state.store


def get_config_repo(request: Request) -> ConfigRepository:
    return request.app.state.config_repo


def get_signal_repo(request: Request) -> SignalRepository:
    return request.app.state.signal_repo


def get_backtest_repo(request: Request) -> BacktestRepository:
    return request.app.state.backtest_repo


def get_notifier(request: Request) -> TelegramNotifier:
    return request.app.state.notifier


def get_user_repo(request: Request) -> UserRepository:
    return request.app.state.user_repo


def get_current_user(request: Request, user_repo: UserRepository = Depends(get_user_repo)) -> dict:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    token = auth.split(" ", 1)[1].strip()
    user = user_repo.find_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Token tidak valid")
    return UserRepository.to_out(user)
