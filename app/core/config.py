"""Application settings, loaded from the environment / .env file."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core import paths


class Settings(BaseSettings):
    """All configuration in one place. Env var names are case-insensitive."""

    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    # --- persistence ---
    mongodb_uri: str = ""
    mongodb_db: str = "idx-quant-lab"

    # --- telegram ---
    telegram_bot_token: str = ""
    telegram_channel_id: str = ""

    # --- server ---
    app_host: str = "127.0.0.1"
    app_port: int = 8765
    app_env: str = "dev"

    # --- feature switches ---
    # Backtest is compute-heavy and runs on the local machine; turn it off in prod
    # so the deployment only serves live + everything else.
    backtest_enabled: bool = True
    # Display the Backtest tab/results without allowing recomputation here.
    # Prod (VPS) sets this false: results come from the laptop-uploaded Mongo
    # snapshot; only the laptop actually runs backtests.
    backtest_run_enabled: bool = True

    # --- live engine defaults ---
    live_mode: str = "idx"
    # "liquid_auto" (auto top-N by turnover, monthly) | "liquid" (static list) | "all"
    universe_source: str = "liquid_auto"
    universe_liquid_top: int = 100
    universe_liquid_window: int = 252
    live_capital: float = 100_000_000
    live_top_n: int = 3
    live_lookback: int = 126
    live_trend_filter: int = 0
    live_min_turnover_bn: float = 20

    # --- automation ---
    auto_scan_enabled: bool = False
    auto_scan_hour: int = 16
    auto_scan_minute: int = 30

    @property
    def telegram_enabled(self) -> bool:
        return bool(self.telegram_bot_token and self.telegram_channel_id)

    @property
    def mongo_enabled(self) -> bool:
        return bool(self.mongodb_uri)

    @property
    def is_dev(self) -> bool:
        return self.app_env.lower() in ("dev", "development", "local")


@lru_cache
def get_settings() -> Settings:
    """Cached singleton so .env is parsed once per process."""
    return Settings(_env_file=str(paths.ROOT / ".env"))
