/* Backtest view: fetches /api/backtest and renders the whole report. */
(async function () {
  let DATA;
  try {
    DATA = await api('/api/backtest');
  } catch (e) {
    document.getElementById('kpis').innerHTML =
      '<div class="col-span-2 lg:col-span-4 bg-neg-soft border border-neg/30 text-neg rounded-2xl p-5 text-sm">Belum ada hasil backtest. Jalankan: <b>make backtest</b></div>';
    return;
  }

  const S = DATA.strategies, META = DATA.meta, DET = DATA.detail;
  const MOM = S.momentum, IHSG = S.ihsg;
  const RB = DET.rebalances, EX = DET.example, ST = DET.stats;

  /* ---- rules (same wording as Live & Telegram) ---- */
  fillParams(META.params);
  renderRuleSteps(document.getElementById('ruleSteps'), META.rules.steps);
  renderRuleList(document.getElementById('ruleList'), META.rules.rules);
  renderSituations(document.getElementById('ruleSituations'), META.rules.situations);

  /* ---- header meta ---- */
  document.getElementById('nuniv').textContent = META.universe;
  document.getElementById('period').textContent = META.period;
  document.getElementById('metarow').innerHTML = [
    ['Periode', META.period],     ['Universe', META.universe + ' saham IDX'],
    ['Modal simulasi', rp(DET.capital)],
    ['Biaya', 'Beli ' + META.fee_buy_pct + '% · Jual ' + META.fee_sell_pct + '%'],
  ].map(([k, v]) =>
    `<span class="text-[13px] text-muted px-3.5 py-2 rounded-lg border border-line bg-canvas">${k}: <b class="text-ink">${v}</b></span>`
  ).join('');

  /* ---- KPIs ---- */
  const kpis = [
    { ic: '▲', lbl: 'CAGR', v: MOM.cagr, cls: 'text-pos', suf: '%', sub: `IHSG ${fmtPct(IHSG.cagr)} · +${(MOM.cagr - IHSG.cagr).toFixed(1)} pp/tahun` },
    { ic: '₨', lbl: 'Rp 1 menjadi', v: MOM.final, cls: 'text-pos', suf: '×', sub: `IHSG ${IHSG.final.toFixed(2)}× · dalam ~11 tahun` },
    { ic: '◆', lbl: 'Sharpe Ratio', v: MOM.sharpe, cls: 'text-brand-dark', suf: '', sub: `Return per unit risiko · IHSG ${IHSG.sharpe}` },
    { ic: '▼', lbl: 'Max Drawdown', v: MOM.max_dd, cls: 'text-neg', suf: '%', sub: `IHSG ${fmtPct(IHSG.max_dd)}` },
  ];
  document.getElementById('kpis').innerHTML = kpis.map((k, i) => `
    <div class="reveal bg-surface border border-line rounded-2xl shadow-card p-5" style="transition-delay:${i * 70}ms">
      <div class="flex items-center gap-2 text-xs text-muted font-medium mb-2.5">
        <span class="w-7 h-7 rounded-lg grid place-items-center bg-canvas border border-line text-brand">${k.ic}</span>${k.lbl}
      </div>
      <div class="text-3xl font-bold tracking-tight ${k.cls}" data-count="${k.v}" data-suf="${k.suf}">0</div>
      <div class="text-xs text-faint mt-2">${k.sub}</div>
    </div>`).join('');

  /* ---- mechanism ---- */
  document.getElementById('rebalcount').textContent = `Total selama periode: ${RB.length} kali rebalance.`;
  const dts = RB.map((r) => r.date);
  document.getElementById('rebaldates').innerHTML =
    'Contoh tanggal rebalance: <b>' + [dts[0], dts[1], '…', dts[dts.length - 2], dts[dts.length - 1]].map(fmtDate).join('</b> · <b>') + '</b>';

  /* ---- worked example ---- */
  document.getElementById('exsub').textContent =
    `Hari rebalance: ${EX.weekday}, ${fmtDate(EX.date)} · universe ${EX.universe_size} saham (${EX.eligible} lolos filter likuiditas & dekat puncak)`;
  const ok = EX.in_market;
  document.getElementById('exchk').innerHTML = `
    <div class="font-bold text-[15px] px-3.5 py-2 rounded-xl whitespace-nowrap ${ok ? 'bg-pos-soft text-pos border border-pos/30' : 'bg-neg-soft text-neg border border-neg/30'}">
      ${ok ? '✓ BOLEH MASUK PASAR' : '✗ PINDAH KE KAS'}
    </div>
    <p class="text-sm text-muted"><b class="text-ink">Filter tren:</b> ${EX.benchmark_name} = <b class="text-ink">${num(EX.level)}</b> vs rata-rata 200 hari = <b class="text-ink">${num(EX.sma200)}</b>. Indeks ${ok ? 'DI ATAS' : 'DI BAWAH'} rata-rata → ${ok ? 'boleh membeli saham' : 'pindah 100% ke kas'}.</p>`;
  document.getElementById('exTable').innerHTML =
    '<thead><tr class="text-[11px] uppercase tracking-wide text-faint">' +
    '<th class="py-2.5 px-3 text-center w-9 font-semibold">#</th>' +
    '<th class="py-2.5 px-3 text-left font-semibold">Saham</th>' +
    '<th class="py-2.5 px-3 text-right font-semibold">Momentum 6 bln</th>' +
    '<th class="py-2.5 px-3 text-right font-semibold">Harga close</th>' +
    '<th class="py-2.5 px-3 text-right font-semibold">Keputusan</th></tr></thead><tbody>' +
    EX.candidates.map((c) => `
      <tr class="${c.selected ? 'bg-brand-soft' : ''} border-b border-line/70">
        <td class="py-2.5 px-3 text-center text-faint">${c.rank}</td>
        <td class="py-2.5 px-3 text-left"><span class="font-bold text-ink">${c.ticker}</span><span class="block text-[11px] text-faint">${c.name}</span></td>
        <td class="py-2.5 px-3 text-right text-pos">${c.mom_pct > 0 ? '+' : ''}${c.mom_pct.toFixed(1)}%</td>
        <td class="py-2.5 px-3 text-right">${rp(c.price)}</td>
        <td class="py-2.5 px-3 text-right">${c.selected ? '<span class="text-[11.5px] font-bold px-2.5 py-1 rounded-full bg-pos-soft text-pos">BELI · Top 5</span>' : '<span class="text-[11.5px] font-semibold px-2.5 py-1 rounded-full bg-canvas text-faint">lewati</span>'}</td>
      </tr>`).join('') + '</tbody>';

  let before = [], after = [];
  for (let i = 0; i < RB.length; i++) {
    if (RB[i].date === EX.date) {
      after = (RB[i].holdings || '').split(', ').filter((x) => x && x !== 'KAS');
      if (i > 0) before = (RB[i - 1].holdings || '').split(', ').filter((x) => x && x !== 'KAS');
      break;
    }
  }
  const bought = after.filter((x) => !before.includes(x));
  const sold = before.filter((x) => !after.includes(x));
  const held = after.filter((x) => before.includes(x));
  document.getElementById('exact').innerHTML = [
    ['text-pos', 'DIBELI', bought], ['text-neg', 'DIJUAL', sold], ['text-brand-dark', 'DITAHAN', held],
  ].map(([c, l, a]) => `
    <div class="flex-1 min-w-[160px] p-3.5 rounded-xl bg-canvas border border-line">
      <b class="block text-[11.5px] uppercase tracking-wide text-faint mb-1">${l}</b>
      <div class="font-semibold ${c}">${a.length ? a.join(', ') : '—'}</div>
    </div>`).join('');

  /* ---- charts (flat colors, no gradients) ---- */
  const grid = 'rgba(16,24,40,0.06)';
  const axis = '#98A2B3';
  const tip = {
    backgroundColor: '#FFFFFF', borderColor: 'rgba(16,24,40,0.12)', borderWidth: 1,
    padding: 12, titleColor: '#0F1522', bodyColor: '#161B24',
  };
  const legend = {
    position: 'top', align: 'end',
    labels: { color: '#67717F', boxWidth: 10, boxHeight: 10, font: { size: 12 }, usePointStyle: true, pointStyle: 'rectRounded' },
  };

  new Chart(document.getElementById('eqChart'), {
    type: 'line',
    data: {
      labels: MOM.equity.map((p) => p[0]),
      datasets: [
        { label: 'Momentum', data: MOM.equity.map((p) => p[1]), borderColor: '#1E88E5', backgroundColor: 'rgba(30,136,229,0.12)', borderWidth: 2.6, fill: true, pointRadius: 0, pointHoverRadius: 4, tension: 0.12 },
        { label: 'IHSG', data: IHSG.equity.map((p) => p[1]), borderColor: '#9AA3B2', borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 4, tension: 0.12 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 900 },
      interaction: { mode: 'index', intersect: false },
      plugins: { legend, tooltip: { ...tip, callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y.toFixed(2)}×` } } },
      scales: {
        x: { grid: { color: grid }, ticks: { color: axis, maxTicksLimit: 9, font: { size: 11 } }, border: { color: 'rgba(16,24,40,0.1)' } },
        y: { type: 'logarithmic', grid: { color: grid }, ticks: { color: axis, font: { size: 11 }, callback: (v) => v + '×' }, border: { color: 'rgba(16,24,40,0.1)' } },
      },
    },
  });
  document.getElementById('eqsub').textContent = `Skala logaritmik · puncak ${Math.max(...MOM.equity.map((p) => p[1])).toFixed(1)}×`;

  new Chart(document.getElementById('ddChart'), {
    type: 'line',
    data: {
      labels: MOM.drawdown.map((p) => p[0]),
      datasets: [
        { label: 'Momentum', data: MOM.drawdown.map((p) => p[1] * 100), borderColor: '#1E88E5', borderWidth: 1.8, backgroundColor: 'rgba(30,136,229,0.12)', fill: true, pointRadius: 0, tension: 0.1 },
        { label: 'IHSG', data: IHSG.drawdown.map((p) => p[1] * 100), borderColor: '#9AA3B2', borderWidth: 1.3, borderDash: [4, 4], pointRadius: 0, tension: 0.1 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 800 },
      interaction: { mode: 'index', intersect: false },
      plugins: { legend, tooltip: { ...tip, callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y.toFixed(1)}%` } } },
      scales: {
        x: { grid: { color: grid }, ticks: { color: axis, maxTicksLimit: 6, font: { size: 11 } }, border: { color: 'rgba(16,24,40,0.1)' } },
        y: { max: 0, grid: { color: grid }, ticks: { color: axis, font: { size: 11 }, callback: (v) => v + '%' }, border: { color: 'rgba(16,24,40,0.1)' } },
      },
    },
  });
  document.getElementById('ddsub').textContent = `Terdalam ${fmtPct(MOM.max_dd, 1)}`;

  const yrs = Object.keys(MOM.yearly).sort();
  new Chart(document.getElementById('yrChart'), {
    type: 'bar',
    data: {
      labels: yrs,
      datasets: [
        { label: 'Momentum', data: yrs.map((y) => MOM.yearly[y] ?? null), backgroundColor: '#1E88E5', borderRadius: 4, borderSkipped: false },
        { label: 'IHSG', data: yrs.map((y) => IHSG.yearly[y] ?? null), backgroundColor: '#C7CEDA', borderRadius: 4, borderSkipped: false },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 800 },
      plugins: { legend, tooltip: { ...tip, callbacks: { label: (c) => ` ${c.dataset.label}: ${fmtPct(c.parsed.y, 1)}` } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: axis, font: { size: 10.5 } }, border: { color: 'rgba(16,24,40,0.1)' } },
        y: { grid: { color: grid }, ticks: { color: axis, font: { size: 11 }, callback: (v) => v + '%' }, border: { color: 'rgba(16,24,40,0.1)' } },
      },
    },
  });

  /* ---- stats ---- */
  const stat = (k, v, c = '', small = false) =>
    `<div class="p-4 rounded-xl bg-canvas border border-line"><div class="text-xs text-muted mb-1.5">${k}</div><div class="font-bold tracking-tight ${small ? 'text-[17px]' : 'text-xl'} ${c}">${v}</div></div>`;
  document.getElementById('statGrid').innerHTML = [
    ['Modal awal', rp(ST.capital), ''], ['Nilai akhir', rpS(ST.final_value), 'text-pos'],
    ['Total transaksi', ST.total_trades, ''], ['Rata-rata holding', ST.avg_months + ' bulan', ''],
    ['Total profit', rpS(ST.total_pnl), 'text-pos'], ['Win rate', ST.win_rate + '%', 'text-brand-dark'],
  ].map(([k, v, c]) => stat(k, v, c)).join('');
  document.getElementById('statGrid2').innerHTML = [
    ['Rata-rata menang', fmtPct(ST.avg_win_pct), 'text-pos'], ['Rata-rata kalah', fmtPct(ST.avg_loss_pct), 'text-neg'],
    ['Total dividen kas', rpS(ST.total_dividends || 0), 'text-brand-dark'], ['Avg yield dividen', (ST.avg_div_yield_pct || 0) + '%', 'text-brand-dark'],
    ['Terbaik', ST.best.ticker + ' ' + fmtPct(ST.best.return_pct, 0), 'text-pos'], ['Terburuk', ST.worst.ticker + ' ' + fmtPct(ST.worst.return_pct, 0), 'text-neg'],
  ].map(([k, v, c]) => stat(k, v, c, true)).join('');

  /* ---- transaction table ---- */
  const TR = DET.trades;
  const colsTx = [
    { k: '_no', t: '#', c: 'c' }, { k: 'exit_date', t: 'Keluar', c: 'l' }, { k: 'entry_date', t: 'Masuk', c: 'l' },
    { k: 'ticker', t: 'Saham', c: 'l' }, { k: 'months', t: 'Lama', c: '' }, { k: 'entry_price', t: 'Harga Masuk', c: '' },
    { k: 'exit_price', t: 'Harga Keluar', c: '' }, { k: 'return_pct', t: 'Return', c: '' }, { k: 'dividends', t: 'Dividen (Rp)', c: '' },
    { k: 'div_yield_pct', t: 'Yield Div', c: '' }, { k: 'div_count', t: 'Tgl Dividen', c: '' }, { k: 'pnl', t: 'Profit (Rp)', c: '' },
  ];
  const colsRb = [{ k: 'date', t: 'Tanggal', c: 'l' }, { k: 'holdings', t: 'Posisi', c: 'l' }, { k: 'n_positions', t: 'Jml', c: '' }, { k: 'value', t: 'Nilai', c: '' }];
  let view = 'trades', sortK = 'exit_date', sortDir = -1, page = 1, q = '';
  let perPage = +(document.getElementById('perPage')?.value || 20);

  function rows() {
    let r = view === 'trades' ? [...TR] : [...RB];
    if (q) {
      const s = q.toLowerCase();
      r = r.filter((x) => (x.ticker || '').toLowerCase().includes(s) || (x.name || '').toLowerCase().includes(s) || (x.holdings || '').toLowerCase().includes(s));
    }
    if (sortK && sortK !== '_no') {
      r.sort((a, b) => {
        const x = a[sortK], y = b[sortK];
        if (typeof x === 'string') return sortDir * x.localeCompare(y);
        return sortDir * ((x ?? 0) - (y ?? 0));
      });
    }
    return r;
  }

  function renderTx() {
    const cols = view === 'trades' ? colsTx : colsRb;
    document.getElementById('txHead').innerHTML = '<tr>' + cols.map((c) =>
      `<th class="sortable ${c.c === 'l' ? 'l' : ''} ${sortK === c.k ? 'sorted' : ''}" data-k="${c.k}">${c.t}</th>`).join('') + '</tr>';
    const r = rows();
    const pages = Math.max(1, Math.ceil(r.length / perPage));
    if (page > pages) page = pages;
    const slice = r.slice((page - 1) * perPage, page * perPage);
    if (view === 'trades') {
      document.getElementById('txBody').innerHTML = slice.map((t, i) => {
        const ev = t.div_events || [];
        const dtxt = ev.length === 0 ? '—' : (ev.length === 1 ? fmtDate(ev[0].date) : fmtDate(ev[0].date) + ' +' + (ev.length - 1));
        const dtsTitle = ev.map((e) => fmtDate(e.date) + ' (' + rp(e.total) + ')').join(' · ');
        return `<tr>
          <td class="c text-center text-faint">${(page - 1) * perPage + i + 1}</td>
          <td class="l">${fmtDate(t.exit_date)}</td><td class="l">${fmtDate(t.entry_date)}</td>
          <td class="l"><span class="font-bold text-ink">${t.ticker}</span><span class="block text-[11px] text-faint">${t.name}</span></td>
          <td>${t.months} bln</td><td>${rp(t.entry_price)}</td><td>${rp(t.exit_price)}</td>
          <td><span class="text-[11.5px] font-semibold px-2 py-1 rounded-full ${t.return_pct > 0 ? 'bg-pos-soft text-pos' : 'bg-neg-soft text-neg'}">${fmtPct(t.return_pct)}</span></td>
          <td>${t.dividends > 0 ? '<span class="text-[11.5px] font-semibold px-2 py-1 rounded-full bg-brand-soft text-brand-dark">' + rp(t.dividends) + '</span>' : '<span class="text-faint">—</span>'}</td>
          <td class="${t.div_yield_pct > 0 ? 'text-brand-dark' : 'text-faint'}">${t.div_yield_pct > 0 ? t.div_yield_pct.toFixed(2) + '%' : '—'}</td>
          <td class="text-faint" title="${dtsTitle}">${dtxt}</td>
          <td class="${t.pnl > 0 ? 'text-pos' : 'text-neg'}">${t.pnl > 0 ? '+' : ''}${rp(t.pnl)}</td></tr>`;
      }).join('');
    } else {
      document.getElementById('txBody').innerHTML = slice.map((t) =>
        `<tr><td class="l">${fmtDate(t.date)}</td><td class="l"><span class="font-bold text-ink">${t.holdings}</span></td><td>${t.n_positions}</td><td>${rp(t.value)}</td></tr>`).join('');
    }
    document.getElementById('pgInfo').textContent =
      `Menampilkan ${slice.length ? (page - 1) * perPage + 1 : 0}–${(page - 1) * perPage + slice.length} dari ${r.length}`;
    const btns = [];
    const mx = 7;
    let s = Math.max(1, page - 3), e = Math.min(pages, s + mx - 1);
    s = Math.max(1, e - mx + 1);
    const pg = (p, label, dis, on) =>
      `<button class="min-w-[34px] h-[34px] px-2.5 rounded-lg border text-[13px] font-semibold ${on ? 'bg-brand text-white border-brand' : 'bg-white border-line text-muted hover:text-brand-dark'} ${dis ? 'opacity-40 cursor-default' : 'cursor-pointer'}" ${dis ? 'disabled' : ''} data-p="${p}">${label}</button>`;
    btns.push(pg(page - 1, '‹', page === 1, false));
    for (let p = s; p <= e; p++) btns.push(pg(p, p, false, p === page));
    btns.push(pg(page + 1, '›', page === pages, false));
    document.getElementById('pgBtns').innerHTML = btns.join('');
    document.querySelectorAll('#pgBtns .pg, #pgBtns button[data-p]').forEach((b) => (b.onclick = () => { page = +b.dataset.p; renderTx(); }));
    document.querySelectorAll('#txHead th[data-k]').forEach((th) => (th.onclick = () => {
      const k = th.dataset.k;
      if (k === '_no') return;
      if (sortK === k) sortDir *= -1;
      else { sortK = k; sortDir = (k === 'exit_date' || k === 'date' || k === 'entry_date') ? -1 : 1; }
      renderTx();
    }));
  }

  document.querySelectorAll('.tabx').forEach((t) => (t.onclick = () => {
    document.querySelectorAll('.tabx').forEach((x) => x.classList.remove('on'));
    t.classList.add('on');
    view = t.dataset.v;
    sortK = view === 'trades' ? 'exit_date' : 'date';
    sortDir = -1; page = 1;
    document.getElementById('search').style.display = view === 'trades' ? '' : 'none';
    renderTx();
  }));
  document.getElementById('search').oninput = (e) => { q = e.target.value.trim(); page = 1; renderTx(); };
  const perPageSel = document.getElementById('perPage');
  if (perPageSel) perPageSel.onchange = (e) => { perPage = +e.target.value || 20; page = 1; renderTx(); };
  renderTx();

  /* ---- methodology notes ---- */
  const NOTES = [
    ['🧭', 'Universe Saham', META.universe_source === 'all'
      ? `Universe = ${META.universe} saham IDX — <b>seluruh saham tercatat</b> di BEI, diperbarui otomatis tiap bulan dari screener TradingView.`
      : META.universe_source === 'liquid_auto'
        ? `Universe = ${META.universe} saham <b>paling likuid</b> IDX (top-N berdasarkan nilai transaksi), <b>dihitung ulang otomatis tiap bulan</b>. Tiap bulan hanya yang turnover &gt; Rp 20 M/hari yang dipilih.`
        : `Universe = ${META.universe} saham <b>likuid</b> IDX (daftar statis terkurasi di <code class="bg-brand-soft text-brand-dark px-1.5 py-0.5 rounded text-xs">config/universe.idx.txt</code>).`],
    ['🧮', 'Data', `Harga harian disesuaikan (total return) untuk ${META.universe} saham IDX plus indeks IHSG (^JKSE), ${META.period}.`],
    ['💰', 'Dividen', `Harga memakai basis <b>total return</b> (dividen diinvestasikan kembali). Tabel transaksi juga menampilkan <b>dividen kas per posisi</b> (tanggal ex-date, Rp, dan yield) sebagai informasi — komponen ini sudah termasuk dalam return. Total dividen kas yang diterima: <b>${rp(ST.total_dividends || 0)}</b>.`],
    ['⚖️', 'Pembanding IHSG', `Indeks IHSG (^JKSE) adalah indeks <b>harga</b> (tanpa dividen). IHSG ${fmtPct(IHSG.cagr)} CAGR sepanjang periode.`],
    ['🎯', 'Pemenang', `Momentum rotasi: Sharpe ${MOM.sharpe}, CAGR ${fmtPct(MOM.cagr)}. Pembanding: Buy &amp; Hold IHSG ${fmtPct(IHSG.cagr)}, low-vol ${fmtPct(S.lowvol.cagr)}.`],
    ['🎲', 'Bias Survivorship', `Universe = saham yang masih ada hari ini. Kontrol "5 saham acak" = ${fmtPct(S.random.cagr)} CAGR. Aturan yang sama pada universe point-in-time (semua saham IDX yang likuid saat itu) menghasilkan ${fmtPct(S.momentum_pit.cagr)} CAGR, MaxDD ${fmtPct(S.momentum_pit.max_dd)}.`],
    ['🛡️', 'Proteksi Risiko', `Tiga lapis proteksi — filter IHSG harian, trailing stop ${fmtN(META.params.stop_loss_pct)}%, dan filter dekat puncak — menjaga Max Drawdown di ${fmtPct(MOM.max_dd)} dengan CAGR ${fmtPct(MOM.cagr)} (Sharpe ${MOM.sharpe}).`],
    ['⏱️', 'Eksekusi', `Sinyal dihitung dari harga close hari t dan dieksekusi pada close t+${META.params.exec_lag_days}, biaya beli ${fmtN(META.params.fee_buy_pct)}% / jual ${fmtN(META.params.fee_sell_pct)}% sudah dihitung. Stop memakai harga close, bukan intraday; gap, ARA/ARB dan slippage nyata tidak dimodelkan.`],
    ['⚠️', 'Peringatan', 'Terkonsentrasi di 5 saham, mengabaikan pajak/slippage/likuiditas riil. Bukan rekomendasi investasi.'],
  ];
  document.getElementById('notes').innerHTML = NOTES.map(([ic, h, p]) => `
    <div class="reveal bg-surface border border-line rounded-2xl shadow-card p-5 flex gap-4">
      <div class="w-9 h-9 shrink-0 rounded-xl grid place-items-center bg-canvas border border-line text-brand">${ic}</div>
      <div><h4 class="text-[14.5px] font-semibold text-ink mb-1">${h}</h4><p class="text-[13.5px] text-muted leading-relaxed">${p}</p></div>
    </div>`).join('');
  const genParts = META.generated.split(' ');
  const genLine = genParts.length > 1 ? fmtDate(genParts[0]) + ' ' + genParts[1] : META.generated;
  document.getElementById('genline').textContent = 'Dibuat ' + genLine + ' · Backtest kuantitatif IDX';

  window.observeReveals();
})();
