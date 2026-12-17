"""FastAPI application factory and lifespan wiring."""
from __future__ import annotations

from contextlib import asynccontextmanager

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from app import __version__
from app.api.routes import backtest, health, live, telegram
from app.core import paths
from app.core.config import get_settings
from app.core.logging import get_logger, setup_logging
from app.db import BacktestRepository, ConfigRepository, SignalRepository, build_store
from app.services.notifier import TelegramNotifier
from app.services.scheduler import build_scheduler

log = get_logger("app")

STATIC_DIR = paths.STATIC

def cache_bust(filename: str) -> str:
    """Return file mtime as cache-bust token, or '0' if missing."""
    path = STATIC_DIR / filename
    try:
        return str(int(path.stat().st_mtime))
    except Exception:
        return "0"


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    settings = get_settings()
    paths.ensure_dirs()

    store = build_store(settings)
    app.state.settings = settings
    app.state.store = store
    app.state.config_repo = ConfigRepository(store)
    app.state.signal_repo = SignalRepository(store)
    app.state.backtest_repo = BacktestRepository(store)
    app.state.notifier = TelegramNotifier.from_settings(settings)

    scheduler = None
    if settings.auto_scan_enabled:
        scheduler = build_scheduler(settings, app.state.config_repo,
                                    app.state.signal_repo, app.state.notifier)

    log.info("IDX Quant Lab %s ready · storage=%s · telegram=%s",
             __version__, store.backend, settings.telegram_enabled)
    try:
        yield
    finally:
        if scheduler:
            scheduler.shutdown(wait=False)
        store.close()


def create_app() -> FastAPI:
    app = FastAPI(
        title="IDX Quant Lab",
        description="Momentum Rotasi IDX - backtest & live signal service.",
        version=__version__,
        lifespan=lifespan,
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )

    app.mount("/static", StaticFiles(directory=str(paths.STATIC)), name="static")
    templates = Jinja2Templates(directory=str(paths.TEMPLATES))
    templates.env.globals["cache_bust"] = cache_bust
    app.state.templates = templates

    app.include_router(health.router)
    app.include_router(backtest.router)
    app.include_router(live.router)
    app.include_router(telegram.router)

    @app.get("/", response_class=HTMLResponse, include_in_schema=False)
    def index(request: Request):
        return templates.TemplateResponse(
            request,
            "index.html",
            {"version": __version__,
             "backtest_enabled": get_settings().backtest_enabled},
        )

    return app


app = create_app()
