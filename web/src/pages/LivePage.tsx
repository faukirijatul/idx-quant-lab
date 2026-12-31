import { useCallback, useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import RadixSelect from '@/components/ui/Select'
import Spinner from '@/components/ui/Spinner'
/* eslint-disable react-hooks/set-state-in-effect -- seeding editable form fields from query data on load is intentional */
import {
  useLiveState,
  useLiveHistory,
  useConfig,
  useHoldings,
  useBuyHolding,
  useSellHolding,
  useTelegramTest,
} from '@/hooks/useLive'
import { useToast } from '@/lib/toast'
import { rp, fmtPct, fmtDate, fmtN, num } from '@/utils/formatters'
import { RuleList, SituationsTable } from '@/components/Rules'
import ScanLogger from '@/components/ScanLogger'
import { apiPost } from '@/lib/api'
import type { LiveState } from '@/types'

const DEFAULT_FEE_BUY_PCT = 0.1513
const DEFAULT_FEE_SELL_PCT = 0.2513

interface SellTarget {
  ticker: string
  name: string
  maxLots: number
  avgCost: number
  marketPrice: number
}

export default function LivePage() {
  const { state, isLoading, error, refetch } = useLiveState()
  const { updateConfig: updateConfigMut, isUpdating: isSavingCapital } = useConfig()
  const { updateHoldings: updateHoldingsMut, isSaving: isSavingHoldings } = useHoldings()
  const { buyHolding, isBuying } = useBuyHolding()
  const { sellHolding, isSelling } = useSellHolding()
  const { test: testTelegram, isTesting } = useTelegramTest()
  const { show } = useToast()

  const [capital, setCapital] = useState('')
  const [holdings, setHoldings] = useState<Record<string, { lots: number; avg_cost: number }>>({})
  const [saveStatus, setSaveStatus] = useState('')
  const [tgTestType, setTgTestType] = useState('result')
  const [scanId, setScanId] = useState<string | null>(null)
  const [scanLoading, setScanLoading] = useState(false)
  const [retrying, setRetrying] = useState(false)

  // Buy modal state
  const [buyModalOpen, setBuyModalOpen] = useState(false)
  const [buyTk, setBuyTk] = useState('')
  const [buyLots, setBuyLots] = useState('')
  const [buyPrice, setBuyPrice] = useState('')
  const [buyFeePct, setBuyFeePct] = useState(String(DEFAULT_FEE_BUY_PCT))

  // Sell modal state
  const [sellTarget, setSellTarget] = useState<SellTarget | null>(null)
  const [sellLots, setSellLots] = useState('')
  const [sellPrice, setSellPrice] = useState('')
  const [sellFeePct, setSellFeePct] = useState(String(DEFAULT_FEE_SELL_PCT))

  const { data: historyData } = useLiveHistory()
  const s = state as LiveState | undefined

  const defaultFeeBuy = s?.config?.fee_buy_pct ?? DEFAULT_FEE_BUY_PCT
  const defaultFeeSell = s?.config?.fee_sell_pct ?? DEFAULT_FEE_SELL_PCT

  const handleScan = useCallback(async () => {
    setScanLoading(true)
    setScanId(null)
    try {
      const res = await apiPost<{ scan_id: string }>('/api/live/scan', {})
      setScanId(res.scan_id)
    } catch (e: any) {
      show('Gagal memulai scan: ' + e.message, 'error')
      setScanLoading(false)
    }
  }, [show])

  const handleScanDone = useCallback(() => {
    setScanLoading(false)
    refetch()
  }, [refetch])

  // Seed editable form fields from server data whenever the signal reloads.
  /* eslint-disable-next-line react-hooks/set-state-in-effect */
  useEffect(() => {
    if (s) {
      setCapital(String(s.capital ?? ''))
      const h: Record<string, { lots: number; avg_cost: number }> = {}
      for (const row of s.holdings || []) h[row.ticker] = { lots: row.lots, avg_cost: row.avg_cost }
      setHoldings(h)
    }
  }, [s])

  const handleCapitalChange = (e: ChangeEvent<HTMLInputElement>) => setCapital(e.target.value)

  const handleSaveCapital = async () => {
    const val = Number(capital)
    if (!val || val <= 0) {
      show('Modal tidak valid', 'error')
      return
    }
    try {
      await updateConfigMut({ capital: val })
      show('Pengaturan disimpan')
    } catch (e: any) {
      show('Gagal: ' + e.message, 'error')
    }
  }

  const handleSaveHoldings = async () => {
    const h: Record<string, { lots: number; avg_cost: number }> = {}
    for (const [tk, v] of Object.entries(holdings)) {
      if (v.lots > 0 || v.avg_cost > 0) h[tk] = { lots: v.lots, avg_cost: v.avg_cost }
    }
    try {
      await updateHoldingsMut({ holdings: h })
      setSaveStatus('Terakhir disimpan ' + fmtDate(s?.as_of))
      show('Posisi disimpan')
    } catch (e: any) {
      show('Gagal menyimpan posisi: ' + e.message, 'error')
      setSaveStatus('')
    }
  }

  const openBuyModal = () => {
    setBuyTk('')
    setBuyLots('')
    setBuyPrice('')
    setBuyFeePct(String(defaultFeeBuy))
    setBuyModalOpen(true)
  }

  const handleSubmitBuy = async () => {
    const tk = buyTk.trim().toUpperCase()
    const lots = Math.floor(Number(buyLots) || 0)
    const price = Number(buyPrice) || 0
    const feePct = Number(buyFeePct)
    if (!tk || lots <= 0 || price <= 0 || Number.isNaN(feePct) || feePct < 0) {
      show('Isi kode saham, lot, harga beli, dan fee (%) yang valid', 'error')
      return
    }
    try {
      const updated = await buyHolding({ ticker: tk, lots, price, fee_pct: feePct })
      const lt = updated.last_trade
      setBuyModalOpen(false)
      setSaveStatus('Terakhir beli ' + tk + ' (' + lots + ' lot)')
      show(
        lt
          ? `Beli ${tk} ${lots} lot @ ${rp(price)} (fee ${rp(lt.fee)})`
          : `Beli ${tk} berhasil`,
      )
    } catch (e: any) {
      show('Gagal membeli posisi: ' + e.message, 'error')
    }
  }

  const openSellModal = (row: SellTarget) => {
    setSellTarget(row)
    setSellLots(String(row.maxLots))
    setSellPrice(String(row.marketPrice || row.avgCost || ''))
    setSellFeePct(String(defaultFeeSell))
  }

  const handleSubmitSell = async () => {
    if (!sellTarget) return
    const lots = Math.floor(Number(sellLots) || 0)
    const price = Number(sellPrice) || 0
    const feePct = Number(sellFeePct)
    if (lots <= 0 || lots > sellTarget.maxLots || price <= 0 || Number.isNaN(feePct) || feePct < 0) {
      show('Isi jumlah lot (maks ' + sellTarget.maxLots + '), harga jual, dan fee (%) yang valid', 'error')
      return
    }
    try {
      const updated = await sellHolding({ ticker: sellTarget.ticker, lots, price, fee_pct: feePct })
      const lt = updated.last_trade
      const pnl = lt?.realized_pnl ?? 0
      setSellTarget(null)
      setSaveStatus(
        `Terakhir jual ${sellTarget.ticker} (${lots} lot · ${pnl >= 0 ? '+' : ''}${rp(pnl)})`,
      )
      show(
        `Jual ${sellTarget.ticker} ${lots} lot · P&L ${pnl >= 0 ? '+' : ''}${rp(pnl)} · Modal ${rp(updated.capital)}`,
      )
    } catch (e: any) {
      show('Gagal menjual posisi: ' + e.message, 'error')
    }
  }

  const handleTelegramTest = async () => {
    try {
      await testTelegram({ type: tgTestType })
      show('Pesan tes ' + tgTestType + ' terkirim')
    } catch (e: any) {
      show('Gagal: ' + e.message, 'error')
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-center space-y-4">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full border-4 border-brand border-t-transparent animate-spin" />
          <div>
            <p className="text-lg font-medium text-ink">Memuat dashboard...</p>
            <p className="text-sm text-muted">Mengambil data sinyal &amp; posisi</p>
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
          <p className="text-sm text-muted mb-6">{error.message}</p>
          <button
            onClick={() => {
              setRetrying(true)
              window.location.reload()
            }}
            disabled={retrying}
            className="btn-primary inline-flex items-center gap-2"
          >
            {retrying ? (
              <>
                <Spinner />
                Memuat ulang...
              </>
            ) : (
              'Coba lagi'
            )}
          </button>
        </div>
      </div>
    )
  }

  const st = s as any

  const statusClass =
    st?.status === 'INVESTED'
      ? 'bg-pos-soft text-pos border border-pos/30'
      : 'bg-neg-soft text-neg border border-neg/30'

  const benchmark = st?.benchmark || { name: 'IHSG', level: 0, sma200: 0, in_market: true }

  const ticket = st?.ticket || []
  let ticketTotal = 0
  ticket.forEach((r: any) => (ticketTotal += r.value))

  const holdingsRows = st?.holdings || []
  const newHoldings = Object.keys(holdings)
    .filter((tk) => !holdingsRows.some((h: any) => h.ticker === tk))
    .map((tk) => ({
      ticker: tk,
      name: tk,
      lots: holdings[tk].lots,
      avg_cost: holdings[tk].avg_cost,
      price: 0,
      stop_price: null,
      stop_hit: false,
    })) as any[]
  const displayRows = [...holdingsRows, ...newHoldings]
  const totalVal = displayRows.reduce(
    (sum: number, h: any) => sum + (holdings[h.ticker]?.lots ?? h.lots) * 100 * (h.price ?? 0),
    0,
  )
  const totalCost = displayRows.reduce(
    (sum: number, h: any) =>
      sum + (holdings[h.ticker]?.lots ?? h.lots) * 100 * (holdings[h.ticker]?.avg_cost ?? h.avg_cost ?? 0),
    0,
  )
  const totalPnl = totalVal - totalCost
  const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0
  const currentCapital = Number(st?.capital ?? 0)
  const totalEquity = currentCapital + totalPnl
  const totalEquityPct = currentCapital > 0 ? (totalPnl / currentCapital) * 100 : 0

  // Live preview for Buy modal
  const bLots = Math.floor(Number(buyLots) || 0)
  const bPrice = Number(buyPrice) || 0
  const bFeePct = Math.max(0, Number(buyFeePct) || 0)
  const bGross = bLots * 100 * bPrice
  const bFee = bGross * (bFeePct / 100)
  const bTotal = bGross + bFee
  const bAvgWithFee = bLots > 0 ? bTotal / (bLots * 100) : 0

  // Live preview for Sell modal
  const sLots = Math.floor(Number(sellLots) || 0)
  const sPrice = Number(sellPrice) || 0
  const sFeePct = Math.max(0, Number(sellFeePct) || 0)
  const sGross = sLots * 100 * sPrice
  const sFee = sGross * (sFeePct / 100)
  const sNet = sGross - sFee
  const sCostBasis = sLots * 100 * (sellTarget?.avgCost ?? 0)
  const sRealizedPnl = sNet - sCostBasis
  const sRealizedPct = sCostBasis > 0 ? (sRealizedPnl / sCostBasis) * 100 : 0
  const sNewCapital = Math.max(0, currentCapital + sRealizedPnl)

  return (
    <div id="view-live" className="view block">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <header className="pt-10 sm:pt-16 pb-6">
          <h1 className="mb-3 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Dashboard <span className="text-brand">Live</span>
          </h1>
          <p className="max-w-3xl text-base sm:text-lg text-muted">
            Momentum Rotasi IDX - semi-manual. Sistem menghitung sinyal &amp; order ticket; Anda eksekusi di broker.{' '}
            <b className="text-ink">Sistem tidak mengirim order.</b>
          </p>

          {/* status bar */}
          <div className="mt-4 flex flex-wrap gap-3 items-center">
            <span className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${statusClass}`}>
              {st?.status === 'INVESTED' ? '● INVESTED' : '● CASH'}
            </span>
            <span className="whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 py-2 text-[13px] text-muted">
              {benchmark.name}: <b className="text-ink">{num(benchmark.level)}</b>
              {st?.config?.trend_filter
                ? ` vs SMA${st.config.trend_filter} ${num(benchmark.sma200)}`
                : ' · tanpa filter tren'}
            </span>
            <span className="whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 py-2 text-[13px] text-muted">
              Data per <b className="text-ink">{fmtDate(st?.as_of)}</b>
            </span>
            <span className="whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 py-2 text-[13px] text-muted">
              Rebalance berikutnya <b className="text-ink">{fmtDate(st?.next_rebalance)}</b> ({st?.days_to_rebalance} hari)
            </span>
            <span className="whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 py-2 text-[13px] text-muted">
              Modal <b className="text-ink">{rp(currentCapital)}</b>
            </span>
            <span className="flex-1" />
            <span className="text-xs text-faint">
              As of {fmtDate(st?.as_of)} · scan {st?.generated?.split(' ')[1]}
            </span>
          </div>

          {/* controls */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-surface p-3.5">
            <button
              className="btn-primary inline-flex items-center gap-2"
              onClick={handleScan}
              disabled={scanLoading}
            >
              {scanLoading ? (
                <>
                  <Spinner />
                  Memindai...
                </>
              ) : (
                '⟳ Scan sekarang'
              )}
            </button>
            <label className="flex items-center gap-2 text-sm text-muted">
              Modal (Rp)
              <input
                type="number"
                step={1000000}
                value={capital}
                onChange={handleCapitalChange}
                className="w-32 rounded-lg border border-line bg-surface px-2.5 py-2 text-right text-sm outline-none"
              />
            </label>
            <button
              className="btn-ghost inline-flex items-center gap-2"
              onClick={handleSaveCapital}
              disabled={isSavingCapital}
            >
              {isSavingCapital ? (
                <>
                  <Spinner />
                  Menyimpan...
                </>
              ) : (
                'Simpan'
              )}
            </button>
            <label className="flex items-center gap-2 text-sm text-muted">
              Jenis pesan
              <RadixSelect
                value={tgTestType}
                onChange={setTgTestType}
                options={[
                  { value: 'result', label: 'Hasil sinyal' },
                  { value: 'start', label: 'Scan dimulai' },
                  { value: 'connection', label: 'Koneksi (ping)' },
                ]}
              />
            </label>
            <button
              className="btn-ghost inline-flex items-center gap-2"
              onClick={handleTelegramTest}
              disabled={isTesting}
            >
              {isTesting ? (
                <>
                  <Spinner />
                  Mengirim...
                </>
              ) : (
                '✈ Kirim tes'
              )}
            </button>
          </div>
          {scanLoading || scanId ? (
            <div className="mt-3">
              <ScanLogger scanId={scanId} onDone={handleScanDone} />
            </div>
          ) : null}
        </header>

        {/* today card */}
        <section className="pb-6">
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6" id="todayCard">
            <div className="mb-1 flex flex-wrap items-center gap-3">
              <h3 className="text-lg font-semibold text-ink">Instruksi Eksekusi</h3>
              <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11.5px] font-bold text-brand-dark">
                {st?.rebalance_day ? 'HARI REBALANCE' : 'CEK HARIAN'}
              </span>
            </div>
            <p className="mb-4 text-sm text-muted">{st?.phase_text || ''}</p>
            <div className={`mb-3 text-xl font-bold ${st?.ticket?.length ? 'text-brand-dark' : 'text-muted'}`} id="headline">
              {st?.headline || '-'}
            </div>
            <ol className="grid gap-2" id="instrList">
              {(st?.instructions || []).map((t: string, i: number) => {
                const sell = t.startsWith('JUAL')
                const buy = t.startsWith('BELI')
                const tone = sell
                  ? 'border-neg/30 bg-neg-soft'
                  : buy
                    ? 'border-pos/30 bg-pos-soft'
                    : 'border-line bg-canvas'
                return (
                  <li key={i} className={`flex gap-3 rounded-xl border p-3.5 ${tone}`}>
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-line bg-surface text-xs font-bold text-brand-dark">
                      {i + 1}
                    </span>
                    <span className={`text-sm ${sell || buy ? 'font-medium text-ink' : 'text-muted'}`}>{t}</span>
                  </li>
                )
              })}
            </ol>
          </div>
        </section>

        {/* ticket + target + holdings */}
        <section className="pb-6">
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
            <h3 className="mb-1 text-lg font-semibold text-ink">Order Ticket</h3>
            <p className="mb-4 text-sm text-muted">Aksi yang perlu dieksekusi di broker</p>
            <div className="tbl-scroll">
              <table className="dtable min-w-[700px]" id="ticketTable">
                <thead>
                  <tr>
                    <th className="l">Aksi</th>
                    <th className="l">Saham</th>
                    <th>Lot</th>
                    <th>Close</th>
                    <th>Limit</th>
                    <th>Nilai</th>
                    <th>Fee</th>
                  </tr>
                </thead>
                <tbody>
                  {ticket.length === 0 ? (
                    <tr>
                      <td className="center text-faint" colSpan={99}>
                        Tidak ada order. Portofolio sesuai aturan.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {ticket.map((r: any, i: number) => (
                        <tr key={i}>
                          <td className="l">{r.action === 'BUY' ? 'BELI' : 'JUAL'}</td>
                          <td className="l">
                            <span className="font-bold text-ink">{r.ticker}</span>
                            <span className="block text-[11px] text-faint">{r.reason}</span>
                          </td>
                          <td>{r.lots}</td>
                          <td>{rp(r.price)}</td>
                          <td>
                            <b>
                              {r.action === 'BUY' ? '≤ ' : '≥ '}
                              {rp(r.limit_price)}
                            </b>
                          </td>
                          <td>{rp(r.value)}</td>
                          <td className="text-faint">{rp(r.fee)}</td>
                        </tr>
                      ))}
                      <tr className="total">
                        <td className="l" />
                        <td className="l text-faint">Total</td>
                        <td />
                        <td />
                        <td />
                        <td>{rp(ticketTotal)}</td>
                        <td />
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-faint">
              Beli {defaultFeeBuy}% · jual {defaultFeeSell}% (standar Ajaib Sekuritas). Lot = 100 lembar. <b className="text-muted">Limit</b> = batas harga order (beli: maksimal, jual: minimal), ±2 tick dari harga close terakhir. Eksekusi JUAL dulu, baru BELI.
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
            <h3 className="mb-1 text-lg font-semibold text-ink">Target Portofolio</h3>
            <p className="mb-4 text-sm text-muted">
              {st?.rebalance_day
                ? `Dipilih hari ini (${fmtDate(st?.reference_date)}) - eksekusi ${fmtDate(st?.exec_date)}`
                : `Dipilih pada rebalance ${fmtDate(st?.reference_date)}; berlaku sampai rebalance berikutnya (${fmtDate(st?.next_rebalance)})`}
            </p>
            <div className="tbl-scroll">
              <table className="dtable min-w-[700px]" id="targetTable">
                <thead>
                  <tr>
                    <th className="l">Saham</th>
                    <th>Momentum</th>
                    <th>Bobot</th>
                    <th>Harga</th>
                    <th>Lot</th>
                    <th>Nilai</th>
                    <th>Stop</th>
                  </tr>
                </thead>
                <tbody>
                  {(st?.target || []).length === 0 ? (
                    <tr>
                      <td className="center text-faint" colSpan={99}>
                        100% kas - tidak ada posisi
                      </td>
                    </tr>
                  ) : (
                    (st?.target || []).map((t: any, i: number) => (
                      <tr key={i}>
                        <td className="l">
                          <span className="font-bold text-ink">{t.ticker}</span>
                          <span className="block text-[11px] text-faint">{t.name}</span>
                        </td>
                        <td className={t.momentum_pct >= 0 ? 'text-pos' : 'text-neg'}>{fmtPct(t.momentum_pct, 1)}</td>
                        <td>{t.weight_pct}%</td>
                        <td>{rp(t.price)}</td>
                        <td>{t.lots}</td>
                        <td>{rp(t.value)}</td>
                        <td className="font-semibold text-neg">{rp(t.stop_price)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-faint">
              <b className="text-muted">Stop</b> = jual besok bila harga close hari ini ≤ level itu. Level naik bila harga naik (trailing), tidak pernah turun.
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
            <h3 className="mb-1 text-lg font-semibold text-ink">Posisi Saat Ini</h3>
            <p className="mb-4 text-sm text-muted">
              Simulasi jual beli saham sesuai eksekusi di sekuritas. Biaya beli ({defaultFeeBuy}%) masuk ke harga rata-rata; saat jual, P&amp;L bersih setelah biaya ({defaultFeeSell}%) langsung menyesuaikan modal.
            </p>

            {/* Portfolio summary: Modal, P&L Total, Modal + P&L */}
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <div className="text-xs text-muted">Modal</div>
                <div className="mt-1 text-lg font-bold text-ink">{rp(currentCapital)}</div>
              </div>
              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <div className="text-xs text-muted">P&amp;L Total (Belum Terealisasi)</div>
                <div className={`mt-1 text-lg font-bold ${totalPnl >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {totalPnl >= 0 ? '+' : ''}
                  {rp(totalPnl)}{' '}
                  <span className="text-sm font-semibold">
                    ({totalPnlPct >= 0 ? '+' : '-'}
                    {Math.abs(totalPnlPct).toFixed(2)}%)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-brand/30 bg-brand-soft p-3.5">
                <div className="text-xs font-medium text-brand-dark">Modal + P&amp;L Total</div>
                <div className="mt-1 text-lg font-bold text-ink">
                  {rp(totalEquity)}{' '}
                  <span className={`text-sm font-semibold ${totalPnl >= 0 ? 'text-pos' : 'text-neg'}`}>
                    ({totalEquityPct >= 0 ? '+' : '-'}
                    {Math.abs(totalEquityPct).toFixed(2)}%)
                  </span>
                </div>
              </div>
            </div>

            <div className="tbl-scroll">
              <table className="dtable min-w-[900px]" id="holdTable">
                <thead>
                  <tr>
                    <th className="l">Saham</th>
                    <th>Lot</th>
                    <th>Avg Cost</th>
                    <th>Harga</th>
                    <th>Nilai</th>
                    <th>P&amp;L</th>
                    <th>Stop</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {displayRows.length === 0 ? (
                    <tr>
                      <td className="center text-faint" colSpan={99}>
                        Belum ada posisi tercatat
                      </td>
                    </tr>
                  ) : (
                    displayRows.map((h: any) => {
                      const row = holdings[h.ticker] || { lots: h.lots, avg_cost: h.avg_cost }
                      const val = row.lots * 100 * (h.price ?? 0)
                      const cost = row.lots * 100 * (row.avg_cost ?? 0)
                      const pnl = val - cost
                      const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0
                      return (
                        <tr key={h.ticker}>
                          <td className="l">
                            <span className="font-bold text-ink">{h.ticker}</span>
                            <span className="block text-[11px] text-faint">{h.name}</span>
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              value={row.lots}
                              onChange={(e) =>
                                setHoldings((prev) => ({
                                  ...prev,
                                  [h.ticker]: { ...prev[h.ticker], lots: Number(e.target.value) || 0 },
                                }))
                              }
                              className="w-20 rounded-lg border border-line bg-canvas px-2 py-1 text-right text-sm outline-none"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              value={row.avg_cost}
                              onChange={(e) =>
                                setHoldings((prev) => ({
                                  ...prev,
                                  [h.ticker]: { ...prev[h.ticker], avg_cost: Number(e.target.value) || 0 },
                                }))
                              }
                              className="w-28 rounded-lg border border-line bg-canvas px-2 py-1 text-right text-sm outline-none"
                            />
                          </td>
                          <td>{rp(h.price ?? 0)}</td>
                          <td>{rp(val)}</td>
                          <td className={pnl >= 0 ? 'text-pos' : 'text-neg'}>
                            {pnl >= 0 ? '+' : ''}
                            {rp(pnl)} ({pnlPct >= 0 ? '' : '-'}
                            {Math.abs(pnlPct).toFixed(1)}%)
                          </td>
                          <td className={h.stop_hit ? 'font-bold text-neg' : 'text-faint'}>
                            {h.stop_price ? rp(h.stop_price) : '-'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="rounded-lg border border-neg/30 bg-neg-soft px-3 py-1.5 text-xs font-semibold text-neg hover:border-neg cursor-pointer disabled:opacity-50"
                              title="Jual saham"
                              disabled={row.lots <= 0 || isSelling}
                              onClick={() =>
                                openSellModal({
                                  ticker: h.ticker,
                                  name: h.name || h.ticker,
                                  maxLots: row.lots,
                                  avgCost: row.avg_cost,
                                  marketPrice: h.price ?? 0,
                                })
                              }
                            >
                              Jual
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
                {displayRows.length > 0 && (
                  <tfoot>
                    <tr className="border-line bg-canvas font-semibold">
                      <td className="l border-t-2 border-line px-3 py-2">Total Posisi</td>
                      <td className="border-t-2 border-line px-3 py-2" />
                      <td className="border-t-2 border-line px-3 py-2" />
                      <td className="border-t-2 border-line px-3 py-2" />
                      <td className="border-t-2 border-line px-3 py-2">{rp(totalVal)}</td>
                      <td
                        className={`border-t-2 border-line px-3 py-2 ${
                          totalPnl >= 0 ? 'text-pos' : 'text-neg'
                        }`}
                      >
                        {totalPnl >= 0 ? '+' : ''}
                        {rp(totalPnl)} ({totalPnlPct >= 0 ? '' : '-'}
                        {Math.abs(totalPnlPct).toFixed(1)}%)
                      </td>
                      <td className="border-t-2 border-line px-3 py-2" />
                      <td className="border-t-2 border-line px-3 py-2" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                className="btn-primary inline-flex items-center gap-2"
                onClick={openBuyModal}
                disabled={isBuying}
              >
                {isBuying ? (
                  <>
                    <Spinner />
                    Memproses...
                  </>
                ) : (
                  'Beli'
                )}
              </button>
              <button
                type="button"
                className="btn-ghost inline-flex items-center gap-2"
                onClick={handleSaveHoldings}
                disabled={isSavingHoldings}
              >
                {isSavingHoldings ? (
                  <>
                    <Spinner />
                    Menyimpan...
                  </>
                ) : (
                  'Simpan posisi'
                )}
              </button>
              <span className="text-sm text-muted" role="status" aria-live="polite">
                {saveStatus}
              </span>
            </div>
          </div>
        </section>

        {/* candidates + rules */}
        <section className="pb-6">
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
              <h3 className="mb-1 text-lg font-semibold text-ink">Peringkat Hari Ini (Top 10)</h3>
              <p className="mb-4 text-sm text-muted">
                Momentum {Math.round((st?.config?.lookback ?? 126) / 21)} bln (lewati {st?.config?.skip_days ?? 0} hari), dekat puncak ≥ {fmtN(st?.config?.near_high_pct ?? 0)}%. Info saja - target bulan ini dipilih pada {fmtDate(st?.reference_date)}.
              </p>
              <div className="tbl-scroll">
                <table className="dtable min-w-[420px]" id="candTable">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th className="l">Saham</th>
                      <th>Momentum</th>
                      <th>Harga</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(st?.candidates || []).map((c: any) => (
                      <tr key={c.ticker} className={c.selected ? 'sel' : ''}>
                        <td className="c">{c.rank}</td>
                        <td className="l">
                          <span className="font-bold text-ink">{c.ticker}</span>
                          <span className="block text-[11px] text-faint">{c.name}</span>
                        </td>
                        <td className={c.mom_pct >= 0 ? 'text-pos' : 'text-neg'}>{fmtPct(c.mom_pct, 1)}</td>
                        <td>{rp(c.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
              <h3 className="mb-1 text-lg font-semibold text-ink">Aturan Main</h3>
              <p className="mb-4 text-sm text-muted">{st?.rules?.summary || ''}</p>
              <RuleList rules={st?.rules?.rules || []} />
            </div>
          </div>
        </section>

        {/* situations */}
        <section className="pb-6">
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
            <h3 className="mb-1 text-lg font-semibold text-ink">Situasi → Aksi</h3>
            <p className="mb-4 text-sm text-muted">Panduan cepat di sekuritas (sama dengan pesan Telegram)</p>
            <SituationsTable sits={st?.rules?.situations || []} />
          </div>
        </section>

        <footer className="pb-12">
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
            <h3 className="mb-1 text-lg font-semibold text-ink">Riwayat Sinyal</h3>
            <p className="mb-4 text-sm text-muted">Log setiap scan (audit)</p>
            <div className="tbl-scroll">
              <table className="dtable min-w-[760px]" id="histTable">
                <thead>
                  <tr>
                    <th className="l">Tanggal</th>
                    <th className="l">Mode</th>
                    <th>Status</th>
                    <th>IHSG</th>
                    <th className="l">Target</th>
                    <th className="l">Ticket</th>
                  </tr>
                </thead>
                <tbody>
                  {!historyData || historyData.length === 0 ? (
                    <tr>
                      <td className="center text-faint" colSpan={99}>Belum ada riwayat scan</td>
                    </tr>
                  ) : (
                    [...historyData].reverse().map((h: any, i: number) => (
                      <tr key={i}>
                        <td className="l whitespace-nowrap">{h.as_of}</td>
                        <td className="l">{h.mode}</td>
                        <td>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            h.status === 'INVESTED'
                              ? 'bg-pos-soft text-pos'
                              : 'bg-neg-soft text-neg'
                          }`}>
                            {h.status === 'INVESTED' ? '● INVESTED' : '● CASH'}
                          </span>
                        </td>
                        <td className="font-mono">{fmtN(h.benchmark_level)}</td>
                        <td className="l">{(h.target || []).join(', ')}</td>
                        <td className="l">
                          {(h.ticket || []).map((t: any, j: number) => (
                            <span key={j} className={t.action === 'BUY' ? 'text-pos' : 'text-neg'}>
                              {j > 0 && ', '}
                              {t.action === 'BUY' ? 'B' : 'J'}
                              {t.ticker}×{t.lots}
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </footer>

        <footer className="border-t border-line py-10">
          <p className="max-w-3xl text-xs leading-relaxed text-faint">
            <b className="text-muted">PENTING:</b> Alat bantu, bukan penasihat keuangan. Sistem tidak mengirim order - semua eksekusi manual dan tanggung jawab pengguna. Data Yahoo Finance (EOD). Kinerja masa lalu tidak menjamin masa depan.
          </p>
        </footer>

        {/* Buy modal */}
        {buyModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => !isBuying && setBuyModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-card"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="mb-1 text-lg font-semibold text-ink">Beli Saham</h4>
              <p className="mb-3 text-xs text-muted">
                Default fee beli mengikuti Ajaib Sekuritas ({defaultFeeBuy}%), bisa diubah.
              </p>
              <div className="grid gap-3">
                <label className="text-sm text-muted">
                  Kode saham
                  <input
                    value={buyTk}
                    onChange={(e) => setBuyTk(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                    placeholder="mis. ANTM"
                    className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm uppercase outline-none"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm text-muted">
                    Lot (× 100 lembar)
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={buyLots}
                      onChange={(e) => setBuyLots(e.target.value)}
                      placeholder="0"
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm outline-none"
                    />
                  </label>
                  <label className="text-sm text-muted">
                    Harga beli (Rp)
                    <input
                      type="number"
                      min={1}
                      value={buyPrice}
                      onChange={(e) => setBuyPrice(e.target.value)}
                      placeholder="0"
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm outline-none"
                    />
                  </label>
                </div>
                <label className="text-sm text-muted">
                  Biaya beli (%)
                  <input
                    type="number"
                    min={0}
                    step={0.0001}
                    value={buyFeePct}
                    onChange={(e) => setBuyFeePct(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm outline-none"
                  />
                </label>

                {bLots > 0 && bPrice > 0 && (
                  <div className="rounded-xl border border-line bg-canvas p-3 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted">Nilai beli</span>
                      <span className="font-medium text-ink">{rp(bGross)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Biaya beli ({bFeePct}%)</span>
                      <span className="font-medium text-neg">{rp(Math.round(bFee))}</span>
                    </div>
                    <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
                      <span className="text-ink">Total bayar</span>
                      <span className="text-ink">{rp(Math.round(bTotal))}</span>
                    </div>
                    <div className="flex justify-between text-faint">
                      <span>Avg cost (termasuk biaya)</span>
                      <span>{rp(Math.round(bAvgWithFee))}/lbr</span>
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={isBuying}
                  onClick={() => setBuyModalOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn-primary inline-flex items-center gap-2"
                  disabled={isBuying}
                  onClick={handleSubmitBuy}
                >
                  {isBuying ? (
                    <>
                      <Spinner />
                      Memproses...
                    </>
                  ) : (
                    'Beli'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sell modal */}
        {sellTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => !isSelling && setSellTarget(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-card"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="mb-1 text-lg font-semibold text-ink">Jual {sellTarget.ticker}</h4>
              <p className="mb-3 text-xs text-muted">
                Tersedia {sellTarget.maxLots} lot · Avg cost {rp(sellTarget.avgCost)} · Default fee jual Ajaib ({defaultFeeSell}%), bisa diubah.
              </p>
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm text-muted">
                    Lot dijual (maks {sellTarget.maxLots})
                    <input
                      type="number"
                      min={1}
                      max={sellTarget.maxLots}
                      step={1}
                      value={sellLots}
                      onChange={(e) => setSellLots(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm outline-none"
                    />
                  </label>
                  <label className="text-sm text-muted">
                    Harga jual (Rp)
                    <input
                      type="number"
                      min={1}
                      value={sellPrice}
                      onChange={(e) => setSellPrice(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm outline-none"
                    />
                  </label>
                </div>
                <label className="text-sm text-muted">
                  Biaya jual (%)
                  <input
                    type="number"
                    min={0}
                    step={0.0001}
                    value={sellFeePct}
                    onChange={(e) => setSellFeePct(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm outline-none"
                  />
                </label>

                {sLots > 0 && sPrice > 0 && (
                  <div className="rounded-xl border border-line bg-canvas p-3 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted">Nilai jual</span>
                      <span className="font-medium text-ink">{rp(sGross)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Biaya jual ({sFeePct}%)</span>
                      <span className="font-medium text-neg">-{rp(Math.round(sFee))}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Hasil bersih</span>
                      <span className="font-medium text-ink">{rp(Math.round(sNet))}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Modal pokok</span>
                      <span className="text-muted">{rp(Math.round(sCostBasis))}</span>
                    </div>
                    <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
                      <span className="text-ink">Realized P&amp;L</span>
                      <span className={sRealizedPnl >= 0 ? 'text-pos' : 'text-neg'}>
                        {sRealizedPnl >= 0 ? '+' : ''}
                        {rp(Math.round(sRealizedPnl))} ({sRealizedPct >= 0 ? '+' : '-'}
                        {Math.abs(sRealizedPct).toFixed(2)}%)
                      </span>
                    </div>
                    <div className="flex justify-between font-semibold text-brand-dark">
                      <span>Modal setelah jual</span>
                      <span>{rp(Math.round(sNewCapital))}</span>
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={isSelling}
                  onClick={() => setSellTarget(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-xl bg-neg px-4 py-2 text-sm font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
                  disabled={isSelling}
                  onClick={handleSubmitSell}
                >
                  {isSelling ? (
                    <>
                      <Spinner />
                      Menjual...
                    </>
                  ) : (
                    'Jual'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
