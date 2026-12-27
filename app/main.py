"""FastAPI application factory and lifespan wiring."""
from __future__ import annotations

from contextlib import asynccontextmanager

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.api.routes import backtest, health, live, telegram, auth
from app.core import paths
from app.core.config import get_settings
from app.core.logging import get_logger, setup_logging
from app.db import BacktestRepository, ConfigRepository, SignalRepository, UserRepository, build_store
from app.services.notifier import TelegramNotifier
from app.services.scheduler import build_scheduler

log = get_logger("app")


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
    app.state.user_repo = UserRepository(store)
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

    # Mount React build assets - resolve relative to project root so it works both
    # in local dev and in the Docker image (web/dist copied to /app/web/dist).
    dist_dir = Path("/app/web/dist")
    if not dist_dir.exists():
        dist_dir = paths.ROOT / "web" / "dist"
    assets_dir = dist_dir / "assets"

    try:
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
    except Exception:
        pass

    # Health endpoint - must include backtest_enabled for React frontend
    app.include_router(health.router)
    app.include_router(backtest.router)
    app.include_router(live.router)
    app.include_router(telegram.router)
    app.include_router(auth.router)

    @app.get("/", response_class=HTMLResponse, include_in_schema=False)
    def index():
        return FileResponse(str(dist_dir / "index.html"))

    @app.get("/favicon.svg", response_class=FileResponse, include_in_schema=False)
    def favicon():
        return FileResponse(str(dist_dir / "favicon.svg"))

    # SPA fallback: any non-API / non-asset route serves the React index.html
    # so client-side routing (/backtest, /live, deep links) works in production.
    @app.get("/{full_path:path}", response_class=HTMLResponse, include_in_schema=False)
    def spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("assets/") or full_path.startswith("docs") or full_path.startswith("openapi"):
            raise HTTPException(status_code=404)
        return FileResponse(str(dist_dir / "index.html"))

    return app


app = create_app()