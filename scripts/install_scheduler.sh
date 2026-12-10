#!/bin/sh
# Install (or remove) the macOS launchd agent that runs the live scan
# automatically every weekday at 16:10 (local time).
#
#   sh scripts/install_scheduler.sh              # install + load
#   sh scripts/install_scheduler.sh --uninstall  # unload + remove
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.idxquantlab.scan"
SRC="$ROOT/scripts/$LABEL.plist"
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
UID_NUM="$(id -u)"
DOMAIN="gui/$UID_NUM"

if [ "$1" = "--uninstall" ]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$DEST"
  echo "Dihapus: $DEST"
  echo "Scheduler scan dimatikan."
  exit 0
fi

if [ ! -x "$ROOT/.venv/bin/python" ]; then
  echo "ERROR: .venv tidak ditemukan. Jalankan: make venv" >&2
  exit 1
fi

chmod +x "$ROOT/scripts/scan_job.sh"
mkdir -p "$ROOT/state/logs" "$HOME/Library/LaunchAgents"
sed "s|__ROOT__|$ROOT|g" "$SRC" > "$DEST"

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$DEST"
launchctl enable "$DOMAIN/$LABEL"

echo "Terpasang: $DEST"
echo "Jadwal   : Senin–Jumat 16:10 WAKTU LOKAL laptop (pastikan jam laptop = WIB)."
echo "Log      : $ROOT/state/logs/scan-YYYYMMDD.log"
echo "Jalankan sekarang untuk uji:  make scan-now"
echo "Hapus scheduler          :  make scheduler-off"
