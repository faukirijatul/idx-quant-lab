import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import Spinner from '@/components/ui/Spinner'
import { apiLogin, getToken, saveAuth } from '@/lib/auth'

export default function LoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (getToken()) return <Navigate to="/live" replace />

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await apiLogin(email.trim(), password)
      saveAuth(res.token, res.user)
      navigate('/live', { replace: true })
    } catch (err: any) {
      setError(err.message || 'Login gagal')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-canvas flex min-h-screen items-center justify-center p-4">
      <div className="bg-surface border-line shadow-card w-full max-w-md rounded-2xl border p-8">
        <div className="mb-6 flex items-center justify-center gap-3">
          <span className="bg-brand grid h-8 w-8 place-items-center rounded-lg">
            <span className="h-3.5 w-3.5 rounded-[3px] bg-white" />
          </span>
          <h1 className="text-ink text-xl font-bold">IDX Quant Lab</h1>
        </div>

        <h2 className="text-ink mb-1 text-center text-lg font-semibold">Masuk ke Dashboard</h2>
        <p className="text-muted mb-6 text-center text-sm">
          Masukkan email dan password untuk melanjutkan
        </p>

        {error && (
          <div className="bg-neg-soft text-neg border-neg/30 mb-4 rounded-lg border p-3 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4">
          <label className="text-muted text-sm">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mis. admin@idx-quant-lab.local"
              autoComplete="email"
              className="bg-canvas border-line focus:border-brand mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none"
              required
            />
          </label>

          <label className="text-muted text-sm">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className="bg-canvas border-line focus:border-brand mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none"
              required
            />
          </label>

          <button type="submit" className="btn-primary w-full inline-flex items-center justify-center gap-2" disabled={loading}>
            {loading ? (
              <>
                <Spinner />
                Memproses…
              </>
            ) : (
              'Masuk'
            )}
          </button>
        </form>

        <p className="text-faint mt-6 text-center text-[13px]">
          Pendaftaran akun baru hanya dilakukan oleh admin.{' '}
          <Link className="text-brand-dark font-semibold hover:underline" to="/register">
            Daftarkan user
          </Link>
        </p>
      </div>
    </div>
  )
}
