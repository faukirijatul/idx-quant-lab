import { createContext, useContext, useCallback, useState, useEffect } from 'react'
import type { ReactNode } from 'react'

export type Toast = { id: string; message: string; type: 'error' | 'info'; duration?: number }

type ToastContextType = {
  toasts: Toast[]
  show: (message: string, type?: 'error' | 'info', duration?: number) => void
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextType | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const show = useCallback((message: string, type: 'error' | 'info' = 'info', duration = 2400) => {
    const id = Math.random().toString(36).slice(2, 10)
    setToasts((prev) => [...prev, { id, message, type, duration }])
  }, [])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  useEffect(() => {
    if (toasts.length === 0) return
    const t = toasts[0]
    const timer = setTimeout(() => dismiss(t.id), t.duration ?? 2400)
    return () => clearTimeout(timer)
  }, [toasts])

  return (
    <ToastContext.Provider value={{ toasts, show, dismiss }}>
      {children}
      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[99] max-w-[92vw] -translate-x-1/2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-center text-sm font-medium text-white shadow-lg ${t.type === 'error' ? 'bg-neg-soft text-neg border-neg/30 border' : 'bg-body text-white'}`}
            role="alert"
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = (): ToastContextType => {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within a ToastProvider')
  return ctx
}
