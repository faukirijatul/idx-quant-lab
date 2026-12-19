import { useState, useMemo } from 'react'
import { rp, fmtDateShort, fmtPct } from '@/utils/formatters'
import RadixSelect from '@/components/ui/Select'

// Generate a window of unique page numbers with ellipsis markers for gaps.
// e.g. [1, '…', 8, 9, 10, 11, 12, '…', 100]
const buildPageWindow = (current: number, total: number): (number | string)[] => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const pages: (number | string)[] = [1]
  const start = Math.max(2, current - 2)
  const end = Math.min(total - 1, current + 2)
  if (start > 2) pages.push('…')
  for (let p = start; p <= end; p++) pages.push(p)
  if (end < total - 1) pages.push('…')
  pages.push(total)
  // dedupe while preserving order
  const seen = new Set<number | string>()
  return pages.filter((p) => {
    if (seen.has(p)) return false
    seen.add(p)
    return true
  })
}

interface Trade {
  exit_date: string
  entry_date: string
  ticker: string
  name: string
  months: number
  entry_price: number
  exit_price: number
  return_pct: number
  dividends: number
  div_yield_pct: number
  div_count: number
  pnl: number
  div_events?: { date: string; total: number }[]
}

interface Rebalance {
  date: string
  holdings: string
  n_positions?: number
  value?: number
}

interface TradesTableProps {
  trades: Trade[]
  rebalances: Rebalance[]
}

const TradesTable = ({ trades, rebalances }: TradesTableProps) => {
  const [view, setView] = useState<'trades' | 'rebal'>('trades')
  const [sortK, setSortK] = useState<string>('exit_date')
  const [sortDir, setSortDir] = useState(-1)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [perPage, setPerPage] = useState(20)

  const colsTx = [
    { k: '_no', t: '#', c: 'c' },
    { k: 'exit_date', t: 'Keluar', c: 'l' },
    { k: 'entry_date', t: 'Masuk', c: 'l' },
    { k: 'ticker', t: 'Saham', c: 'l' },
    { k: 'months', t: 'Lama', c: '' },
    { k: 'entry_price', t: 'Harga Masuk', c: '' },
    { k: 'exit_price', t: 'Harga Keluar', c: '' },
    { k: 'return_pct', t: 'Return', c: '' },
    { k: 'dividends', t: 'Dividen (Rp)', c: '' },
    { k: 'div_yield_pct', t: 'Yield Div', c: '' },
    { k: 'div_count', t: 'Tgl Dividen', c: '' },
    { k: 'pnl', t: 'Profit (Rp)', c: '' },
  ]

  const colsRb = [
    { k: 'date', t: 'Tanggal', c: 'l' },
    { k: 'holdings', t: 'Posisi', c: 'l' },
    { k: 'n_positions', t: 'Jml', c: '' },
    { k: 'value', t: 'Nilai', c: '' },
  ]

  const data = view === 'trades' ? trades : rebalances

  const filtered = useMemo(() => {
    let r = [...data]
    if (q) {
      const s = q.toLowerCase()
      r = r.filter(
        (x: any) =>
          (x.ticker || '').toLowerCase().includes(s) ||
          (x.name || '').toLowerCase().includes(s) ||
          (x.holdings || '').toLowerCase().includes(s),
      )
    }
    if (sortK && sortK !== '_no') {
      r.sort((a: any, b: any) => {
        const x = a[sortK],
          y = b[sortK]
        if (typeof x === 'string') return sortDir * x.localeCompare(y)
        return sortDir * ((x ?? 0) - (y ?? 0))
      })
    }
    return r
  }, [data, q, sortK, sortDir])

  const pages = Math.max(1, Math.ceil(filtered.length / perPage))
  const safePage = Math.min(page, pages)
  const slice = filtered.slice((safePage - 1) * perPage, safePage * perPage)
  const cols = view === 'trades' ? colsTx : colsRb

  const handleSort = (k: string) => {
    if (k === '_no') return
    if (sortK === k) setSortDir((d) => d * -1)
    else {
      setSortK(k)
      setSortDir(k === 'exit_date' || k === 'date' || k === 'entry_date' ? -1 : 1)
    }
    setPage(1)
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex gap-1.5" id="txTabs">
          <button
            className={`tabx ${view === 'trades' ? 'on' : ''}`}
            data-v="trades"
            onClick={() => {
              setView('trades')
              setSortK('exit_date')
              setSortDir(-1)
              setPage(1)
            }}
          >
            Transaksi
          </button>
          <button
            className={`tabx ${view === 'rebal' ? 'on' : ''}`}
            data-v="rebal"
            onClick={() => {
              setView('rebal')
              setSortK('date')
              setSortDir(-1)
              setPage(1)
            }}
          >
            Log Rebalance
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="search"
            placeholder="Cari saham… (mis. ANTM)"
            className="bg-canvas border-line focus:border-line/80 w-full rounded-lg border px-3.5 py-2 text-sm outline-none sm:w-56"
            value={q}
            onChange={(e) => {
              setQ(e.target.value.trim())
              setPage(1)
            }}
          />
          <label className="text-muted flex items-center gap-1.5 text-xs">
            Baris/page
            <RadixSelect
              value={String(perPage)}
              onChange={(v) => {
                setPerPage(+v || 20)
                setPage(1)
              }}
              options={[10, 20, 30, 40, 50].map((n) => ({ value: String(n), label: String(n) }))}
            />
          </label>
        </div>
      </div>
      <div className="tbl-scroll max-h-[660px]">
        <table className="dtable min-w-[1120px]">
          <thead>
            <tr>
              {cols.map((c) => (
                <th
                  key={c.k}
                  className={`sortable ${c.c === 'l' ? 'l' : c.c === 'c' ? 'c' : ''} ${sortK === c.k ? 'sorted' : ''}`}
                  data-k={c.k}
                  onClick={() => handleSort(c.k)}
                >
                  {c.t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view === 'trades'
              ? (slice as Trade[]).map((t: Trade, i: number) => {
                  const ev = t.div_events || []
                  const dtxt =
                    ev.length === 0
                      ? '\u00A0'
                      : ev.length === 1
                        ? fmtDateShort(ev[0].date)
                        : fmtDateShort(ev[0].date) + ' +' + (ev.length - 1)
                  const dtsTitle = ev
                    .map((e) => fmtDateShort(e.date) + ' (' + rp(e.total) + ')')
                    .join(' · ')
                  return (
                    <tr key={`${t.ticker}-${t.exit_date}`}>
                      <td className="c text-faint text-center align-middle">
                        {(safePage - 1) * perPage + i + 1}
                      </td>
                      <td className="l whitespace-nowrap align-middle">{fmtDateShort(t.exit_date)}</td>
                      <td className="l whitespace-nowrap align-middle">{fmtDateShort(t.entry_date)}</td>
                      <td className="l whitespace-nowrap align-middle">
                        <div className="flex flex-col justify-center leading-tight">
                          <span className="text-ink font-bold">{t.ticker}</span>
                          <span className="text-faint text-[11px]">{t.name}</span>
                        </div>
                      </td>
                      <td className="align-middle">{t.months} bln</td>
                      <td className="align-middle">{rp(t.entry_price)}</td>
                      <td className="align-middle">{rp(t.exit_price)}</td>
                      <td className="align-middle">
                        <span
                          className={`rounded-full px-2 py-1 text-[11.5px] font-semibold ${t.return_pct > 0 ? 'bg-pos-soft text-pos' : 'bg-neg-soft text-neg'}`}
                        >
                          {fmtPct(t.return_pct)}
                        </span>
                      </td>
                      <td className="align-middle">
                        {t.dividends > 0 ? (
                          <span className="bg-brand-soft text-brand-dark rounded-full px-2 py-1 text-[11.5px] font-semibold">
                            {rp(t.dividends)}
                          </span>
                        ) : (
                          <span className="text-faint">-</span>
                        )}
                      </td>
                      <td className={`align-middle ${t.div_yield_pct > 0 ? 'text-brand-dark' : 'text-faint'}`}>
                        {t.div_yield_pct > 0 ? t.div_yield_pct.toFixed(2) + '%' : '\u00A0'}
                      </td>
                      <td className="text-faint align-middle" title={dtsTitle}>
                        {dtxt}
                      </td>
                      <td className={`align-middle ${t.pnl > 0 ? 'text-pos' : 'text-neg'}`}>
                        {t.pnl > 0 ? '+' : ''}
                        {rp(t.pnl)}
                      </td>
                    </tr>
                  )
                })
              : (slice as Rebalance[]).map((t: Rebalance, i: number) => (
                  <tr key={`${t.date}-${i}`}>
                    <td className="l whitespace-nowrap">{fmtDateShort(t.date)}</td>
                    <td className="l whitespace-nowrap">
                      <span className="text-ink font-bold">{t.holdings}</span>
                    </td>
                    <td>{t.n_positions ?? 0}</td>
                    <td>{rp(t.value ?? 0)}</td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      <div className="text-muted flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-sm">
        <span id="pgInfo">
          Menampilkan {slice.length ? (safePage - 1) * perPage + 1 : 0}–
          {(safePage - 1) * perPage + slice.length} dari {filtered.length}
        </span>
        <div className="flex gap-1.5" id="pgBtns">
          <button
            className="border-line text-muted hover:text-brand-dark h-[34px] min-w-[34px] rounded-lg border bg-white px-2.5 text-[13px] font-semibold"
            disabled={safePage === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            ‹
          </button>
          {Array.from(
            buildPageWindow(safePage, pages),
          ).map((p) =>
            p === '…' ? (
              <span key="..." className="text-muted px-1 text-[13px]">
                …
              </span>
            ) : (
              <button
                key={p}
                className={`h-[34px] min-w-[34px] rounded-lg border px-2.5 text-[13px] font-semibold ${p === safePage ? 'bg-brand border-brand text-white' : 'border-line text-muted hover:text-brand-dark bg-white'}`}
                onClick={() => setPage(Number(p))}
              >
                {p}
              </button>
            ),
          )}
          <button
            className="border-line text-muted hover:text-brand-dark h-[34px] min-w-[34px] rounded-lg border bg-white px-2.5 text-[13px] font-semibold"
            disabled={safePage >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            ›
          </button>
        </div>
      </div>
    </div>
  )
}

export default TradesTable
