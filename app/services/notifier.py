"""Telegram notifier: broadcasts scan start + order ticket to a channel.

A thin, synchronous wrapper over the Bot API. Disabled cleanly when no token is
configured, so the rest of the app never has to care.

Message layout (HTML parse mode, kept short and scannable):
  start:   ⏳ SCAN DIMULAI header -> what triggered it, when
  result:  header/date -> status -> headline -> BUY/SELL ticket with reasons
           -> execution steps -> target portfolio -> footer (next rebalance,
           fees, dashboard link, disclaimer)
"""
from __future__ import annotations

import html
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx

from app.core.config import Settings
from app.core.logging import get_logger
from app.services.rules import fmt_date, label_date

log = get_logger("services.notifier")

API = "https://api.telegram.org/bot{token}/{method}"
DASHBOARD_URL = "https://idx.fauki.com"
_WIB = ZoneInfo("Asia/Jakarta")


def _rp(n) -> str:
    return "Rp " + f"{round(n):,}".replace(",", ".")


def _e(s) -> str:
    return html.escape(str(s), quote=False)


class TelegramNotifier:
    def __init__(self, token: str, chat_id: str, timeout: float = 15.0):
        self.token = token
        self.chat_id = chat_id
        self.timeout = timeout

    @classmethod
    def from_settings(cls, settings: Settings) -> "TelegramNotifier":
        return cls(settings.telegram_bot_token, settings.telegram_channel_id)

    @property
    def enabled(self) -> bool:
        return bool(self.token and self.chat_id)

    def _call(self, method: str, payload: dict) -> dict:
        if not self.enabled:
            raise RuntimeError("Telegram belum dikonfigurasi (token / channel id kosong)")
        url = API.format(token=self.token, method=method)
        resp = httpx.post(url, json=payload, timeout=self.timeout)
        data = resp.json()
        if not data.get("ok"):
            raise RuntimeError("Telegram error: %s" % data.get("description", resp.text))
        return data

    def send(self, text: str, parse_mode: str = "HTML") -> dict:
        return self._call("sendMessage", {
            "chat_id": self.chat_id, "text": text, "parse_mode": parse_mode,
            "disable_web_page_preview": True,
        })

    def send_test(self) -> dict:
        return self.send("✅ <b>IDX Quant Lab</b> terhubung ke channel ini.\n"
                         "Notifikasi mulai scan dan hasil sinyal akan muncul di sini.")

    def send_start(self, source: str = "Otomatis") -> dict:
        return self.send(format_start(source))

    def send_signal(self, state: dict) -> dict:
        last = {}
        for chunk in format_signal(state):
            last = self.send(chunk)
        return last


def _split(text: str, limit: int = 3800) -> list:
    """Split on blank lines so each Telegram message stays under the 4096 char cap."""
    parts, cur = [], ""
    for block in text.split("\n\n"):
        if cur and len(cur) + len(block) + 2 > limit:
            parts.append(cur)
            cur = block
        else:
            cur = block if not cur else cur + "\n\n" + block
    if cur:
        parts.append(cur)
    return parts


def _fmtN(x):
    """Format float with comma decimal: 0.15 -> '0,15'."""
    return str(int(x)) if x == int(x) else ("%g" % x).replace(".", ",")


def format_start(source: str = "Otomatis") -> str:
    """Short 'scan started' notification sent before the (slow) scan runs."""
    now = datetime.now(_WIB)
    return (
        "⏳ <b>SCAN DIMULAI</b>\n"
        f"<b>IDX Quant Lab</b> · {label_date(now.date())} pukul {now:%H:%M} WIB\n"
        f"Sumber: {_e(source)}\n"
        "<i>Pengambilan data penutupan bursa dan perhitungan sinyal sedang berjalan. "
        "Hasil dan order ticket menyusul di pesan berikutnya.</i>"
    )


_MODE_LABEL = {
    "idx": "IDX (semua saham)", "liquid_auto": "Likuid otomatis",
    "liquid": "Likuid statis", "all": "Semua saham",
}


def format_signal(state: dict) -> list:
    """Telegram messages (HTML) for a live signal scan - clean, scannable, actionable.

    Only sends what matters for execution. Rules / cheat-sheet stays on dashboard.
    """
    if "instructions" not in state or "rules" not in state:
        raise RuntimeError("State lama tanpa instruksi - jalankan scan ulang dulu.")
    b, cfg = state["benchmark"], state["config"]
    invested = state["status"] == "INVESTED"
    above = b["level"] > b["sma200"]
    source = state.get("source") or "Dashboard"
    mode_label = _MODE_LABEL.get(state.get("mode", ""), state.get("mode") or "-")
    p = []  # output paragraphs (joined with \n\n later)

    # ── HEADER ──────────────────────────────────────────────────
    p.append(
        "━━━━━━━━━━━━━━━━━━━━\n"
        "📊 <b>IDX QUANT LAB</b> - SINYAL LIVE\n"
        f"<b>{label_date(datetime.fromisoformat(str(state['as_of'])[:10]).date())}</b> · data penutupan {fmt_date(state['as_of'])}\n"
        f"Sumber: {_e(source)} · {_e(mode_label)} · Modal {_rp(state['capital'])}"
    )

    # ── STATUS + MARKET CONDITION ───────────────────────────────
    if invested:
        lines = ["<b>STATUS: 🟢 INVESTED</b>"]
        if cfg.get("trend_filter"):
            lines.append(f"{_e(b['name'])} {_rp(b['level'])} · SMA{cfg['trend_filter']} {_rp(b['sma200'])}")
            lines.append("<i>IHSG di atas SMA → posisi boleh dimiliki.</i>" if above
                         else "<i>IHSG masih di bawah SMA → tahan kas sampai IHSG kembali ke atas SMA.</i>")
        else:
            lines.append(f"{_e(b['name'])} {_rp(b['level'])} · tanpa filter tren (selalu di pasar)")
        p.append("\n".join(lines))
    else:
        lines = ["<b>STATUS: 🔴 CASH</b>"]
        if cfg.get("trend_filter"):
            lines.append(f"{_e(b['name'])} {_rp(b['level'])} · SMA{cfg['trend_filter']} {_rp(b['sma200'])}")
            lines.append("<i>IHSG di bawah SMA - tetap kas, jangan beli apa pun sampai IHSG naik lagi.</i>")
        else:
            lines.append(f"{_e(b['name'])} {_rp(b['level'])}")
            lines.append("<i>Tidak ada target yang layak - tetap kas sampai rebalance berikutnya.</i>")
        p.append("\n".join(lines))

    # ── HEADLINE ────────────────────────────────────────────────
    p.append(f"▶️ {_e(state['headline'])}")

    # ── ORDER TICKET (BUY / SELL separated) ─────────────────────
    ticket = state.get("ticket", [])
    if ticket:
        buys = [t for t in ticket if t["action"] == "BUY"]
        sells = [t for t in ticket if t["action"] == "SELL"]

        if buys:
            lines = [f"<b>🟢 BELI ({len(buys)})</b>"]
            for t in buys:
                lines.append(f"• <b>{_e(t['ticker'])}</b> - {t['lots']} lot @ {_rp(t['price'])}"
                             f" <i>({_e(t['reason'])})</i>")
            p.append("\n".join(lines))

        if sells:
            lines = [f"<b>🔴 JUAL ({len(sells)})</b>"]
            for t in sells:
                lines.append(f"• <b>{_e(t['ticker'])}</b> - {t['lots']} lot @ {_rp(t['price'])}"
                             f" <i>({_e(t['reason'])})</i>")
            p.append("\n".join(lines))

        steps = [f"{i}. {_e(line)}" for i, line in enumerate(state["instructions"], 1)]
        p.append("<b>Langkah eksekusi besok</b>\n" + "\n".join(steps))
    else:
        p.append("<i>Tidak ada order hari ini.</i>")
        stop_hit = [h for h in state.get("holdings", []) if h.get("stop_hit")]
        if stop_hit:
            hit_names = ", ".join(_e(h["ticker"]) for h in stop_hit)
            p.append(f"<b>⚠️ KENA TRAILING STOP</b>\n"
                     f"Saham yang harus dijual besok: <b>{hit_names}</b>\n"
                     "<i>Jangan beli pengganti slot tsb - slot menjadi kas sampai rebalance berikutnya.</i>")

    # ── TARGET PORTOFOLIO ───────────────────────────────────────
    if state.get("target"):
        lines = [f"<b>Target portofolio</b> - modal {_rp(state['capital'])}"]
        for t in state["target"]:
            name = f" ({_e(t['name'])})" if t.get("name") else ""
            lines.append(f"• <b>{_e(t['ticker'])}</b>{name} - {_fmtN(t['weight_pct'])}% · "
                         f"{t['lots']} lot @ {_rp(t['price'])} · <i>stop {_rp(t['stop_price'])}</i>")
        p.append("\n".join(lines))
    else:
        p.append("<b>Target portofolio</b>\n<i>Tidak ada posisi saat ini.</i>")

    # ── Posisi saat ini (total P&L) ──────────────────────────────
    holdings = state.get("holdings", [])
    if holdings:
        total_val = round(sum(h.get("value", 0) for h in holdings), 0)
        total_pnl = state.get("total_pnl", 0)
        total_cost = total_val - total_pnl
        pnl_pct = round((total_val / total_cost - 1) * 100, 2) if total_cost else 0
        p.append(
            f"<b>💰 Posisi saat ini</b>\n"
            f"Total nilai: <b>{_rp(total_val)}</b>\n"
            f"Total P&L: <b>{' +' if total_pnl >= 0 else ''}{_rp(total_pnl)}</b> "
            f"({'+' if pnl_pct >= 0 else ''}{pnl_pct}%)"
        )

    # ── FOOTER ──────────────────────────────────────────────────
    p.append(
        f"⏱ Rebalance berikutnya: <b>{fmt_date(state['next_rebalance'])}</b> "
        f"({state['days_to_rebalance']} hari lagi)\n"
        f"Biaya: beli {_fmtN(cfg['fee_buy_pct'])}% · jual {_fmtN(cfg['fee_sell_pct'])}% "
        "(sudah termasuk estimasi lot)\n"
        f"Detail: <a href=\"{DASHBOARD_URL}\">{DASHBOARD_URL.replace('https://', '')}</a> (tab Live)\n"
        "<i>Sistem tidak mengirim order - eksekusi manual di sekuritas kamu.</i>"
    )

    return _split("\n\n".join(p))
