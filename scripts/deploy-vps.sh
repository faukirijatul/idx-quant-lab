#!/bin/sh
# Bootstrap this app on a fresh VPS (Ubuntu/Debian recommended). Idempotent:
# safe to re-run for updates (git pull + rebuild).
#
#   sudo sh deploy-vps.sh [REPO_URL] [APP_DIR]
#
# Defaults: repo git@github.com:faukirijatul/idx-quant-lab.git, dir /opt/idx-quant-lab.
# First run stops after creating .env.production so secrets can be filled in;
# run the script again afterwards to actually start the app.
set -eu

REPO_URL="${1:-${REPO_URL:-git@github.com:faukirijatul/idx-quant-lab.git}}"
APP_DIR="${2:-${APP_DIR:-/opt/idx-quant-lab}}"

SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"

echo "==> IDX Quant Lab deploy to $APP_DIR"

# --- docker ---------------------------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  echo "==> Docker belum ada, memasang..."
  if command -v apt-get >/dev/null 2>&1; then
    $SUDO apt-get update -y
    $SUDO apt-get install -y curl git ca-certificates
    curl -fsSL https://get.docker.com | $SUDO sh
  elif command -v dnf >/dev/null 2>&1; then
    $SUDO dnf install -y git docker || $SUDO dnf install -y git docker --allowerasing
    $SUDO systemctl enable --now docker
  else
    echo "ERROR: tidak menemukan apt-get/dnf. Pasang Docker manual dulu: https://docs.docker.com/engine/install/" >&2
    exit 1
  fi
fi
$SUDO systemctl enable --now docker 2>/dev/null || true

# --- docker compose -------------------------------------------------------
if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  echo "==> docker compose belum ada, mengunduh standalone..."
  case "$(uname -m)" in
    x86_64) ARCH=x86_64 ;;
    aarch64|arm64) ARCH=aarch64 ;;
    *) echo "ERROR: arsitektur $(uname -m) tidak didukung script ini" >&2; exit 1 ;;
  esac
  $SUDO curl -fsSL "https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-$ARCH" -o /usr/local/bin/docker-compose
  $SUDO chmod +x /usr/local/bin/docker-compose
  COMPOSE="docker-compose"
fi
echo "    compose: $COMPOSE"

# --- git + SSH deploy key ---------------------------------------------------
command -v git >/dev/null 2>&1 || { echo "==> Memasang git..."; $SUDO apt-get install -y git || $SUDO dnf install -y git; }
SSH_KEY="$HOME/.ssh/id_ed25519"
if [ ! -f "$SSH_KEY" ]; then
  mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
  ssh-keygen -t ed25519 -N '' -f "$SSH_KEY" -C "idx-quant-lab-vps"
  echo "==> Deploy key dibuat. Tambahkan public key ini ke GitHub (repo Settings -> Deploy keys -> Add deploy key, read-only):"
  cat "$SSH_KEY.pub"
fi

# --- clone / pull -----------------------------------------------------------
if [ -d "$APP_DIR/.git" ]; then
  echo "==> Memperbarui $APP_DIR"
  git -C "$APP_DIR" fetch origin main && git -C "$APP_DIR" reset --hard origin/main
else
  echo "==> Clone $REPO_URL"
  if ! git clone "$REPO_URL" "$APP_DIR" 2>/dev/null; then
    echo "ERROR: clone gagal (kemungkinan deploy key belum ditambahkan ke GitHub)." >&2
    echo "Public key: $SSH_KEY.pub" >&2
    cat "$SSH_KEY.pub" >&2
    echo "Tambahkan ke repo Settings -> Deploy keys, lalu jalankan script ini lagi." >&2
    exit 1
  fi
fi
cd "$APP_DIR"

# --- production env ---------------------------------------------------------
if [ ! -f .env.production ]; then
  cp .env.production.example .env.production
  echo ""
  echo "==> .env.production dibuat dari template. Isi dulu:"
  echo "    TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, LIVE_CAPITAL (samakan dashboard)"
  echo "    nano $APP_DIR/.env.production"
  echo "Lalu jalankan script ini sekali lagi untuk memulai aplikasi."
  exit 0
fi

# --- firewall (best effort) ---------------------------------------------------
if command -v ufw >/dev/null 2>&1; then
  $SUDO ufw allow 8765/tcp >/dev/null 2>&1 || true
fi

# --- build + start ------------------------------------------------------------
# Container runs as uid 10001 (see Dockerfile); the bind-mounted state/data dirs
# must be writable by that uid or the app cannot persist config/signals.
mkdir -p state/store state/logs data
$SUDO chown -R 10001:10001 state data || true

echo "==> Build & start (docker compose)"
$SUDO $COMPOSE up -d --build
$SUDO $COMPOSE ps

echo "==> Menunggu health check..."
i=0
while [ $i -lt 15 ]; do
  if curl -fs http://127.0.0.1:8765/api/health >/dev/null 2>&1; then
    IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
    echo ""
    echo "SELESAI. Dashboard: http://${IP:-<IP-VPS>}:8765"
    echo "Scan otomatis: Senin-Jumat 16:10 WIB (APScheduler di dalam container)."
    echo "Update nanti: jalankan script ini lagi, atau: git pull && $COMPOSE up -d --build"
    echo "Log: $SUDO $COMPOSE logs -f app"
    exit 0
  fi
  i=$((i + 1)); sleep 2
done

echo "ERROR: aplikasi tidak merespons di port 8765. Cek log:" >&2
echo "  $SUDO $COMPOSE logs --tail=100 app" >&2
exit 1
