/* Shared formatting helpers ported from app/static/js/common.js */

export const rp = (n: number) => 'Rp ' + Math.round(n).toLocaleString('id-ID')
export const rpS = (n: number) => {
  const a = Math.abs(n)
  if (a >= 1e9) return 'Rp ' + (n / 1e9).toFixed(2) + ' M'
  if (a >= 1e6) return 'Rp ' + (n / 1e6).toFixed(1) + ' jt'
  return rp(n)
}
export const fmtPct = (v: number | null | undefined, d = 2) =>
  v == null ? '-' : (v > 0 ? '+' : '') + v.toFixed(d) + '%'
export const num = (n: number) => Math.round(n).toLocaleString('id-ID')

export const BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

export const fmtDate = (s: string | null | undefined) => {
  if (!s) return '-'
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return String(s)
  const [, y, mo, d] = m
  return `${+d} ${BULAN[+mo - 1]} ${y}`
}

const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/* Compact date for tables: 20 Nov 2026 */
export const fmtDateShort = (s: string | null | undefined) => {
  if (!s) return '-'
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return String(s)
  const [, y, mo, d] = m
  return `${+d} ${BULAN_SHORT[+mo - 1]} ${y}`
}

/* Decimal comma formatting for strategy params */
export const fmtN = (x: number) => String(+(+x).toFixed(2)).replace('.', ',')

/* Fill data-p placeholders: computed params from strategy config so static copy never drifts */
export const fillParams = (P: {
  top_n?: number
  stop_loss_pct?: number
  lookback?: number
}): Record<string, string> => {
  const d: Record<string, number> = {
    ...P,
    weight_pct: 100 / (P.top_n ?? 1),
    keep_pct: 100 - (P.stop_loss_pct ?? 0),
    months: Math.round((P.lookback ?? 126) / 21),
  }
  const out: Record<string, string> = {}
  Object.keys(d).forEach((k) => {
    out[k] = fmtN(d[k] as number)
  })
  return out
}
