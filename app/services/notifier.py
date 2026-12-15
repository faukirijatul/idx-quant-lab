"""Telegram notifier: broadcasts the order ticket to a channel.

A thin, synchronous wrapper over the Bot API. Disabled cleanly when no token is
configured, so the rest of the app never has to care.
"""
from __future__ import annotations

import html

import httpx

from app.core.config import Settings
from app.core.logging import get_logger
from app.services.rules import fmt_date

log = get_logger("services.notifier")

API = "https://api.telegram.org/bot{token}/{method}"


def _rp(n) -> str:
    return "Rp " + f"{round(n):,}".replace(",", ".")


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
        return self.send("✅ <b>IDX Quant Lab</b> terhubung ke channel ini.")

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


def format_signal(state: dict) -> list:
    """Telegram messages (HTML) for a live signal scan — clean, scannable, actionable.

    Only sends what matters for execution. Rules / cheat-sheet stays on dashboard.
    """
    if "instructions" not in state or "rules" not in state:
        raise RuntimeError("State lama tanpa instruksi — jalankan scan ulang dulu.")
    e = lambda s: html.escape(s, quote=False)  # noqa: E731
    b, cfg = state["benchmark"], state["config"]
    invested = state["status"] == "INVESTED"
    above = b["level"] > b["sma200"]
    p = []  # output paragraphs (joined with \\n\\n later)

    # ── HEADER ──────────────────────────────────────────────────
    p.append("📊 <i>IDX Quant Lab</i> · %s" % fmt_date(state['as_of']))

    # ── STATUS + MARKET CONDITION ───────────────────────────────
    if invested:
        p.append("")
        p.append(f"<b>STATUS: 🟢 INVESTED ✅</b>")
        if cfg.get("trend_filter"):
            p.append(e(b["name"]) + " " + _rp(b["level"]) + " · SMA" + str(cfg["trend_filter"]) + " " + _rp(b["sma200"]))
            if above:
                p.append("<i>IHSG di atas SMA → boleh punya posisi.</i>")
            else:
                p.append("<i>IHSG masih di bawah SMA → tahan kas, pantau masuk kembali.</i>")
        else:
            p.append(e(b["name"]) + " " + _rp(b["level"]) + " · tanpa filter tren — selalu di pasar")
    else:
        p.append("")
        p.append(f"<b>STATUS: 🔴 CASH ⚠️</b>")
        if cfg.get("trend_filter"):
            p.append(e(b["name"]) + " " + _rp(b["level"]) + " · SMA" + str(cfg["trend_filter"]) + " " + _rp(b["sma200"]))
            p.append("<i>IHSG di bawah SMA — pindah ke kas, jangan beli saham apapun sampai IHSG naik lagi.</i>")
        else:
            p.append(e(b["name"]) + " " + _rp(b["level"]))
            p.append("<i>Tidak ada target yang layak — tetap kas sampai rebalance berikutnya.</i>")

    # ── HEADLINE ────────────────────────────────────────────────
    p.append("")
    p.append(f"▶️ {e(state['headline'])}")

    # ── ORDER TICKET (BUY / SELL separated) ─────────────────────
    ticket = state.get("ticket", [])
    if ticket:
        buys = [t for t in ticket if t["action"] == "BUY"]
        sells = [t for t in ticket if t["action"] == "SELL"]

        if buys:
            p.append("")
            p.append("<b>🟩 BELI</b>")
            for t in buys:
                p.append(f"• <b>{e(t['ticker'])}</b> · {t['lots']} lot · {_rp(t['price'])}")

        if sells:
            p.append("")
            p.append("<b>🟥 JUAL</b>")
            for t in sells:
                p.append(f"• <b>{e(t['ticker'])}</b> · {t['lots']} lot · {_rp(t['price'])}")

        # Execution instructions
        steps = ["• %s" % e(line) for line in state["instructions"]]
        p.append("")
        p.append("<b>📝 LANGKAH EKSEKUSI</b>")
        p.extend(steps)
    else:
        # No orders today — show stop warnings only (headline already covers no-order)
        stop_hit = [h for h in state.get("holdings", []) if h.get("stop_hit")]
        if stop_hit:
            hit_names = ", ".join(e(h["ticker"]) for h in stop_hit)
            p.append("")
            p.append(f"<b>⚠️ KONFIRMASI POSISI</b>")
            p.append(f"Saham yang kena trailing stop: <b>{hit_names}</b>")
            p.append("<i>Jangan beli pengganti slot itu. Slot jadi kas sampai rebalance berikutnya.</i>")

    # ── TARGET PORTOFOLIO ───────────────────────────────────────
    if state.get("target"):
        p.append("")
        cap = _rp(state["capital"])
        p.append("<b>🎯 TARGET PORTOFOLIO (%s)</b>" % cap)
        for t in state["target"]:
            p.append(f"• <b>{e(t['ticker'])}</b> · {_fmtN(t['weight_pct'])}% · {t['lots']} lot · stop di {_rp(t['stop_price'])}")
    else:
        p.append("")
        if not invested and cfg.get("trend_filter"):
            p.append("<b>TARGET BULAN INI (jika IHSG naik kembali):</b>")
        else:
            p.append("<b>TARGET</b>")
        p.append("<i>Tidak ada posisi saat ini</i>")

    # ── NEXT REBALANCE ──────────────────────────────────────────
    p.append("")
    p.append("⏱️ Rebalancing berikutnya: <b>%s</b> (%d hari)" % (fmt_date(state['next_rebalance']), state['days_to_rebalance']))

    # ── FOOTER ──────────────────────────────────────────────────
    p.append("")
    p.append("<i>Biaya: beli %s%% · jual %s%%. Detail lengkap di dashboard (tab Live).</i>"
             % (_fmtN(cfg["fee_buy_pct"]), _fmtN(cfg["fee_sell_pct"])))
    p.append("<i>Sistem tidak mengirim order — eksekusi manual di sekuritas.</i>")

    return _split("\n\n".join(p))
