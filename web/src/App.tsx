import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Navbar from '@/components/Navbar'
import { ToastProvider } from '@/lib/toast'
import { useHealth } from '@/hooks/useBacktest'
import BacktestPage from '@/pages/BacktestPage'
import LivePage from '@/pages/LivePage'

export default function App() {
  const health = useHealth()
  const location = useLocation()
  const navigate = useNavigate()
  const isLive = location.pathname === '/live'

  // Redirect legacy hash deep links (#live / #backtest) to proper routes
  useEffect(() => {
    const hash = window.location.hash.replace('#', '')
    if (hash === 'live' || hash === 'backtest') {
      navigate(`/${hash}`, { replace: true })
    }
  }, [navigate])

  if (health.isFetching || health.isLoading) {
    return (
      <ToastProvider>
        <div className="flex min-h-screen items-center justify-center">
          <div className="border-brand h-8 w-8 animate-spin rounded-full border-b-2"></div>
        </div>
      </ToastProvider>
    )
  }

  const backtestEnabled = !!health.data?.backtest_enabled

  const go = (view: 'backtest' | 'live') => navigate(view === 'live' ? '/live' : '/backtest')

  return (
    <ToastProvider>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <Navbar
          activeView={isLive ? 'live' : 'backtest'}
          backtestEnabled={backtestEnabled}
          onTabChange={go}
        />
        <main className="p-4 sm:p-6 pt-2">
          <Routes>
            <Route path="/live" element={<LivePage />} />
            <Route path="/backtest" element={<BacktestPage />} />
            <Route path="*" element={<Navigate to="/live" replace />} />
          </Routes>
        </main>
      </div>
    </ToastProvider>
  )
}