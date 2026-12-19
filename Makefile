PY := .venv/bin/python
UVICORN := .venv/bin/uvicorn
PORT ?= 8765

.PHONY: help venv data backtest serve web dev clean

help:
	@echo "make venv          - create .venv and install dependencies"
	@echo "make data          - download prices + dividends (needs network)"
	@echo "make backtest      - run the sharia backtest -> data/results-syariah.json"
	@echo "make serve         - run the FastAPI dashboard at http://localhost:$(PORT)"
	@echo "make web           - install npm deps and build Vite React app"
	@echo "make dev           - run Vite dev server on :5173 (proxy /api to :8765)"
	@echo "make scan          - live scan + Telegram notify (online)"
	@echo "make scan-offline  - live scan using cached data"
	@echo "make scheduler     - install macOS auto-scan (weekdays 16:10, launchd)"
	@echo "make scheduler-off - remove the auto-scan scheduler"
	@echo "make scan-now      - run one headless scan now (same job as the scheduler)"

venv:
	python3 -m venv --system-site-packages .venv
	.venv/bin/pip install -U pip
	.venv/bin/pip install -r requirements.txt

web:
	cd web && npm ci && npm run build

data:
	$(PY) scripts/fetch_data.py
	$(PY) scripts/fetch_dividends.py

backtest:
	$(PY) scripts/run_backtest.py

serve:
	$(UVICORN) app.main:app --host 127.0.0.1 --port $(PORT) --reload

dev:
	cd web && npm run dev

scan:
	$(PY) scripts/scan.py

scan-offline:
	$(PY) scripts/scan.py --offline

scheduler:
	sh scripts/install_scheduler.sh

scheduler-off:
	sh scripts/install_scheduler.sh --uninstall

scan-now:
	sh scripts/scan_job.sh

clean:
	rm -rf state/store .venv
	find . -name __pycache__ -type d -prune -exec rm -rf {} +
	rm -rf web/dist