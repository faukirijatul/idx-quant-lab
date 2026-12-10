"""Central filesystem paths. Every module resolves paths through here."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "config"
DATA = ROOT / "data"
STATE = ROOT / "state"
APP = ROOT / "app"
TEMPLATES = APP / "templates"
STATIC = APP / "static"
SCRIPTS = ROOT / "scripts"

IDX_UNIVERSE = CONFIG / "universe.idx.txt"
LIVE_CONFIG = CONFIG / "live_config.json"

PRICES_CSV = DATA / "prices.csv"
OHLC_CSV = DATA / "ohlc.csv"
DIVIDENDS_CSV = DATA / "dividends.csv"
UNIVERSE_JSON = DATA / "universe.json"
LIQUID_UNIVERSE_JSON = DATA / "universe-liquid.json"
NAMES_JSON = DATA / "names.json"
BACKTEST_JSON = DATA / "results.json"


def ensure_dirs() -> None:
    for d in (DATA, STATE):
        d.mkdir(parents=True, exist_ok=True)
