import type { RuleStep, Rule, Situation } from '@/types'

export function RuleSteps({ steps }: { steps: RuleStep[] }) {
  return (
    <div className="grid gap-3">
      {steps.map((s, i) => (
        <div key={i} className="bg-canvas border-line flex gap-4 rounded-xl border p-4">
          <span className="text-brand-dark bg-brand-soft border-brand/25 grid h-8 w-8 shrink-0 place-items-center rounded-lg border font-bold">
            {i + 1}
          </span>
          <p className="text-muted text-sm">
            <b className="text-ink">{s.title}.</b> {s.text}
          </p>
        </div>
      ))}
    </div>
  )
}

export function RuleList({ rules }: { rules: Rule[] }) {
  return (
    <div className="grid gap-3">
      {rules.map((r, i) => (
        <div key={i} className="bg-canvas border-line flex gap-4 rounded-xl border p-4">
          <div className="bg-surface border-line grid h-9 w-9 shrink-0 place-items-center rounded-xl border">
            {r.icon}
          </div>
          <div>
            <h4 className="text-ink mb-1 text-[14.5px] font-semibold">{r.title}</h4>
            <p className="text-muted text-[13.5px] leading-relaxed">{r.text}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

const toneBg = {
  buy: 'bg-pos-soft text-pos',
  sell: 'bg-neg-soft text-neg',
  hold: 'bg-brand-soft text-brand-dark',
}
const toneTag = { buy: 'BELI', sell: 'JUAL', hold: 'TAHAN' }

export function SituationsTable({ sits }: { sits: Situation[] }) {
  return (
    <div className="tbl-scroll">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-faint text-[11px] tracking-wide uppercase">
            <th className="w-[44%] px-3 py-2.5 text-left font-semibold">Jika…</th>
            <th className="px-3 py-2.5 text-left font-semibold">Maka</th>
          </tr>
        </thead>
        <tbody>
          {sits.map((s, i) => (
            <tr key={i} className="border-line/70 border-b align-top">
              <td className="text-ink px-3 py-3 text-left">{s.when}</td>
              <td className="text-muted px-3 py-3 text-left">
                <span
                  className={`mr-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${toneBg[s.tone]}`}
                >
                  {toneTag[s.tone]}
                </span>
                {s.action}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
