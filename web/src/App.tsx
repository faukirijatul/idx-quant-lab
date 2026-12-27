import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Navbar from '@/components/Navbar'
import { ToastProvider } from '@/lib/toast'
import { useHealth } from '@/hooks/useBacktest'
import BacktestPage from '@/pages/BacktestPage'
import LivePage from '@/pages/LivePage'
import LoginPage from '@/pages/LoginPage'
import RegisterPage from '@/pages/RegisterPage'
import { getToken, getStoredUser, logout } from '@/lib/auth'

export default function App() {
  const health = useHealth()
  const location = useLocation()
  const navigate = useNavigate()
  const isLive = location.pathname === '/live'

  // legacy hash redirect
  useEffect(() => {
    const hash = window.location.hash.replace('#', '')
    if (hash === 'live' || hash === 'backtest') {
      navigate(`/${hash}`, { replace: true })
    }
  }, [navigate])

  const token = getToken()
  const user = getStoredUser()
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register'

  // Not logged in: only show auth pages; redirect all other routes to /login
  if (!token && !isAuthPage) {
    return <Navigate to="/login" replace />
  }

  // Auth pages branch
  if (isAuthPage) {
    return (
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </ToastProvider>
    )
  }

  // If health still loading while already authenticated
  if (health.isFetching || health.isLoading) {
    return (
      <ToastProvider>
        <div className="flex min-h-screen items-center justify-center">
          <div className="border-brand h-8 w-8 animate-spin rounded-full border-b-2"></div>
          <p className="mt-4 text-ink">Memuat dashboard...</p>
        </div>
      </ToastProvider>
    )
  }

  const backtestEnabled = !!health.data?.backtest_enabled

  const go = (view: 'backtest' | 'live') =>
    navigate(view === 'live' ? '/live' : '/backtest')

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <ToastProvider>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <Navbar
          activeView={isLive ? 'live' : 'backtest'}
          backtestEnabled={backtestEnabled}
          onTabChange={go}
          userEmail={user?.email ?? null}
          onLogout={handleLogout}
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
