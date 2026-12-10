#!/bin/sh
# Headless live scan for cron/launchd: run once, persist the signal, notify Telegram.
# Usage: scripts/scan_job.sh [--offline] [--no-notify]
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p state/logs
LOG="state/logs/scan-$(date +%Y%m%d).log"
{
  echo "===== $(date '+%Y-%m-%d %H:%M:%S%z') scan start ====="
  "$ROOT/.venv/bin/python" scripts/scan.py "$@"
  echo "===== $(date '+%Y-%m-%d %H:%M:%S%z') scan done ====="
} >> "$LOG" 2>&1
