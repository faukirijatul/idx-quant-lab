"""Human-readable strategy rules and execution instructions.

Single source of truth for the wording shown on the Backtest page, the Live page and
the Telegram message, so the three can never drift apart. Everything is derived from
the same parameter dict the engine runs with.
"""
from __future__ import annotations

import datetime as dt

BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni",
         "Juli", "Agustus", "September", "Oktober", "November", "Desember"]

HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


def _n(x) -> str:
    """12.0 -> '12', 12.5 -> '12,5' (Indonesian decimal comma)."""
    x = float(x)
    return str(int(x)) if x == int(x) else ("%g" % x).replace(".", ",")


def rp(n) -> str:
    return "Rp " + f"{round(n):,}".replace(",", ".")


def num(n) -> str:
    return f"{round(n):,}".replace(",", ".")


def fmt_date(d: dt.date | str) -> str:
    """Format a date as '10 Januari 2025' (indonesian style)."""
    if isinstance(d, str):
        d = dt.date.fromisoformat(d)
    return "%d %s %d" % (d.day, BULAN[d.month - 1], d.year)


def fmt_datetime(dt_: dt.datetime | str) -> str:
    """Format a datetime as '10 Januari 2025 16:30'."""
    if isinstance(dt_, str):
        dt_ = dt.datetime.fromisoformat(dt_)
    return "%d %s %s" % (dt_.day, BULAN[dt_.month - 1], dt_.strftime("%H:%M"))


def next_weekday(as_of: dt.date) -> dt.date:
    d = as_of + dt.timedelta(days=1)
    while d.weekday() >= 5:
        d += dt.timedelta(days=1)
    return d


def label_date(d: dt.date) -> str:
    """Return 'Senin, 10 Januari 2025'."""
    return "%s, %s" % (HARI[d.weekday()], fmt_date(d))


def build_rules(p: dict) -> dict:
    """Rules document from params: top_n, lookback, skip_days, near_high_pct,
    stop_loss_pct, trend_filter, min_turnover_bn, fee_buy_pct, fee_sell_pct."""
    n, lb, skip = int(p["top_n"]), int(p["lookback"]), int(p["skip_days"])
    nh, stop = p["near_high_pct"], p["stop_loss_pct"]
    ma = int(p["trend_filter"]) if p.get("trend_filter") else 0  # 0/None = no trend filter
    mt, fb, fs = p["min_turnover_bn"], p["fee_buy_pct"], p["fee_sell_pct"]
    w = 100 / n
    keep = 100 - stop
    months = round(lb / 21)

    steps = [
        {"title": "Ukur momentum tiap saham",
         "text": "Momentum = harga close %d hari bursa lalu ÷ harga close %d hari bursa lalu − 1 "
                 "(≈ %d bulan; %d hari terakhir sengaja dilewati agar tidak terkecoh pantulan "
                 "jangka pendek). Contoh: Rp 1.000 → Rp 1.500 = +50%%." % (skip, lb, months, skip)},
        {"title": "Saring: likuid & masih dekat puncak",
         "text": "Hanya saham dengan nilai transaksi rata-rata 60 hari > Rp %s miliar/hari, riwayat "
                 "harga ≥ 252 hari, dan harga close terakhir ≥ %s%% dari harga tertinggi 252 hari. "
                 "Urutkan dari momentum terbesar." % (_n(mt), _n(nh))},
        {"title": "Cek arah pasar (filter IHSG) — setiap hari",
         "text": ("IHSG close di atas rata-rata %d hari (SMA%d) → boleh punya posisi. Di bawah → "
                  "100%% kas. Masuk lagi saat IHSG kembali close di atas SMA%d." % (ma, ma, ma))
         if ma else
         "Tanpa filter tren: strategi selalu di pasar. Tidak ada aturan pindah ke kas karena IHSG — "
         "posisi hanya keluar karena trailing stop atau rebalance bulanan."},
        {"title": "Ambil %d teratas, bobot sama" % n,
         "text": "Beli peringkat 1–%d, masing-masing %s%% dari modal, dibulatkan ke lot (1 lot = 100 "
                 "lembar). Sisa pembulatan jadi kas." % (n, _n(w))},
        {"title": "Jaga tiap hari, pilih ulang tiap bulan",
         "text": ("Tiap hari: jual saham yang kena trailing stop %s%% dan pindah ke kas bila IHSG di "
                  "bawah SMA%d. Tiap hari bursa terakhir bulan: ulangi langkah 1–4 (yang keluar "
                  "Top %d dijual, yang baru dibeli)." % (_n(stop), ma, n))
         if ma else
         ("Tiap hari: jual saham yang kena trailing stop %s%% (slot jadi kas sampai rebalance). "
          "Tidak ada filter IHSG harian. Tiap hari bursa terakhir bulan: ulangi langkah 1–4 "
          "(yang keluar Top %d dijual, yang baru dibeli)." % (_n(stop), n))},
    ]

    rules = [
        {"icon": "🧭", "title": "Universe & likuiditas",
         "text": "Saham IDX paling likuid (daftar diperbarui otomatis tiap bulan). Syarat tiap "
                 "rebalance: nilai transaksi rata-rata 60 hari > Rp %s miliar/hari dan riwayat harga "
                 "≥ 252 hari." % _n(mt)},
        {"icon": "📈", "title": "Momentum",
         "text": "Return dari %d sampai %d hari bursa ke belakang (≈ %d bulan, melewati %d hari "
                 "terakhir). Saham dengan momentum terbesar diprioritaskan." % (skip, lb, months, skip)},
        {"icon": "🎯", "title": "Filter dekat puncak",
         "text": "Saham hanya layak jika harga close ≥ %s%% dari harga tertinggi 252 hari. Ini "
                 "menyingkirkan saham yang tren naiknya sudah rusak." % _n(nh)},
        {"icon": "⚖️", "title": "Isi portofolio",
         "text": "Maksimal %d saham, masing-masing %s%% dari modal (bobot sama), lot 100 lembar. Jika "
                 "kurang dari %d saham yang layak, sisanya tetap kas. Saham yang tetap ditahan "
                 "hanya disesuaikan bobotnya bila selisihnya > 20%% dari ukuran target (hemat "
                 "biaya)." % (n, _n(w), n)},
        {"icon": "🛡️", "title": "Filter pasar (harian)",
         "text": ("IHSG close < SMA%d → jual semua, 100%% kas. IHSG kembali close > SMA%d → beli lagi "
                  "target bulan itu (yang belum kena stop)." % (ma, ma))
         if ma else
         "Tanpa filter pasar: portofolio selalu terinvestasi pada target bulan itu (yang belum kena "
         "stop), naik maupun turun mengikuti pasar. Satu-satunya perlindungan harian adalah trailing "
         "stop — sadar Max Drawdown bisa ≈ −44%."},
        {"icon": "🛑", "title": "Trailing stop %s%% (harian)" % _n(stop),
         "text": "Titik acuan = harga close tertinggi sejak hari rebalance terakhir (di-reset tiap "
                 "rebalance). Bila close ≤ %s%% dari titik itu (turun ≥ %s%%) → jual seluruh lot "
                 "saham itu. Slotnya tetap kas sampai rebalance berikutnya; jangan beli "
                 "pengganti. Keputusan memakai harga close, bukan harga intraday." % (_n(keep), _n(stop))},
        {"icon": "⏱️", "title": "Jadwal & eksekusi",
         "text": "Scan setelah bursa tutup (±16:10 WIB) memakai harga close hari itu. Order dipasang "
                 "di hari bursa berikutnya sebagai limit order (sinyal pada close t, transaksi pada "
                 "close t+1 — persis seperti di backtest)."},
        {"icon": "💸", "title": "Biaya",
         "text": "Beli %s%% · jual %s%% (sudah dihitung di backtest). Pajak, slippage, dan antrean "
                 "ARA/ARB tidak dimodelkan." % (_n(fb), _n(fs))},
        {"icon": "🚫", "title": "Yang TIDAK dilakukan",
         "text": "Tidak menambah posisi yang turun (no averaging down), tidak membeli pengganti saham "
                 "yang kena stop sebelum rebalance, tidak mengganti target di tengah bulan hanya "
                 "karena peringkat berubah, tidak memakai leverage."},
    ]

    situations = [
        {"tone": "buy", "when": "Hari bursa terakhir bulan (rebalance)" + (" & IHSG di atas SMA%d" % ma if ma else ""),
         "action": "Besok: JUAL saham yang tidak masuk Top %d baru, BELI saham Top %d yang belum "
                   "dimiliki, sesuaikan yang ditahan ke %s%% modal." % (n, n, _n(w))},
        {"tone": "sell", "when": "Kapan saja: close saham yang Anda pegang ≤ %s%% dari titik tertinggi "
                                 "(trailing stop)" % _n(keep),
         "action": "Besok: JUAL seluruh lot saham itu. Jangan beli pengganti — slot jadi kas sampai "
                   "rebalance berikutnya."},
        {"tone": "hold", "when": "Hari lain (tidak ada kondisi di atas)",
         "action": "TIDAK ADA AKSI. Tahan posisi. Abaikan perubahan peringkat di antara rebalance."},
    ]
    if ma:
        situations = [
            {"tone": "buy", "when": "Hari bursa terakhir bulan (rebalance) & IHSG di atas SMA%d" % ma,
             "action": "Besok: JUAL saham yang tidak masuk Top %d baru, BELI saham Top %d yang belum "
                       "dimiliki, sesuaikan yang ditahan ke %s%% modal." % (n, n, _n(w))},
            {"tone": "sell", "when": "Hari rebalance & IHSG di bawah SMA%d" % ma,
             "action": "Besok: JUAL semua posisi, tetap 100%% kas. Target bulan itu tetap dicatat untuk "
                       "dipakai bila IHSG kembali di atas SMA%d." % ma},
            situations[1],
            {"tone": "sell", "when": "Kapan saja: IHSG close di bawah SMA%d" % ma,
             "action": "Besok: JUAL semua posisi (100% kas)."},
            {"tone": "buy", "when": "Di tengah bulan: ada saham target yang belum Anda miliki (mis. baru "
                                    "kembali dari kas karena IHSG naik di atas SMA%d)" % ma,
             "action": "Besok: BELI saham target bulan itu (peringkat pada rebalance terakhir) yang belum "
                       "kena stop, %s%% modal per saham." % _n(w)},
            situations[2],
        ]

    return {
        "summary": ("Top %d momentum %d hari · dekat puncak ≥ %s%% · filter IHSG SMA%d · trailing "
                    "stop %s%%" % (n, lb, _n(nh), ma, _n(stop))) if ma else
                   ("Top %d momentum %d hari · dekat puncak ≥ %s%% · tanpa filter IHSG · trailing "
                    "stop %s%%" % (n, lb, _n(nh), _n(stop))),
        "steps": steps, "rules": rules, "situations": situations,
    }


def build_instructions(s: dict) -> dict:
    """Plain-language to-do list for the next trading day from a live state document."""
    as_of = dt.date.fromisoformat(s["as_of"])
    exec_d = next_weekday(as_of)
    ticket = s.get("ticket", [])
    sells = [r for r in ticket if r["action"] == "SELL"]
    buys = [r for r in ticket if r["action"] == "BUY"]
    b = s["benchmark"]
    cfg = s["config"]
    lines = []
    if exec_d < dt.date.today():
        lines.append("⚠️ Data terakhir bertanggal %s sudah tertinggal. Jalankan scan online (tombol "
                     "'Scan sekarang' / make scan) dulu sebelum mengeksekusi apa pun." % s["as_of"])

    if not ticket:
        if s["status"] == "CASH":
            headline = "TIDAK ADA ORDER — TETAP 100% KAS"
            if cfg.get("trend_filter"):
                lines.append("IHSG %s di bawah SMA%d (%s). Tetap kas, jangan beli saham apa pun sampai ada "
                             "sinyal masuk." % (num(b["level"]), cfg["trend_filter"], num(b["sma200"])))
            else:
                lines.append("Tidak ada target yang layak dibeli saat ini. Tetap kas sampai rebalance "
                             "berikutnya.")
        elif s["target"]:
            headline = "TIDAK ADA ORDER — TAHAN SEMUA POSISI"
            lines.append("Portofolio Anda sudah sesuai target. Jangan jual/beli hanya karena peringkat "
                         "berubah.")
        else:
            headline = "TIDAK ADA ORDER — TETAP KAS"
            lines.append("Tidak ada saham yang memenuhi syarat saat ini (atau target sudah kena stop). "
                         "Tunggu rebalance berikutnya.")
    else:
        headline = "%d JUAL · %d BELI — eksekusi %s" % (len(sells), len(buys), label_date(exec_d))
        lines.append("Pasang order di hari bursa berikutnya (%s, perkiraan; hari libur bursa tidak "
                     "dihitung), mulai sesi 1 (09:00 WIB). Gunakan LIMIT order, bukan market order."
                     % label_date(exec_d))
        for r in sells:
            lines.append("JUAL %s — %d lot (%s lembar), limit minimal %s. Alasan: %s."
                         % (r["ticker"], r["lots"], f"{r['lots'] * 100:,}".replace(",", "."),
                            rp(r.get("limit_price", r["price"])), r["reason"]))
        for r in buys:
            lines.append("BELI %s — %d lot (%s lembar), limit maksimal %s (≈ %s). Alasan: %s."
                         % (r["ticker"], r["lots"], f"{r['lots'] * 100:,}".replace(",", "."),
                            rp(r.get("limit_price", r["price"])), rp(r["value"]), r["reason"]))
        if sells and buys:
            lines.append("Urutan: eksekusi semua JUAL dulu, baru BELI. Jika sekuritas Anda belum "
                         "mengizinkan dana hasil jual dipakai membeli di hari yang sama, beli "
                         "sebanyak saldo yang ada dan lengkapi sisanya di hari berikutnya.")
        lines.append("Jika limit belum terisi di akhir sesi 1, geser harganya mendekati harga pasar di "
                     "sesi 2. Order JUAL (stop / IHSG lemah) jangan ditunda; bila terkunci ARB, "
                     "antre dan ulangi esok hari.")
        lines.append("Setelah terisi: buka dashboard → tab Live → 'Posisi Saat Ini' → isi lot & harga "
                     "rata-rata sebenarnya → Simpan posisi, supaya sinyal berikutnya akurat.")

    stops = [h for h in s.get("holdings", []) if h.get("stop_price") and not h.get("stop_hit")]
    if stops:
        lines.append("Level stop yang dipantau (jual besok bila close ≤ level): %s." %
                     ", ".join("%s %s" % (h["ticker"], rp(h["stop_price"])) for h in stops))

    phase = ("Hari rebalance bulanan — portofolio dipilih ulang"
             if s.get("rebalance_day") else
             "Cek harian — hanya proteksi (trailing stop%s); portofolio tidak dipilih ulang"
             % (" & filter IHSG" if cfg.get("trend_filter") else ""))
    return {"headline": headline, "phase_text": phase, "instructions": lines,
            "exec_date": exec_d.isoformat()}
