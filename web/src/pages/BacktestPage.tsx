import { useEffect } from 'react'
import { useBacktest } from '@/hooks/useBacktest'
import { rp, rpS, fmtPct, num, fmtDate, fmtN } from '@/utils/formatters'
import { RuleSteps, RuleList, SituationsTable } from '@/components/Rules'
import EquityChart from '@/components/charts/EquityChart'
import DrawdownChart from '@/components/charts/DrawdownChart'
import YearlyChart from '@/components/charts/YearlyChart'
import TradesTable from '@/components/tables/TradesTable'

export default function BacktestPage() {
  const { data: result, isLoading, error } = useBacktest()

  useEffect(() => {
    if (error) console.error(error)
  }, [error])

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-center space-y-4">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full border-4 border-brand border-t-transparent animate-spin" />
          <div>
            <p className="text-lg font-medium text-ink">Memuat backtest...</p>
            <p className="text-sm text-muted">Menghitung hasil simulasi</p>
          </div>
        </div>
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <div className="bg-surface border border-neg/30 rounded-2xl p-8 max-w-md w-full text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-neg-soft mb-4">
            <svg className="w-7 h-7 text-neg" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-ink mb-2">Gagal memuat data</h3>
          <p className="text-sm text-muted mb-6">{error.message || 'Belum ada hasil backtest. Jalankan: make backtest'}</p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary"
          >
            Coba lagi
          </button>
        </div>
      </div>
    )
  }

  if (!result)
    return (
      <div className="text-muted flex flex-col items-center justify-center py-12">
        Belum ada data backtest
      </div>
    )

  const { strategies, meta, detail } = result
  const MOM = strategies.momentum
  const IHSG = strategies.ihsg
  const RB = detail.rebalances || []
  const EX = detail.example || {}
  const ST = detail.stats || {}

  // Example: compute DIBELI/DIJUAL/DITAHAN from rebalance holdings around EX.date
  const exDate = EX.date
  // Find the rebalance closest to the example date (RB holds month-start dates,
  // EX holds the actual last trading day), then compare with the previous one.
  const exIdx = RB.reduce<number>((best, r, i) => {
    if (r.date === exDate) return i
    return best
  }, -1)
  const curIdx = exIdx >= 0 ? exIdx : RB.findIndex((r) => r.date.startsWith(exDate.slice(0, 7)))
  const safeCur = curIdx >= 0 ? curIdx : 0
  const curHoldings = new Set(RB[safeCur]?.holdings?.split(', ').filter(Boolean) || [])
  const prevHoldings = new Set(safeCur > 0 ? RB[safeCur - 1]?.holdings?.split(', ').filter(Boolean) || [] : [])
  const bought = [...curHoldings].filter((t) => !prevHoldings.has(t))
  const sold = [...prevHoldings].filter((t) => !curHoldings.has(t))
  const held = [...curHoldings].filter((t) => prevHoldings.has(t))

  return (
    <div className="view block" id="view-backtest">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <header className="pt-10 pb-6 sm:pt-16 sm:pb-8">
          <h1 className="text-ink mb-4 text-3xl leading-tight font-bold tracking-tight sm:text-5xl">
            Momentum Rotasi <span className="text-brand">Top 3 IDX</span>
          </h1>
          <p className="text-muted max-w-3xl text-base sm:text-lg">
            Setiap bulan pilih <b className="text-ink">{meta.params.top_n} saham IDX likuid</b>{' '}
            dengan momentum
            {fmtN(meta.params.lookback / 21)} bulan terbaik yang masih dekat puncak harganya (≥{' '}
            {fmtN(meta.params.near_high_pct)}% dari puncak 252 hari). Selalu di pasar -{' '}
            <b className="text-ink">tanpa filter IHSG</b> - kecuali saat sebuah saham turun{' '}
            <b className="text-ink">{fmtN(meta.params.stop_loss_pct)}% dari puncaknya</b> (trailing
            stop, dicek <b className="text-ink">setiap hari</b>). Dari{' '}
            <b className="text-ink">{meta.universe}</b> saham IDX, {meta.period}.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {[
              ['Periode', meta.period],
              ['Universe', meta.universe + ' saham IDX'],
              ['Modal simulasi', rp(detail.capital ?? 0)],
              [
                'Biaya',
                'Beli ' +
                  fmtN(meta.params.fee_buy_pct) +
                  '% · Jual ' +
                  fmtN(meta.params.fee_sell_pct) +
                  '%',
              ],
            ].map(([k, v]) => (
              <span
                key={k}
                className="text-muted border-line bg-canvas rounded-lg border px-3.5 py-2 text-[13px]"
              >
                {k}: <b className="text-ink">{v}</b>
              </span>
            ))}
          </div>
        </header>

        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            {
              ic: '▲',
              lbl: 'CAGR',
              v: MOM.cagr ?? 0,
              cls: 'text-pos',
              suf: '%',
              sub: `IHSG ${fmtPct(IHSG.cagr)} · +${(MOM.cagr - IHSG.cagr).toFixed(1)} pp/tahun`,
            },
            {
              ic: '₨',
              lbl: 'Rp 1 menjadi',
              v: MOM.final ?? 0,
              cls: 'text-pos',
              suf: '×',
              sub: `IHSG ${IHSG.final.toFixed(2)}× · dalam ~11 tahun`,
            },
            {
              ic: '◆',
              lbl: 'Sharpe Ratio',
              v: MOM.sharpe ?? 0,
              cls: 'text-brand-dark',
              suf: '',
              sub: `Return per unit risiko · IHSG ${IHSG.sharpe}`,
            },
            {
              ic: '▼',
              lbl: 'Max Drawdown',
              v: MOM.max_dd ?? 0,
              cls: 'text-neg',
              suf: '%',
              sub: `IHSG ${fmtPct(IHSG.max_dd)}`,
            },
          ].map((k, i) => (
            <div
              key={i}
              className="bg-surface border-line shadow-card rounded-2xl border p-5"
              style={{ transitionDelay: `${i * 70}ms` }}
            >
              <div className="text-muted mb-2.5 flex items-center gap-2 text-xs font-medium">
                <span className="bg-canvas border-line text-brand grid h-7 w-7 place-items-center rounded-lg border">
                  {k.ic}
                </span>
                {k.lbl}
              </div>
              <div className={`text-2xl font-bold tracking-tight sm:text-3xl ${k.cls}`}>
                {k.v}
                {k.suf}
              </div>
              <div className="text-faint mt-2 text-xs">{k.sub}</div>
            </div>
          ))}
        </div>

        <section className="py-4 sm:py-6">
          <div className="mb-6">
            <span className="text-brand-dark mb-3 block text-xs font-semibold tracking-widest uppercase">
              Mekanisme &amp; Jadwal
            </span>
            <h2 className="text-ink mb-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Kapan Scan, Kapan Beli, Kapan Jual?
            </h2>
            <p className="text-muted max-w-3xl">
              Pemilihan saham {meta.params.top_n} saham IDX likuid dengan momentum{' '}
              {fmtN(meta.params.lookback / 21)} bulan terbaik yang masih dekat puncak harganya (≥{' '}
              {fmtN(meta.params.near_high_pct)}% dari puncak 252 hari). Selalu di pasar - tanpa
              filter IHSG - kecuali saat sebuah saham turun {fmtN(meta.params.stop_loss_pct)}% dari
              puncaknya (trailing stop, dicek setiap hari). Dari {meta.universe} saham IDX,{' '}
              {meta.period}.
            </p>
          </div>
          <div className="bg-brand-soft border-brand/30 flex items-start gap-4 rounded-2xl border p-6">
            <div className="text-3xl leading-none">📅</div>
            <div>
              <div className="text-brand-dark text-xl font-bold">
                Scan setelah bursa tutup, eksekusi di hari bursa berikutnya.
              </div>
              <p className="text-muted mt-2">
                Scan butuh <b className="text-ink">harga penutupan</b>, yang baru final setelah sesi
                pra-penutupan (~16:00 WIB). Urutannya: scan sesaat setelah tutup (16:00–16:15 WIB),
                lalu pasang order limit di hari bursa berikutnya. Di hari bursa terakhir tiap bulan
                portofolio dipilih ulang; di hari lain hanya ada aksi proteksi (jual saham yang kena
                trailing stop {fmtN(meta.params.stop_loss_pct)}%) atau tidak ada aksi sama sekali.
                Total selama periode: {RB.length} kali rebalance.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:gap-5 lg:grid-cols-[1.15fr_1fr]">
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <h3 className="text-ink mb-1 text-lg font-semibold">Siklus Bulanan</h3>
              <p className="text-muted mb-5 text-sm">Urutan kejadian di sekitar hari rebalance</p>
              <div className="space-y-5">
                {[
                  [
                    '1',
                    'Hari bursa terakhir bulan · sepanjang hari',
                    'Posisi lama masih dipegang',
                    'Tidak ada aksi di hari ini kecuali proteksi dari scan kemarin (trailing stop / IHSG lemah) bila ada.',
                  ],
                  [
                    '2',
                    '~15:50–16:00 WIB (pra-penutupan)',
                    'Harga penutupan terbentuk',
                    'Order masuk lewat pra-penutupan; harga close final ditetapkan di akhir sesi ini - belum bisa dipakai scan.',
                  ],
                  [
                    '3',
                    '~16:00–16:15 WIB (setelah tutup)',
                    'SCAN + KEPUTUSAN',
                    'Baru sekarang harga close diketahui. Sistem menghitung momentum, menyaring saham likuid yang dekat puncak, lalu menyusun target baru + level stop tiap saham.',
                  ],
                  [
                    '4',
                    'Hari bursa berikutnya (awal bulan)',
                    'EKSEKUSI beli &amp; jual',
                    `Pasang order limit di hari bursa berikutnya. Yang keluar dari Top ${meta.params.top_n} dijual, yang baru masuk dibeli, yang tetap ditahan disesuaikan ke ${fmtN(100 / meta.params.top_n)}% bila selisihnya &gt; 20%. Jual dulu, baru beli.`,
                  ],
                  [
                    '5',
                    'Setiap hari bursa · scan setelah tutup',
                    'PROTEKSI HARIAN - tahan atau keluar',
                    `Tiap hari dicek satu hal: apakah ada saham yang close-nya turun ${fmtN(meta.params.stop_loss_pct)}% dari puncak sejak rebalance → jual besok, slot jadi kas. Tidak ada filter IHSG - posisi lain dipertahankan. Bila tidak ada → tidak ada aksi, tahan sampai rebalance berikutnya.`,
                  ],
                ].map(([n, jam, judul, isi]) => (
                  <div key={n} className="flex gap-4">
                    <div className="bg-canvas border-line text-brand grid h-11 w-11 shrink-0 place-items-center rounded-xl border font-bold">
                      {n}
                    </div>
                    <div>
                      <div className="text-brand-dark mb-1 text-xs font-semibold">{jam}</div>
                      <h4 className="text-ink text-[15px] font-semibold">{judul}</h4>
                      <p className="text-muted text-sm">{isi}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <h3 className="text-ink mb-1 text-lg font-semibold">Jam Bursa IDX (WIB / UTC+7)</h3>
              <p className="text-muted mb-4 text-sm">Referensi waktu eksekusi</p>
              <div className="grid grid-cols-[1.25fr_1fr_1fr] gap-x-3 text-xs sm:text-sm">
                <div className="text-faint border-line border-b pb-2 text-[11px] font-semibold tracking-wide uppercase">
                  Sesi
                </div>
                <div className="text-faint border-line border-b pb-2 text-[11px] font-semibold tracking-wide uppercase">
                  Senin–Kamis
                </div>
                <div className="text-faint border-line border-b pb-2 text-[11px] font-semibold tracking-wide uppercase">
                  Jumat
                </div>
                <div className="border-line/70 border-b py-2.5">Sesi 1</div>
                <div className="border-line/70 border-b py-2.5">09:00 – 12:00</div>
                <div className="border-line/70 border-b py-2.5">09:00 – 11:30</div>
                <div className="border-line/70 border-b py-2.5">Sesi 2</div>
                <div className="border-line/70 border-b py-2.5">13:30 – 15:50</div>
                <div className="border-line/70 border-b py-2.5">14:00 – 15:50</div>
                <div className="border-line/70 text-brand-dark border-b py-2.5 font-semibold">
                  Pra-penutupan
                </div>
                <div className="border-line/70 text-brand-dark border-b py-2.5 font-semibold">
                  15:50 – 16:00
                </div>
                <div className="border-line/70 text-brand-dark border-b py-2.5 font-semibold">
                  15:50 – 16:00
                </div>
                <div className="text-brand-dark py-2.5 font-semibold">Post-trading</div>
                <div className="text-brand-dark py-2.5 font-semibold">16:00 – 16:15</div>
                <div className="text-brand-dark py-2.5 font-semibold">16:00 – 16:15</div>
              </div>
              <p className="text-faint mt-3 text-xs leading-relaxed">
                Harga penutupan ditetapkan di akhir pra-penutupan (~16:00 WIB). Scan dilakukan di
                jendela post-trading, eksekusi di hari bursa berikutnya.
              </p>
              <p className="text-faint mt-2 text-xs leading-relaxed">
                <b className="text-muted">Jenis order:</b> rekomendasinya{' '}
                <b className="text-muted">limit order</b> (standar IDX) di sekitar harga acuan.
                Market order berisiko slippage &amp; tunduk ARA/ARB.
              </p>
            </div>
          </div>
        </section>

        <section className="py-4 sm:py-6">
          <div className="mb-6">
            <span className="text-brand-dark mb-3 block text-xs font-semibold tracking-widest uppercase">
              Cara Sinyal Terbentuk
            </span>
            <h2 className="text-ink mb-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Dari Harga ke Keputusan Beli / Jual
            </h2>
            <p className="text-muted max-w-3xl">
              Lima langkah. Langkah 1–4 dikerjakan tiap hari bursa terakhir bulan; trailing stop
              dicek setiap hari. Semua teks di bawah (dan di Dashboard Live &amp; Telegram) berasal
              dari aturan yang sama dengan yang dijalankan backtest.
            </p>
          </div>
          <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
            <RuleSteps steps={meta.rules.steps} />
          </div>
          <div className="mt-5 grid gap-4 sm:gap-5 lg:grid-cols-2">
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <h3 className="text-ink mb-1 text-lg font-semibold">Aturan Lengkap</h3>
              <p className="text-muted mb-4 text-sm">Semua parameter yang berlaku</p>
              <RuleList rules={meta.rules.rules} />
            </div>
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <h3 className="text-ink mb-1 text-lg font-semibold">Situasi → Aksi</h3>
              <p className="text-muted mb-4 text-sm">
                Panduan cepat: apa yang dilakukan di sekuritas
              </p>
              <SituationsTable sits={meta.rules.situations} />
            </div>
          </div>

          <div className="bg-surface border-line shadow-card mt-5 rounded-2xl border p-4 sm:p-6">
            <h3 className="text-ink mb-1 text-lg font-semibold">Contoh Nyata Satu Rebalance</h3>
            <p className="text-muted mb-4 text-sm">
              Hari rebalance: {EX.weekday}, {fmtDate(EX.date)} · universe {EX.universe_size} saham (
              {EX.eligible} lolos filter likuiditas &amp; dekat puncak)
            </p>
            <div className="bg-canvas border-line mb-4 flex items-center gap-4 rounded-xl border p-4">
              <div
                className={`rounded-xl px-3.5 py-2 text-[15px] font-bold whitespace-nowrap ${EX.in_market ? 'bg-pos-soft text-pos border-pos/30 border' : 'bg-neg-soft text-neg border-neg/30 border'}`}
              >
                {EX.in_market ? '✓ BOLEH MASUK PASAR' : '✗ PINDAH KE KAS'}
              </div>
              <p className="text-muted text-sm">
                {EX.trend_filter ? (
                  <>
                    <b className="text-ink">Filter tren:</b> {EX.benchmark_name} ={' '}
                    <b className="text-ink">{num(EX.level)}</b> vs rata-rata {EX.trend_filter} hari
                    = <b className="text-ink">{num(EX.sma)}</b>. Indeks{' '}
                    {EX.in_market ? 'DI ATAS' : 'DI BAWAH'} rata-rata →{' '}
                    {EX.in_market ? 'boleh membeli saham' : 'pindah 100% ke kas'}.
                  </>
                ) : (
                  <>
                    <b className="text-ink">Tanpa filter tren:</b> strategi selalu di pasar.{' '}
                    {EX.benchmark_name} = <b className="text-ink">{num(EX.level)}</b> (SMA200{' '}
                    {num(EX.sma200)} hanya referensi).
                  </>
                )}
              </p>
            </div>
            <div className="tbl-scroll">
              <table className="dtable min-w-[620px]">
                <thead>
                  <tr>
                    <th className="c">#</th>
                    <th className="l">Saham</th>
                    <th>Momentum 6 bln</th>
                    <th>Harga close</th>
                    <th>Keputusan</th>
                  </tr>
                </thead>
                <tbody>
                  {EX.candidates?.map((c: any) => (
                    <tr key={c.ticker} className={c.selected ? 'sel' : ''}>
                      <td className="c text-faint">{c.rank}</td>
                      <td className="l">
                        <span className="text-ink font-bold">{c.ticker}</span>
                        <span className="text-faint block text-[11px]">{c.name}</span>
                      </td>
                      <td className={c.mom_pct >= 0 ? 'text-pos' : 'text-neg'}>
                        {c.mom_pct > 0 ? '+' : ''}
                        {c.mom_pct.toFixed(1)}%
                      </td>
                      <td>{rp(c.price)}</td>
                      <td>
                        {c.selected ? (
                          <span className="bg-pos-soft text-pos rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap">
                            BELI · Top {meta.params.top_n}
                          </span>
                        ) : (
                          <span className="bg-canvas text-faint rounded-full px-2.5 py-1 text-[11.5px] font-semibold">
                            lewati
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              {(
                [
                  ['text-pos', 'DIBELI', bought],
                  ['text-neg', 'DIJUAL', sold],
                  ['text-brand-dark', 'DITAHAN', held],
                ] as const
              ).map(([c, l, arr]) => (
                <div
                  key={l}
                  className="bg-canvas border-line min-w-[160px] flex-1 rounded-xl border p-3.5"
                >
                  <b className="text-faint mb-1 block text-[11.5px] tracking-wide uppercase">{l}</b>
                  <div className={`font-semibold ${c}`}>{arr.length ? arr.join(', ') : '\u00A0'}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-4 sm:py-6">
          <div className="mb-6">
            <span className="text-brand-dark mb-3 block text-xs font-semibold tracking-widest uppercase">
              Performa
            </span>
            <h2 className="text-ink mb-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Pertumbuhan Modal vs IHSG
            </h2>
            <p className="text-muted max-w-3xl">
              Rp 1 → berapa kali lipat. Biaya IDX (beli 0,15% · jual 0,25%) sudah dihitung.
            </p>
          </div>
          <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
            <div className="mb-4">
              <div className="text-ink text-lg font-semibold">Kurva Ekuitas Kumulatif</div>
              <div className="text-muted mt-0.5 text-sm">
                Skala logaritmik · puncak {Math.max(...MOM.equity.map((p: any) => p[1])).toFixed(1)}
                ×
              </div>
            </div>
            <div className="relative h-[280px] sm:h-[420px]">
              <EquityChart mom={MOM} ihsg={IHSG} />
            </div>
          </div>
        </section>

        <section className="py-4 sm:py-6">
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <div className="text-ink mb-1 text-lg font-semibold">Penurunan (Drawdown)</div>
              <div className="text-muted mt-0.5 mb-4 text-sm">Terdalam {fmtPct(MOM.max_dd, 1)}</div>
              <div className="relative h-[220px] sm:h-[290px]">
                <DrawdownChart mom={MOM} ihsg={IHSG} />
              </div>
            </div>
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <div className="text-ink mb-1 text-lg font-semibold">Return per Tahun</div>
              <div className="text-muted mt-0.5 mb-4 text-sm">Momentum vs IHSG</div>
              <div className="relative h-[220px] sm:h-[290px]">
                <YearlyChart mom={MOM} ihsg={IHSG} />
              </div>
            </div>
          </div>
        </section>

        <section className="py-4 sm:py-6">
          <div className="mb-6">
            <span className="text-brand-dark mb-3 block text-xs font-semibold tracking-widest uppercase">
              Statistik Transaksi
            </span>
            <h2 className="text-ink mb-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Hasil Simulasi Rp 100 Juta
            </h2>
            <p className="text-muted max-w-3xl">Simulasi tingkat saham (per lot 100 lembar).</p>
          </div>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <h3 className="text-ink mb-1 text-lg font-semibold">Ringkasan</h3>
              <p className="text-muted mb-4 text-sm">Dari modal awal Rp 100 juta</p>
              <div className="grid grid-cols-2 gap-3.5">
                {[
                  ['Modal awal', rp(ST.capital ?? 0), 'text-ink'],
                  ['Nilai akhir', rpS(ST.final_value ?? 0), 'text-pos'],
                  ['Total transaksi', String(ST.total_trades ?? 0), 'text-ink'],
                  ['Rata-rata holding', (ST.avg_months ?? 0) + ' bulan', 'text-ink'],
                  ['Total profit', rpS(ST.total_pnl ?? 0), 'text-pos'],
                  ['Win rate', (ST.win_rate ?? 0) + '%', 'text-brand-dark'],
                ].map(([k, v, cls]) => (
                  <div key={k} className="bg-canvas border-line rounded-xl border p-4">
                    <div className="text-muted mb-1.5 text-xs">{k}</div>
                    <div className={`text-xl font-bold tracking-tight ${cls}`}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-surface border-line shadow-card rounded-2xl border p-4 sm:p-6">
              <h3 className="text-ink mb-1 text-lg font-semibold">Ekspektasi &amp; Dividen</h3>
              <p className="text-muted mb-4 text-sm">Menang vs kalah &amp; dividen kas</p>
              <div className="grid grid-cols-2 gap-3.5">
                {[
                  ['Rata-rata menang', fmtPct(ST.avg_win_pct ?? 0), 'text-pos'],
                  ['Rata-rata kalah', fmtPct(ST.avg_loss_pct ?? 0), 'text-neg'],
                  ['Total dividen kas', rpS(ST.total_dividends ?? 0), 'text-brand-dark'],
                  ['Avg yield dividen', (ST.avg_div_yield_pct ?? 0) + '%', 'text-brand-dark'],
                  ['Terbaik', ST.best?.ticker + ' ' + fmtPct(ST.best?.return_pct ?? 0, 0), 'text-pos'],
                  ['Terburuk', ST.worst?.ticker + ' ' + fmtPct(ST.worst?.return_pct ?? 0, 0), 'text-neg'],
                ].map(([k, v, cls]) => (
                  <div key={k} className="bg-canvas border-line rounded-xl border p-4">
                    <div className="text-muted mb-1.5 text-xs">{k}</div>
                    <div className={`text-[17px] font-bold tracking-tight ${cls}`}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="py-4 sm:py-6">
          <div className="mb-6">
            <span className="text-brand-dark mb-3 block text-xs font-semibold tracking-widest uppercase">
              Riwayat Transaksi
            </span>
            <h2 className="text-ink mb-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Tabel Lengkap Semua Transaksi
            </h2>
            <p className="text-muted max-w-3xl">
              Setiap baris = satu posisi (dibeli sampai dijual). Kolom{' '}
              <b className="text-ink">Dividen</b> = dividen kas yang diterima selama holding
              (tanggal ex-date, Rp, yield). Harga basis total return.
            </p>
          </div>
          <div className="bg-surface border-line shadow-card rounded-2xl border p-2">
            <TradesTable trades={detail.trades || []} rebalances={RB} />
          </div>
        </section>

        <section className="py-4 sm:py-6">
          <div className="mb-6">
            <span className="text-brand-dark mb-3 block text-xs font-semibold tracking-widest uppercase">
              Transparansi
            </span>
            <h2 className="text-ink text-2xl font-semibold tracking-tight sm:text-3xl">
              Metodologi &amp; Catatan Penting
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {[
              [
                '🧭',
                'Universe Saham',
                `Universe = ${meta.universe} saham IDX. Sumber: ${meta.universe_source === 'liquid_auto' ? 'paling likuid (auto tiap bulan)' : meta.universe_source === 'all' ? 'seluruh saham tercatat' : 'likuid statis'}.`,
              ],
              [
                '🧮',
                'Data',
                `Harga harian disesuaikan (total return) untuk ${meta.universe} saham IDX plus indeks IHSG (^JKSE), ${meta.period}.`,
              ],
              [
                '💰',
                'Dividen',
                `Harga memakai basis total return. Tabel transaksi menampilkan dividen kas per posisi sebagai informasi - komponen ini sudah termasuk dalam return. Total dividen kas yang diterima: ${rp(ST.total_dividends ?? 0)}.`,
              ],
              [
                '⚖️',
                'Pembanding IHSG',
                `Indeks IHSG (^JKSE) adalah indeks harga (tanpa dividen). IHSG ${fmtPct(IHSG.cagr)} CAGR sepanjang periode.`,
              ],
              [
                '🎯',
                'Hasil',
                `Momentum rotasi Top ${meta.params.top_n}: Sharpe ${MOM.sharpe}, CAGR ${fmtPct(MOM.cagr)}, MaxDD ${fmtPct(MOM.max_dd)}. Pembanding: Buy &amp; Hold IHSG ${fmtPct(IHSG.cagr)} CAGR.`,
              ],
              [
                '🎲',
                'Bias Survivorship',
                `Universe = saham yang masih ada hari ini. Aturan sama pada universe point-in-time menghasilkan ${fmtPct(strategies.momentum_pit?.cagr ?? 0)} CAGR, MaxDD ${fmtPct(strategies.momentum_pit?.max_dd ?? 0)}.`,
              ],
              [
                '🛡️',
                'Proteksi Risiko',
                `Dua lapis proteksi - trailing stop ${fmtN(meta.params.stop_loss_pct)}% harian dan filter dekat puncak (≥${fmtN(meta.params.near_high_pct)}% dari puncak 252 hari). Tanpa filter IHSG: portofolio selalu di pasar, sehingga Max Drawdown ${fmtPct(MOM.max_dd)} dengan CAGR ${fmtPct(MOM.cagr)} (Sharpe ${MOM.sharpe}).`,
              ],
              [
                '⏱️',
                'Eksekusi',
                `Sinyal dihitung dari harga close hari t dan dieksekusi pada close t+${meta.params.exec_lag_days}, biaya beli ${fmtN(meta.params.fee_buy_pct)}% / jual ${fmtN(meta.params.fee_sell_pct)}% sudah dihitung. Stop memakai harga close, bukan intraday; gap, ARA/ARB dan slippage nyata tidak dimodelkan.`,
              ],
              [
                '⚠️',
                'Peringatan',
                `Terkonsentrasi di ${meta.params.top_n} saham, mengabaikan pajak/slippage/likuiditas riil. Bukan rekomendasi investasi.`,
              ],
            ].map(([ic, h, p]) => (
              <div
                key={h}
                className="bg-surface border-line shadow-card flex gap-4 rounded-2xl border p-5"
              >
                <div className="bg-canvas border-line text-brand grid h-9 w-9 shrink-0 place-items-center rounded-xl border">
                  {ic}
                </div>
                <div>
                  <h4 className="text-ink mb-1 text-[14.5px] font-semibold">{h}</h4>
                  <p className="text-muted text-[13.5px] leading-relaxed">{p}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer className="border-line mt-5 border-t py-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-ink flex items-center gap-3 font-semibold">
              <span className="bg-brand grid h-7 w-7 place-items-center rounded-lg">
                <span className="h-3 w-3 rounded-[3px] bg-white"></span>
              </span>
              IDX Quant Lab
            </div>
            <p className="text-faint max-w-3xl text-xs leading-relaxed">
              <b className="text-muted">Disclaimer:</b> Hasil backtest untuk edukasi, bukan
              rekomendasi investasi. Kinerja masa lalu tidak menjamin masa depan. Simulasi
              mengandung bias (terutama survivorship) dan mengabaikan pajak, slippage, likuiditas
              riil.
            </p>
          </div>
        </footer>
      </div>
    </div>
  )
}
