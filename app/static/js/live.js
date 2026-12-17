/* Live view: state, order ticket, holdings editor, history. */
let LSTATE = null, HOLD = [];

const TAG = (a) => `<span class="text-[11.5px] font-bold px-2.5 py-1 rounded-full ${a === 'BUY' ? 'bg-pos-soft text-pos' : 'bg-neg-soft text-neg'}">${a}</span>`;
const EMPTY = (m) => `<tr><td class="center text-faint" colspan="99">${m}</td></tr>`;

function renderStatus(s) {
  const b = s.benchmark;
  document.getElementById('statusbar').innerHTML = `
    <span class="inline-flex items-center gap-2 font-bold text-sm px-4 py-2 rounded-xl ${s.status === 'INVESTED' ? 'bg-pos-soft text-pos border border-pos/30' : 'bg-neg-soft text-neg border border-neg/30'}">${s.status === 'INVESTED' ? '● INVESTED' : '● CASH'}</span>
    <span class="text-[13px] text-muted bg-surface border border-line px-3.5 py-2 rounded-lg whitespace-nowrap">${b.name}: <b class="text-ink">${num(b.level)}</b>${s.config && s.config.trend_filter ? ` vs SMA${s.config.trend_filter} <b class="text-ink">${num(b.sma200)}</b>` : ' · tanpa filter tren'}</span>
    <span class="text-[13px] text-muted bg-surface border border-line px-3.5 py-2 rounded-lg whitespace-nowrap">Data per <b class="text-ink">${fmtDate(s.as_of)}</b></span>
    <span class="text-[13px] text-muted bg-surface border border-line px-3.5 py-2 rounded-lg whitespace-nowrap">Rebalance berikutnya <b class="text-ink">${fmtDate(s.next_rebalance)}</b> (${s.days_to_rebalance} hari)</span>
    <span class="text-[13px] text-muted bg-surface border border-line px-3.5 py-2 rounded-lg whitespace-nowrap">Modal <b class="text-ink">${rp(s.capital)}</b></span>`;
  document.getElementById('paperTag').textContent = s.paper ? 'PAPER' : 'LIVE';
  document.getElementById('capIn').value = s.capital;
  document.getElementById('scanTime').textContent = 'As of ' + fmtDate(s.as_of) + ' · scan ' + s.generated.split(' ')[1];
}

function renderTicket(s) {
  const el = document.getElementById('ticketTable');
  document.getElementById('ticketSub').textContent = s.headline || '';
  document.getElementById('feeB').textContent = fmtN(s.config.fee_buy_pct);
  document.getElementById('feeS').textContent = fmtN(s.config.fee_sell_pct);
  if (!s.ticket.length) { el.innerHTML = EMPTY('Tidak ada order. Portofolio sesuai aturan.'); return; }
  let tot = 0;
  el.innerHTML = '<thead><tr><th class="l">Aksi</th><th class="l">Saham</th><th>Lot</th><th>Close</th><th>Limit</th><th>Nilai</th><th>Fee</th></tr></thead><tbody>' +
    s.ticket.map((r) => {
      tot += r.value;
      return `<tr><td class="l">${TAG(r.action)}</td><td class="l"><span class="font-bold text-ink">${r.ticker}</span><span class="block text-[11px] text-faint">${r.reason}</span></td><td>${r.lots}</td><td>${rp(r.price)}</td><td><b>${r.action === 'BUY' ? '≤ ' : '≥ '}${rp(r.limit_price)}</b></td><td>${rp(r.value)}</td><td class="text-faint">${rp(r.fee)}</td></tr>`;
    }).join('') +
    `<tr class="total"><td class="l"></td><td class="l text-faint">Total</td><td></td><td></td><td></td><td>${rp(tot)}</td><td></td></tr></tbody>`;
}

function renderTarget(s) {
  const el = document.getElementById('targetTable');
  document.getElementById('targetSub').textContent = s.rebalance_day
    ? `Dipilih hari ini (${fmtDate(s.reference_date)}) - eksekusi ${fmtDate(s.exec_date)}`
    : `Dipilih pada rebalance ${fmtDate(s.reference_date)}; berlaku sampai rebalance berikutnya (${fmtDate(s.next_rebalance)})`;
  if (!s.target.length) { el.innerHTML = EMPTY('100% kas - tidak ada posisi'); return; }
  el.innerHTML = '<thead><tr><th class="l">Saham</th><th>Momentum</th><th>Bobot</th><th>Harga</th><th>Lot</th><th>Nilai</th><th>Stop</th></tr></thead><tbody>' +
    s.target.map((t) => `<tr><td class="l"><span class="font-bold text-ink">${t.ticker}</span><span class="block text-[11px] text-faint">${t.name}</span></td><td class="${t.momentum_pct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPct(t.momentum_pct, 1)}</td><td>${t.weight_pct}%</td><td>${rp(t.price)}</td><td>${t.lots}</td><td>${rp(t.value)}</td><td class="text-neg font-semibold">${rp(t.stop_price)}</td></tr>`).join('') + '</tbody>';
}

function renderToday(s) {
  document.getElementById('phaseTag').textContent = s.rebalance_day ? 'HARI REBALANCE' : 'CEK HARIAN';
  document.getElementById('phaseText').textContent = s.phase_text || '';
  const h = document.getElementById('headline');
  h.textContent = s.headline || '-';
  h.className = 'text-xl font-bold mb-3 ' + (s.ticket.length ? 'text-brand-dark' : 'text-muted');
  document.getElementById('instrList').innerHTML = (s.instructions || []).map((t, i) => {
    const sell = t.startsWith('JUAL'), buy = t.startsWith('BELI');
    const tone = sell ? 'bg-neg-soft border-neg/30' : buy ? 'bg-pos-soft border-pos/30' : 'bg-canvas border-line';
    return `<li class="flex gap-3 p-3.5 rounded-xl border ${tone}"><span class="w-6 h-6 shrink-0 rounded-md grid place-items-center text-xs font-bold bg-surface border border-line text-brand-dark">${i + 1}</span><span class="text-sm ${sell || buy ? 'text-ink font-medium' : 'text-muted'}">${t}</span></li>`;
  }).join('');
}

function renderRules(s) {
  const R = s.rules;
  document.getElementById('rulesSummary').textContent = R.summary;
  renderRuleList(document.getElementById('liveRuleList'), R.rules);
  renderSituations(document.getElementById('liveSituations'), R.situations);
}

const MINI_LABEL = { ticker: 'Kode saham', lots: 'Lot', avg_cost: 'Avg cost' };
const MINI = (i, f, v, left) => {
  const isNum = f !== 'ticker';
  // Never render 0 as a real value: an empty field with a faint placeholder
  // means typing starts clean (no manual deletion of the leading zero).
  const val = isNum ? (v ? v : '') : v;
  const ph = f === 'ticker' ? 'KODE' : '0';
  return `<input class="mini bg-surface border border-line rounded-lg text-[13px] px-2 py-1.5 placeholder:text-faint ${left ? 'text-left w-[90px]' : 'text-right w-[78px]'}"
    data-i="${i}" data-f="${f}" value="${val}" placeholder="${ph}"${isNum ? ' inputmode="numeric"' : ''}
    autocomplete="off" spellcheck="false" aria-label="${MINI_LABEL[f] || f}">`;
};
const SPINNER = '<svg class="animate-spin h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" opacity=".25"/><path d="M22 12a10 10 0 0 0-10-10v3a7 7 0 0 1 7 7h3z" fill="currentColor"/></svg>';
const setBtnLoading = (btn, loading, label) => {
  if (!btn) return;
  if (loading) {
    btn.dataset.idle = btn.innerHTML;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = `<span class="inline-flex items-center gap-2">${SPINNER}<span>${label}</span></span>`;
  } else {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    if (btn.dataset.idle) btn.innerHTML = btn.dataset.idle;
  }
};

function renderHold(s) {
  HOLD = (s.holdings || []).map((h) => ({ ticker: h.ticker, lots: h.lots, avg_cost: h.avg_cost }));
  renderHoldEdit(s.holdings || []);
}

function renderHoldEdit(rows) {
  const el = document.getElementById('holdTable');
  if (!HOLD.length) { el.innerHTML = EMPTY('Belum ada posisi tercatat'); return; }
    const view = rows || (LSTATE && LSTATE.holdings) || [];
    let totalPnl = 0;
    HOLD.forEach((h) => {
      const r = view.find((x) => x.ticker === h.ticker) || {};
      const price = (r.price ?? h.avg_cost) || 0;
      const lots = h.lots || 0;
      totalPnl += lots * 100 * price - lots * 100 * (h.avg_cost || 0);
    });
    el.innerHTML = '<thead><tr><th class="l">Saham</th><th>Lot</th><th>Avg Cost</th><th>Harga</th><th>Nilai</th><th>P&L</th><th>Stop</th><th></th></tr></thead><tbody>' +
    HOLD.map((h, i) => {
      const r = view.find((x) => x.ticker === h.ticker) || {};
      const price = r.price ?? h.avg_cost;
      const val = (h.lots || 0) * 100 * price;
      const cost = (h.lots || 0) * 100 * (h.avg_cost || 0);
      const pnl = val - cost;
      const stop = r.stop_price ? `<span class="${r.stop_hit ? 'text-neg font-bold' : 'text-faint'}">${rp(r.stop_price)}</span>${r.stop_hit ? '<span class="block text-[11px] text-neg">KENA - jual besok</span>' : ''}` : '<span class="text-faint">-</span>';
      return `<tr>
        <td class="l">${MINI(i, 'ticker', h.ticker, true)}</td>
        <td>${MINI(i, 'lots', h.lots)}</td>
        <td>${MINI(i, 'avg_cost', h.avg_cost)}</td>
        <td>${rp(price)}</td><td>${rp(val)}</td>
        <td class="${pnl >= 0 ? 'text-pos' : 'text-neg'}">${pnl >= 0 ? '+' : ''}${rp(pnl)}<span class="block text-[11px] text-faint">${fmtPct(cost ? (val / cost - 1) * 100 : 0)}</span></td>
        <td>${stop}</td>
        <td><button class="text-neg text-[15px] px-1.5" data-rm="${i}">✕</button></td></tr>`;
    }).join('') + '</tbody>';
    const totalEl = document.createElement('div');
    const cls = totalPnl > 0 ? 'text-pos bg-pos-soft border border-pos/20' : totalPnl < 0 ? 'text-neg bg-neg-soft border border-neg/20' : 'text-ink bg-canvas border border-line/70';
    totalEl.className = 'mt-4 w-full text-right border-t border-line pt-4 ' + cls;
    totalEl.innerHTML = '<span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-semibold text-sm"><span class="opacity-70">Total P&L:</span> <span class="ml-1 whitespace-nowrap">' + (totalPnl > 0 ? '+' : '') + rp(totalPnl) + '</span></span>';
    el.insertAdjacentHTML('afterend', totalEl.outerHTML);
  el.querySelectorAll('input.mini').forEach((inp) => {
    inp.onfocus = () => inp.select();  // typing replaces the old value wholesale
    inp.oninput = () => {
      if (inp.dataset.f === 'ticker') {
        // Force uppercase in the FIELD itself (not just the model), letters only.
        const cleaned = inp.value.toUpperCase().replace(/[^A-Z]/g, '');
        if (inp.value !== cleaned) {
          const pos = Math.min(inp.selectionStart || cleaned.length, cleaned.length);
          inp.value = cleaned;
          inp.setSelectionRange(pos, pos);
        }
        HOLD[+inp.dataset.i][inp.dataset.f] = inp.value;
      } else {
        inp.value = inp.value.replace(/[^0-9]/g, '');
        HOLD[+inp.dataset.i][inp.dataset.f] = inp.value === '' ? 0 : +inp.value;
      }
    };
  });
  el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { HOLD.splice(+b.dataset.rm, 1); renderHoldEdit(); }));
}

function renderCand(s) {
  document.getElementById('candSub').textContent =
    `Momentum ${Math.round(s.config.lookback / 21)} bln (lewati ${s.config.skip_days} hari), dekat puncak ≥ ${fmtN(s.config.near_high_pct)}%. Info saja - target bulan ini dipilih pada ${fmtDate(s.reference_date)}.`;
  document.getElementById('candTable').innerHTML =
    '<thead><tr><th>#</th><th class="l">Saham</th><th>Momentum</th><th>Harga</th></tr></thead><tbody>' +
    s.candidates.map((c) => `<tr class="${c.selected ? 'sel' : ''}"><td class="c">${c.rank}</td><td class="l"><span class="font-bold text-ink">${c.ticker}</span><span class="block text-[11px] text-faint">${c.name}</span></td><td class="${c.mom_pct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPct(c.mom_pct, 1)}</td><td>${rp(c.price)}</td></tr>`).join('') + '</tbody>';
}

function renderHist(hist) {
  const el = document.getElementById('histTable');
  if (!hist.length) { el.innerHTML = EMPTY('Belum ada riwayat'); return; }
  el.innerHTML = '<thead><tr><th class="l">Tanggal</th><th>Status</th><th>Benchmark</th><th class="l">Target</th><th class="l">Aksi</th></tr></thead><tbody>' +
    hist.slice().reverse().map((h) => `<tr><td class="l">${fmtDate(h.as_of)}</td><td class="font-semibold ${h.status === 'INVESTED' ? 'text-pos' : 'text-neg'}">${h.status}</td><td>${num(h.benchmark_level)}</td><td class="l">${h.target.join(', ') || 'KAS'}</td><td class="l text-faint">${h.ticket.map((t) => t.action + ' ' + t.ticker).join(', ') || '-'}</td></tr>`).join('') + '</tbody>';
}

function renderLive(s) {
  LSTATE = s;
  renderStatus(s); renderToday(s); renderTicket(s); renderTarget(s); renderHold(s); renderCand(s);
  if (s.rules) renderRules(s);
}

window.loadLive = async function () {
  try {
    const s = await api('/api/live/state');
    renderLive(s);
    const h = await api('/api/live/history');
    renderHist(h);
  } catch (e) {
    document.getElementById('statusbar').innerHTML =
      '<span class="inline-flex items-center gap-2 font-bold text-sm px-4 py-2 rounded-xl bg-neg-soft text-neg border border-neg/30">Server tidak aktif</span>' +
      '<span class="text-[13px] text-muted bg-surface border border-line px-3.5 py-2 rounded-lg">Jalankan: <b class="text-ink">make serve</b></span>';
  }
};

document.getElementById('scanBtn').onclick = async () => {
  const b = document.getElementById('scanBtn');
  b.disabled = true; b.textContent = '⏳ Scanning…';
  try {
    const s = await api('/api/live/scan', {});
    renderLive(s);
    const h = await api('/api/live/history');
    renderHist(h);
    toast('Scan selesai: ' + fmtDate(s.as_of) + (s.notified ? ' · terkirim ke Telegram' : ''));
  } catch (e) { toast('Gagal scan: ' + e.message); }
  finally { b.disabled = false; b.textContent = '⟳ Scan sekarang'; }
};

document.getElementById('saveCfg').onclick = async () => {
  const btn = document.getElementById('saveCfg');
  setBtnLoading(btn, true, 'Menyimpan…');
  try {
    const s = await api('/api/live/config', { capital: +document.getElementById('capIn').value });
    renderLive(s); toast('Pengaturan disimpan');
  } catch (e) { toast('Gagal: ' + e.message); }
  finally { setBtnLoading(btn, false); }
};

document.getElementById('tgTest').onclick = async () => {
  const btn = document.getElementById('tgTest');
  const kind = document.getElementById('tgTestType').value;
  const labels = { result: 'hasil sinyal', start: 'scan dimulai', connection: 'koneksi' };
  btn.disabled = true;
  try {
    await api('/api/telegram/test', { type: kind });
    toast('Pesan tes ' + (labels[kind] || kind) + ' terkirim ke Telegram');
  } catch (e) { toast('Telegram: ' + e.message); }
  finally { btn.disabled = false; }
};

document.getElementById('addHold').onclick = () => {
  HOLD.push({ ticker: '', lots: 0, avg_cost: 0 });
  renderHoldEdit();
  const inputs = document.querySelectorAll('#holdTable input.mini[data-f="ticker"]');
  const last = inputs[inputs.length - 1];
  if (last) { last.scrollIntoView({ behavior: 'smooth', block: 'center' }); last.focus(); }
};
document.getElementById('saveHold').onclick = async () => {
  const btn = document.getElementById('saveHold');
  const addBtn = document.getElementById('addHold');
  const status = document.getElementById('holdStatus');
  const focusField = (i, f) => {
    const inp = document.querySelector(`#holdTable input.mini[data-i="${i}"][data-f="${f}"]`);
    if (inp) { inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); inp.focus(); inp.select(); }
  };

  // Validate BEFORE sending: never silently drop a half-filled row.
  const seen = new Set();
  for (let i = 0; i < HOLD.length; i++) {
    const x = HOLD[i];
    const hasData = x.ticker || +x.lots > 0 || +x.avg_cost > 0;
    if (!hasData) continue;  // completely blank row: ignored on purpose
    if (!x.ticker) { toast('Lengkapi kode saham pada baris ' + (i + 1) + ' dulu'); focusField(i, 'ticker'); return; }
    if (seen.has(x.ticker)) { toast('Kode ' + x.ticker + ' dobel - hapus salah satu barisnya'); focusField(i, 'ticker'); return; }
    seen.add(x.ticker);
    if (!(+x.lots > 0)) { toast('Isi jumlah lot untuk ' + x.ticker + ' dulu'); focusField(i, 'lots'); return; }
    if (!(+x.avg_cost > 0)) { toast('Isi avg cost untuk ' + x.ticker + ' dulu'); focusField(i, 'avg_cost'); return; }
  }

  const h = {};
  HOLD.forEach((x) => { if (x.ticker) h[x.ticker] = { lots: +x.lots || 0, avg_cost: +x.avg_cost || 0 }; });

  // Visible in-flight state: spinner + label on the button, status line,
  // and every position control locked until the server answers (the save
  // recomputes a scan, which can take several seconds).
  setBtnLoading(btn, true, 'Menyimpan posisi…');
  if (addBtn) addBtn.disabled = true;
  if (status) status.textContent = 'Menyimpan posisi dan menghitung ulang sinyal… (bisa beberapa detik)';
  document.querySelectorAll('#holdTable input.mini').forEach((inp) => { inp.disabled = true; });
  try {
    const s = await api('/api/live/holdings', { holdings: h });
    renderLive(s);
    toast('Posisi disimpan');
    if (status) status.textContent = 'Terakhir disimpan ' + fmtDate(s.as_of);
  } catch (e) {
    toast('Gagal menyimpan posisi: ' + e.message);
    if (status) status.textContent = '';
  } finally {
    setBtnLoading(btn, false);
    if (addBtn) addBtn.disabled = false;
    document.querySelectorAll('#holdTable input.mini').forEach((inp) => { inp.disabled = false; });
  }
};

/* deep link: #live opens the Live tab directly */
if (location.hash === '#live') {
  const b = document.querySelector('.tab[data-view="live"]');
  if (b) b.click();
}
