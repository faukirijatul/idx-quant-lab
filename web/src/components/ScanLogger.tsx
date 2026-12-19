import { useEffect, useRef, useState } from 'react'

interface ScanLoggerProps {
  scanId: string | null
  onDone?: () => void
}

export default function ScanLogger({ scanId, onDone }: ScanLoggerProps) {
  const [lines, setLines] = useState<string[]>([])
  const [done, setDone] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!scanId) {
      setLines([])
      setDone(false)
      return
    }

    setLines([])
    setDone(false)
    const es = new EventSource(`/api/live/scan/${scanId}/stream`)

    es.onmessage = (e) => {
      try {
        const { text } = JSON.parse(e.data)
        setLines((prev) => [...prev, text])
      } catch {
        // ignore malformed data
      }
    }

    es.addEventListener('done', () => {
      setDone(true)
      es.close()
      onDone?.()
    })

    es.onerror = () => {
      setDone(true)
      es.close()
      onDone?.()
    }

    return () => es.close()
  }, [scanId, onDone])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [lines])

  if (!scanId) return null

  return (
    <div className="w-full rounded-xl border border-line bg-surface p-3.5">
      <div className="mb-2 flex items-center gap-2">
        <span className={`inline-block h-2 w-2 rounded-full ${done ? 'bg-pos' : 'bg-brand animate-pulse'}`} />
        <span className="text-xs font-semibold text-muted">Log Scan</span>
        {!done && (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-brand border-t-transparent animate-spin" />
            Sedang memproses...
          </span>
        )}
        {done && <span className="text-[11px] text-pos">Selesai</span>}
      </div>
      <div className="max-h-[240px] overflow-y-auto rounded-lg bg-black/5 p-3 font-mono text-[12px] leading-relaxed text-ink">
        {lines.length === 0 ? (
          <span className="text-faint italic">Menunggu progres...</span>
        ) : (
          lines.map((line, i) => (
            <div key={i} className={line.startsWith('ERROR') ? 'text-neg font-semibold' : ''}>
              {line.startsWith('ERROR') ? '✗ ' : '▸ '}
              {line}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}