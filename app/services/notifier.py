"""Telegram notifier: broadcasts the order ticket to a channel.

A thin, synchronous wrapper over the Bot API. Disabled cleanly when no token is
configured, so the rest of the app never has to care.
"""
from __future__ import annotations

import html

import httpx

from app.core.config import Settings
from app.core.logging import get_logger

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


def format_signal(state: dict) -> list:
    """Telegram messages (HTML) for a live state: what to do tomorrow + the rules in force.

    Wording comes from `rules` / `instructions` stored in the state, i.e. exactly what the
    dashboard shows.
    """
    if "instructions" not in state or "rules" not in state:
        raise RuntimeError("State lama tanpa instruksi — jalankan scan ulang dulu.")
    e = lambda s: html.escape(s, quote=False)  # noqa: E731
    b, cfg = state["benchmark"], state["config"]
    invested = state["status"] == "INVESTED"
    above = b["level"] > b["sma200"]

    out = [
        "📊 <b>IDX Quant Lab</b> · data close <b>%s</b>" % state["as_of"],
        "<i>%s</i>" % e(state["phase_text"]),
        "%s <b>STATUS: %s</b>\n%s %s vs SMA%d %s → %s"
        % ("🟢" if invested else "🔴", "INVESTED" if invested else "CASH",
           e(b["name"]), _rp(b["level"]), cfg["trend_filter"], _rp(b["sma200"]),
           "di atas SMA, boleh punya posisi" if above else "di bawah SMA, tahan 100% kas"),
        "▶️ <b>%s</b>" % e(state["headline"]),
    ]

    steps = []
    for i, line in enumerate(state["instructions"], 1):
        icon = "🟥 " if line.startswith("JUAL") else "🟩 " if line.startswith("BELI") else ""
        steps.append("%d. %s%s" % (i, icon, e(line)))
    out.append("<b>LANGKAH EKSEKUSI</b>\n" + "\n".join(steps))

    if state["target"]:
        rows = ["• <b>%s</b> — %g%% modal · %d lot · stop di %s"
                % (t["ticker"], t["weight_pct"], t["lots"], _rp(t["stop_price"]))
                for t in state["target"]]
        out.append("<b>TARGET PORTOFOLIO</b> (modal %s)\n%s" % (_rp(state["capital"]),
                                                                 "\n".join(rows)))
    else:
        out.append("<b>TARGET PORTOFOLIO</b>\n100% kas")

    rules = state["rules"]
    cheat = ["• <i>%s</i>\n   → %s" % (e(s["when"]), e(s["action"])) for s in rules["situations"]]
    out.append("<b>ATURAN MAIN</b>: %s\n\n%s" % (e(rules["summary"]), "\n".join(cheat)))
    out.append("Biaya: beli %s%% · jual %s%%. Detail lengkap di dashboard (tab Live). "
               "<i>Sistem tidak mengirim order — eksekusi manual di sekuritas.</i>"
               % (("%g" % cfg["fee_buy_pct"]).replace(".", ","),
                  ("%g" % cfg["fee_sell_pct"]).replace(".", ",")))

    return _split("\n\n".join(out))
