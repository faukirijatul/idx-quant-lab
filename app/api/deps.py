"""FastAPI dependency providers. State lives on ``app.state`` (set in lifespan)."""
from __future__ import annotations

from fastapi import Request

from app.core.config import Settings
from app.db import BacktestRepository, ConfigRepository, SignalRepository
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
