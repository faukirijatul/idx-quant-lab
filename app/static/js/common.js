/* Shared helpers + tab switching. */
const rp = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const rpS = (n) => {
  const a = Math.abs(n);
  if (a >= 1e9) return 'Rp ' + (n / 1e9).toFixed(2) + ' M';
  if (a >= 1e6) return 'Rp ' + (n / 1e6).toFixed(1) + ' jt';
  return rp(n);
};
const fmtPct = (v, d = 2) => (v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(d) + '%');
const num = (n) => Math.round(n).toLocaleString('id-ID');

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
               'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const fmtDate = (s) => {
  if (!s) return '—';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s;
  const [, y, mo, d] = m;
  return `${+d} ${BULAN[+mo - 1]} ${y}`;
};

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('opacity-100');
  t.classList.remove('opacity-0');
  clearTimeout(t._h);
  t._h = setTimeout(() => {
    t.classList.remove('opacity-100');
    t.classList.add('opacity-0');
  }, 2400);
}

async function api(path, body) {
  const opt = body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : {};
  const r = await fetch(path, opt);
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

/* --- rules rendering (shared by Backtest, Live; wording comes from the server) --- */
const fmtN = (x) => String(+(+x).toFixed(2)).replace('.', ',');

/* Fill <span data-p="key"> placeholders from strategy params so static copy never drifts. */
function fillParams(P) {
  const d = { ...P, weight_pct: 100 / P.top_n, keep_pct: 100 - P.stop_loss_pct, months: Math.round(P.lookback / 21) };
  document.querySelectorAll('[data-p]').forEach((el) => {
    if (d[el.dataset.p] != null) el.textContent = fmtN(d[el.dataset.p]);
  });
}

function renderRuleSteps(el, steps) {
  el.innerHTML = steps.map((s, i) => `
    <div class="flex gap-4 p-4 rounded-xl bg-canvas border border-line">
      <span class="w-8 h-8 shrink-0 rounded-lg grid place-items-center font-bold text-brand-dark bg-brand-soft border border-brand/25">${i + 1}</span>
      <p class="text-sm text-muted"><b class="text-ink">${s.title}.</b> ${s.text}</p>
    </div>`).join('');
}

function renderRuleList(el, rules) {
  el.innerHTML = rules.map((r) => `
    <div class="flex gap-4 p-4 rounded-xl bg-canvas border border-line">
      <div class="w-9 h-9 shrink-0 rounded-xl grid place-items-center bg-surface border border-line">${r.icon}</div>
      <div><h4 class="text-[14.5px] font-semibold text-ink mb-1">${r.title}</h4><p class="text-[13.5px] text-muted leading-relaxed">${r.text}</p></div>
    </div>`).join('');
}

function renderSituations(el, sits) {
  const tone = { buy: 'bg-pos-soft text-pos', sell: 'bg-neg-soft text-neg', hold: 'bg-brand-soft text-brand-dark' };
  const tag = { buy: 'BELI', sell: 'JUAL', hold: 'TAHAN' };
  el.innerHTML = '<thead><tr class="text-[11px] uppercase tracking-wide text-faint"><th class="py-2.5 px-3 text-left font-semibold w-[44%]">Jika…</th><th class="py-2.5 px-3 text-left font-semibold">Maka</th></tr></thead><tbody>' +
    sits.map((s) => `<tr class="border-b border-line/70 align-top">
      <td class="py-3 px-3 text-left text-ink">${s.when}</td>
      <td class="py-3 px-3 text-left text-muted"><span class="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full mr-2 ${tone[s.tone]}">${tag[s.tone]}</span>${s.action}</td></tr>`).join('') + '</tbody>';
}

/* --- tabs --- */
function showView(view) {
  const target = document.getElementById('view-' + view);
  if (!target) return;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('block'));
  document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
  target.classList.remove('hidden');
  target.classList.add('block');
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  document.getElementById('navinfo').textContent =
    view === 'live' ? 'Live · semi-manual' : 'Backtest 2015–2026';
  if (view === 'live' && !window.__liveLoaded) {
    window.__liveLoaded = true;
    if (window.loadLive) window.loadLive();
  }
  window.scrollTo(0, 0);
}

document.querySelectorAll('.tab').forEach((b) => {
  b.onclick = () => showView(b.dataset.view);
});

/* Open the tab marked active in the markup (Live in prod, Backtest locally). */
document.addEventListener('DOMContentLoaded', () => {
  const active = document.querySelector('.tab.on');
  if (active) showView(active.dataset.view);
});

/* Reveal-on-scroll */
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (e.isIntersecting) {
      e.target.classList.add('in');
      e.target.querySelectorAll?.('[data-count]').forEach((el) => {
        if (!el.dataset.done) { el.dataset.done = 1; window.animateCount?.(el); }
      });
    }
  }),
  { threshold: 0.12 }
);
function observeReveals() {
  document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
  document.querySelectorAll('[data-count]').forEach((el) => {
    if (el.getBoundingClientRect().top < window.innerHeight) {
      el.dataset.done = 1;
      window.animateCount?.(el);
    }
  });
}
window.observeReveals = observeReveals;

window.animateCount = function (el) {
  const target = parseFloat(el.dataset.count);
  const suf = el.dataset.suf || '';
  const dec = Math.abs(target) < 100 && target !== Math.round(target) ? 2 : 0;
  const t0 = performance.now();
  (function step(now) {
    const p = Math.min(1, (now - t0) / 1100);
    const e = 1 - Math.pow(1 - p, 3);
    const v = target * e;
    el.textContent = (target > 0 ? '+' : '') + v.toFixed(dec) + suf;
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = (target > 0 ? '+' : '') + target.toFixed(dec) + suf;
  })(t0);
};
