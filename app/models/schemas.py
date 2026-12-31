"""API request/response schemas.

Uses ``typing.Optional`` (not PEP 604 unions) so the models resolve on Python 3.9.
"""
from __future__ import annotations

from typing import Dict, Optional

from pydantic import BaseModel, Field


class Holding(BaseModel):
    lots: int = 0
    avg_cost: float = 0


class ScanRequest(BaseModel):
    offline: bool = False
    notify: bool = True


class ConfigUpdate(BaseModel):
    mode: Optional[str] = None
    capital: Optional[float] = None
    top_n: Optional[int] = None
    lookback: Optional[int] = None
    skip_days: Optional[int] = None
    near_high_pct: Optional[float] = None
    stop_loss_pct: Optional[float] = None
    trend_filter: Optional[int] = None
    min_turnover_bn: Optional[float] = None
    fee_buy_pct: Optional[float] = None
    fee_sell_pct: Optional[float] = None
    paper: Optional[bool] = None


class HoldingsUpdate(BaseModel):
    holdings: Dict[str, Holding] = Field(default_factory=dict)


class TradeRequest(BaseModel):
    ticker: str
    lots: int = Field(gt=0)
    price: float = Field(gt=0)
    fee_pct: Optional[float] = Field(default=None, ge=0)


class TelegramMessage(BaseModel):
    text: Optional[str] = None


class TelegramTestRequest(BaseModel):
    type: str = "connection"  # connection | start | result


class UserCreate(BaseModel):
    email: str
    password: str
    name: Optional[str] = None


class UserLogin(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: str
    email: str
    name: Optional[str] = None
    role: str


class AuthResponse(BaseModel):
    token: str
    user: UserOut
