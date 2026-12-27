# IDX Quant Lab - Momentum Rotasi IDX

Backtest **dan** dashboard live (semi-manual) untuk strategi **Momentum Rotasi** pada
**seluruh saham Bursa Efek Indonesia (IDX/BEI)**, dibungkus sebagai aplikasi **FastAPI**
dengan persistensi **MongoDB** (atau file store lokal) dan notifikasi sinyal ke **Telegram**.

Setiap bulan pilih **3 saham likuid IDX** dengan momentum 6 bulan terbaik yang masih dekat
puncak harganya (≥85% dari puncak 252 hari), **tanpa filter IHSG** (selalu di pasar), dan
jual saham yang turun **12% dari puncaknya sejak dibeli** (trailing stop). Backtest 2015–2026,
biaya IDX (beli 0,15% · jual 0,25%), harga basis total return (dividen diinvestasikan kembali).

## Aturan strategi & hasil backtest

| Aturan | Nilai |
| --- | --- |
| Seleksi (bulanan) | top 3 momentum 126 hari, **dilewati 5 hari terakhir**, hanya saham ≥ **85% dari puncak 252 hari**, turnover > Rp 20 M/hari |
| Filter pasar | **tidak ada** - selalu di pasar (tidak pernah pindah ke kas karena IHSG) |
| Trailing stop (**harian**) | jual saham yang tutup 12% di bawah puncak sejak entry; slot jadi kas sampai rebalance berikutnya |
| Eksekusi | keputusan pada close hari *t*, transaksi pada close *t+1* (lag 1 hari) |

Hasil (universe `liquid_auto`, 2016–2026, lag 1 hari, sudah termasuk biaya):
CAGR **58,96%** · Max DD **−44,02%** · Sharpe **1,62**.

Universe `liquid_auto` dipilih dari likuiditas **hari ini**, sehingga ada bias hindsight.
Uji dengan universe point-in-time (semua saham IDX yang likuid pada tanggal itu) -
baris `momentum_pit` di hasil backtest - memberi 58,90% CAGR / −44,39% Max DD / Sharpe 1,60.
Parameter dipilih di area datar grid: di universe point-in-time tetangganya juga >50%
(lookback 84–160 hari: 51–68%; stop 10–15%: 52–59%; near-high 75–85%: 57–59%; top 4: 50,75%),
bukan titik terbaik tunggal. Split-sample PIT seimbang: 2016–2020 = 63,2%/tahun,
2021–2026 = 55,3%/tahun; biaya 2× lipat masih 53,9%.

Caveat jujur: tahun 2025 menyumbang sangat besar (+362% PIT) dan 2026 berjalan −29% PIT;
sensitif pada ambang turnover (Rp 5 M/hari → 33,5%); bias survivorship saham delisted belum
tertangani. Drawdown −44% berarti nilai bisa separuh hilang dari puncak. Strategi tetap
terkonsentrasi (3 saham); hasil ini bukan jaminan ke depan.

> ⚠️ Alat edukasi, **bukan** rekomendasi investasi. Sistem live **tidak mengirim order** -
> semua eksekusi manual di broker.

## Universe

Tiga pilihan, diatur lewat env `UNIVERSE_SOURCE` (default `liquid_auto`):

* **`liquid_auto`** - **top-N saham paling likuid** IDX (berdasarkan rata-rata nilai transaksi
  126 hari bursa terakhir), **dihitung ulang otomatis tiap bulan** dan disimpan di
  `data/universe-liquid.json`. Atur jumlahnya via `UNIVERSE_LIQUID_TOP` (default 100).
* **`liquid`** - daftar **statis terkurasi** `config/universe.idx.txt`.
* **`all`** - **seluruh saham tercatat IDX** (~840), auto-refresh bulanan dari TradingView.

Tiap bulan strategi hanya memilih saham likuid (turnover > Rp 20 M/hari). Saat `make data`,
pool penuh IDX diunduh agar likuiditas bisa diperingkat; daftar likuid di-refresh otomatis.

## Arsitektur

```
idx-stocks/
├── app/                          # paket aplikasi FastAPI
│   ├── main.py                   # app factory + lifespan (store, repo, notifier) + SPA routing
│   ├── core/                     # config (.env), paths, logging
│   ├── api/                      # deps + routes (health, backtest, live, telegram)
│   ├── services/                 # market · metrics · strategy · backtest · live
│   │                             # universe (auto-update) · notifier · scheduler
│   ├── db/                       # client (Mongo + fallback file) · repositories
│   └── models/schemas.py
├── web/                          # frontend React + Vite + TypeScript (di-build ke web/dist)
│   ├── src/pages/                # BacktestPage, LivePage
│   ├── src/components/           # Navbar, Rules, Tabs, charts, tables, ui
│   ├── src/hooks/                # useBacktest, useLive
│   ├── src/lib/                  # api client, query client, toast
│   └── dist/                     # build output yang disajikan oleh FastAPI
├── scripts/                      # fetch_data · fetch_dividends · run_backtest · scan ·
│                                # scan_job · upload_backtest · deploy-vps · install_scheduler
├── .github/workflows/            # deploy (CD ke VPS) · daily-scan (manual)
├── Dockerfile · docker-compose.yml
├── config/ data/ state/
├── requirements.txt
└── Makefile
```

**Alur:** `scripts/` → `services/` → `db/` → `api/routes` → `web/src` (SPA).
Lapisan `services` tidak tahu HTTP; `routes` tidak berisi logika bisnis.
Frontend berjalan sebagai SPA di `/` (`/backtest`, `/live`) dan FastAPI menyajikan
`web/dist/index.html` dengan SPA fallback untuk deep link.

## Tech stack

| Lapisan | Teknologi |
| --- | --- |
| Backend | Python 3.11, FastAPI + Uvicorn (1 worker), Pydantic Settings, APScheduler (cron Sen–Jum 16:10 WIB) |
| Frontend | React 19 + TypeScript, Vite 8, Tailwind CSS v4, Chart.js, TanStack Query, React Router, Radix UI |
| Penyimpanan | MongoDB Atlas (utama, via PyMongo) dengan fallback file-store lokal di `state/store/` |
| Data pasar | yfinance (harga & volume online), TradingView (refresh universe & nama emiten), cache CSV lokal untuk backtest |
| Notifikasi | Telegram Bot API (notifikasi mulai scan + hasil sinyal, via httpx) |
| Deployment | Docker + Docker Compose di **AWS EC2** (Amazon Linux 2023); CD via GitHub Actions (push `main` → SSH deploy + health check) |
| Domain & akses | DNS di Cloudflare, **Cloudflare Tunnel** (`cloudflared`) untuk `idx.fauki.com`, login Cloudflare Zero Trust Access |

**Alur data:** `scripts/` → `services/` → `db/` → `api/routes` → SPA (`web/src`).
FastAPI juga menyajikan aset statis dari `web/dist` (mounted `/assets` + SPA fallback `/`).

## Setup

```bash
make venv                # buat .venv + install dependencies
cp .env.example .env     # isi MONGODB_URI, TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID
make web                 # install npm deps + build frontend (web/dist)
```

```ini
MONGODB_URI=mongodb+srv://...
MONGODB_DB=idx-quant-lab
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHANNEL_ID=-100...
BACKTEST_ENABLED=true         # false => tab Backtest disembunyikan & /api/backtest/run 403
AUTO_SCAN_ENABLED=false       # true => scan otomatis Sen–Jum 16:10 WIB
```

* **MongoDB kosong (MONGODB_URI tidak diisi)** → aplikasi memakai *file store* di `state/store/` (tetap jalan offline).
* **MONGODB_URI diisi tapi MongoDB tidak terjangkau** → aplikasi **berhenti dengan error jelas** (tidak lagi diam-diam fall back ke file store; ini karena fitur login/register bergantung pada store yang valid). Perbaiki MongoDB dulu, atau kosongkan MONGODB_URI untuk pakai file store.
* **Telegram kosong** → notifikasi dinonaktifkan dengan rapi.
* Frontend harus sudah di-build (`make web` / `npm run build`); tanpa `web/dist` SPA tidak tersedia.

## Penggunaan

```bash
make data          # 1. unduh universe + harga + dividen (butuh internet)
make backtest      # 2. backtest -> data/results.json
make serve         # 3. dashboard FastAPI + SPA di http://localhost:8765
make scan          # 4. scan live + kirim sinyal ke Telegram
make scan-offline  #    scan memakai data cache (tanpa internet)

make web           # build frontend ke web/dist (setelah mengubah kode React)
make dev           # Vite dev server :5173, proxy /api -> :8765
```

Refresh paksa universe: `python scripts/fetch_data.py --refresh`.
Backtest hasil lokalis dapat diunggah ke store (untuk tampil di server) dengan
`python scripts/upload_backtest.py`.
Dokumentasi API: <http://localhost:8765/api/docs>

### Endpoint utama

| Method | Path | Fungsi |
| --- | --- | --- |
| GET | `/api/health` | status app, storage, telegram, `backtest_enabled` |
| GET | `/api/backtest` | hasil backtest (tab Backtest) |
| POST | `/api/backtest/run` | hitung ulang backtest (hanya di laptop; di server terkunci → 403) |
| GET | `/api/live/state` | sinyal terbaru (mem-scan bila belum ada) |
| POST | `/api/live/scan` | scan ulang (`{offline, notify}`) |
| GET/POST | `/api/live/config` | baca/ubah modal & parameter |
| POST | `/api/live/holdings` | simpan posisi saat ini |
| GET | `/api/live/history` | log audit tiap scan |
| GET/POST | `/api/telegram/status` · `/api/telegram/test` · `/api/telegram/notify` | koneksi, kirim pesan uji (connection/start/result), kirim sinyal/manual |

SPA route (di-handle oleh FastAPI fallback): `/backtest`, `/live`.

### Endpoint otentikasi

| Method | Path | Fungsi |
| --- | --- | --- |
| POST | `/api/auth/login` | Login menggunakan email & password; mengembalikan token dan data user |
| POST | `/api/auth/register` | Daftarkan user baru — **khusus admin**, memerlukan token bearer admin |
| GET | `/api/auth/me` | Tampilkan info user terkait token |

Sistem menggunakan **opaque token** (acak string) disimpan di *store* (`users`/`tokens`). Tiap login membuat token baru. Password tidak disimpan plain-text: disimpan sebagai PBKDF2-HMAC-SHA256 (100k iterasi) + salt per akun. Semua request API dari frontend otomatis menambahkan header `Authorization: Bearer <token>` melalui `web/src/lib/api.ts`.

* **Pertama kali (admin):** admin pertama dibuat *secara manual di database* (mis. via MongoDB shell / file store JSON), karena `register` butuh token admin. Bila menggunakan file store, isi `state/store/users.json` dengan dokumen admin:

```json
{
  "_id": "admin@kamu.com",
  "email": "admin@kamu.com",
  "name": "Admin",
  "role": "admin",
  "salt": "<salt acak 16 hex>",
  "password_hash": "<PBKDF2-HMAC-SHA256 100k iterasi>",
  "created_at": "2026-12-27T..."
}
```
* Setelah admin ada, pakai `/api/auth/login` → token bearer, lalu `/api/auth/register` untuk daftar user lain.

## Scan otomatis harian (deploy)

Server produksi (AWS EC2 + Docker) melayani **Live + scheduler scan Sen–Jum 16:10 WIB**; tab Backtest tampil read-only dari snapshot MongoDB, hitung ulang tetap hanya di laptop. Scan hanya berjalan dari server agar notifikasi Telegram tidak dobel:

| Komponen | Cara | Catatan |
| --- | --- | --- |
| **Server AWS EC2 + Docker** | `scripts/deploy-vps.sh` di VPS | APScheduler in-process Sen–Jum 16:10 WIB mengirim notifikasi mulai + hasil ke Telegram; state persisten di volume `./state` (dan MongoDB Atlas bila terkonfigurasi) |
| **CD GitHub Actions** | push ke `main` → workflow `deploy.yml` | SSH ke VPS (`/opt/idx-quant-lab`), `git pull` + rebuild + health check otomatis |

**CD otomatis:** workflow `.github/workflows/deploy.yml` menjalankan `git pull` + rebuild di VPS pada setiap push ke `main`, setelah secrets `VPS_HOST`, `VPS_SSH_KEY` (dan opsional `VPS_USER`) diisi (kunci SSH khusus CI yang public key-nya ditambahkan ke `~/.ssh/authorized_keys` di server). Tanpa secret, workflow hanya mencatat peringatan dan melewati deploy. Catatan: di server tab Backtest **tampil read-only** dari snapshot MongoDB (`full_latest`) yang diunggah dari laptop dengan `python scripts/upload_backtest.py` (atau dijalankan di dalam container VPS setelah file disalin ke folder `state/`); menjalankan ulang backtest tetap hanya di laptop (`BACKTEST_RUN_ENABLED=false` dikunci di compose). Karena image Docker tidak memasukkan `data/`/.dockerignore, server memakai universe statis `liquid` dan harga diambil online via yfinance saat scan.

### Deploy ke VPS

```bash
# dari laptop (di folder repo):
scp scripts/deploy-vps.sh <user>@<IP_VPS>:/tmp/
ssh <user>@<IP_VPS>
sudo sh /tmp/deploy-vps.sh        # pasang Docker, buat deploy key, clone repo
```

1. Script mencetak **SSH public key** - tambahkan ke GitHub repo **Settings → Deploy keys** (read-only), lalu jalankan script lagi.
2. Lengkapi `/opt/idx-quant-lab/.env.production` (token Telegram, `LIVE_CAPITAL` samakan dengan dashboard), jalankan script sekali lagi.
3. Dashboard online di `https://idx.fauki.com` (setelah tunnel pada langkah berikutnya terpasang); scan otomatis Senin–Jumat 16:10 WIB.

#### Akses domain via Cloudflare Tunnel (`idx.fauki.com`)

1. Tambahkan domain ke Cloudflare, pastikan record DNS lama - terutama MX/TXT untuk email - ikut terbawa, lalu ganti nameserver di registrar ke Cloudflare dan tunggu status *Active*.
2. Di Zero Trust → Networks → Tunnels, buat tunnel **Cloudflared** (nama mis. `idx-vps`) dan tambahkan *Public hostname*: subdomain `idx` pada domain kamu → service **HTTP** ke `app.internal:8765`.
3. Salin token tunnel ke `.env.production` server sebagai `TUNNEL_TOKEN=...`, lalu jalankan (sekali saja):
   `docker-compose --env-file .env.production --profile tunnel up -d cloudflared`
4. Di Zero Trust → Access → Applications, buat aplikasi self-hosted untuk `idx.fauki.com` dengan policy *Allow* berisi email kamu saja (login OTP/Google di depan dashboard).
5. Setelah tunnel terbukti jalan dari jaringan luar, rule port 8765 di security group boleh dihapus; port compose juga bisa dibatasi ke `127.0.0.1` bila mau.

Update versi baru: jalankan script yang sama lagi (git pull + rebuild otomatis).

Di server, `UNIVERSE_SOURCE=liquid` dipakai karena folder `data/` (cache dan CSV ratusan MB) tidak ikut image; daftar statis `config/universe.idx.txt` menjadi gantinya dan harga diambil online via yfinance saat scan.

## Alur strategi

| Kapan | Aksi |
| --- | --- |
| Hari bursa terakhir bulan, ~16:00 WIB | Harga penutupan terbentuk |
| ~16:00–16:15 WIB | **Scan + keputusan** (momentum, near-high, trailing stop) |
| Hari bursa berikutnya | **Eksekusi** beli/jual (limit order) |
| Hari bursa lain | Scan harian: hanya aksi proteksi (trailing stop); `AUTO_SCAN_ENABLED=true` |

Order **limit** (standar IDX). Sistem hanya menghasilkan *order ticket*; eksekusi manual.

### Panduan eksekusi manual (sama dengan pesan Telegram)

Aturan, instruksi, dan pesan Telegram dibuat dari satu sumber: [`app/services/rules.py`](app/services/rules.py).
Halaman Backtest, tab Live, dan Telegram selalu menampilkan teks yang sama dengan parameter
yang dijalankan engine.

1. Scan jalan tiap hari bursa ±16:10 WIB (`AUTO_SCAN_ENABLED=true`) atau tombol **Scan sekarang**.
2. Buka pesan Telegram → baca **LANGKAH EKSEKUSI**. Bila "TIDAK ADA ORDER", selesai.
3. Hari bursa berikutnya, sesi 1 (09:00 WIB): pasang **limit order** - JUAL dulu, baru BELI.
   Limit BELI = maksimal, limit JUAL = minimal (±2 tick dari close terakhir).
4. Setelah terisi, isi **Posisi Saat Ini** di dashboard (lot & harga rata-rata sebenarnya) → Simpan.
   Tanpa ini, sinyal stop berikutnya tidak bisa dihitung untuk posisi Anda.
5. Stop memakai harga **close**: bila close hari ini ≤ level stop, jual besok. Tidak perlu memantau intraday.