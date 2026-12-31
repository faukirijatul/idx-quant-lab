import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Spinner from '@/components/ui/Spinner'
import { apiRegister, getToken, getStoredUser } from '@/lib/auth'
import { useToast } from '@/lib/toast'

export default function RegisterPage() {
  const navigate = useNavigate()
  const { show } = useToast()
  const token = getToken()
  const user = getStoredUser()

  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)

  // Only an admin may register other users. If the logged-in user is not admin,
  // the backend rejects the call with 403 anyway.
  if (!token) {
    return (
      <div className="bg-canvas flex min-h-screen items-center justify-center p-4">
        <div className="bg-surface border-line shadow-card w-full max-w-md rounded-2xl border p-8 text-center">
          <h2 className="text-ink mb-3 text-xl font-bold">Daftar Akun</h2>
          <p className="text-muted mb-5 text-sm">
            Hanya admin yang bisa mendaftarkan user baru.{' '}
            <Link className="text-brand font-semibold hover:underline" to="/login">
              Login sebagai admin dulu
            </Link>
          </p>
          <Link className="text-faint hover:text-brand text-sm underline" to="/login">
            Kembali
          </Link>
        </div>
      </div>
    )
  }

  if (user && user.role !== 'admin') {
    return (
      <div className="bg-canvas flex min-h-screen items-center justify-center p-4">
        <div className="bg-surface border-line shadow-card w-full max-w-md rounded-2xl border p-8 text-center">
          <h2 className="text-ink mb-3 text-xl font-bold">Daftar Akun</h2>
          <p className="text-neg mb-5 text-sm">
            Akun kamu bukan admin ({user.email}) - hanya admin yang bisa mendaftarkan user baru.
          </p>
          <Link className="text-brand hover:underline text-sm font-semibold" to="/live">
            Kembali ke dashboard
          </Link>
        </div>
      </div>
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (!password || password !== confirm) {
        show('Password dan konfirmasi password tidak sesuai', 'error')
        return
      }
      const res = await apiRegister(email.trim(), password, name || undefined)
      show('Akun berhasil didaftarkan: ' + res.user.email, 'info')
      navigate('/login', { replace: true })
    } catch (err: any) {
      show('Gagal mendaftarkan akun: ' + (err.message || 'unknown error'), 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-canvas flex min-h-screen items-center justify-center p-4">
      <div className="bg-surface border-line shadow-card w-full max-w-md rounded-2xl border p-8">
        <h2 className="text-ink mb-1 text-center text-xl font-bold">Daftar Akun</h2>
        <p className="text-muted mb-6 text-center text-sm">
          Admin ({user?.email}): daftarkan user baru
        </p>

        <form onSubmit={handleSubmit} className="grid gap-4">
          <label className="text-muted text-sm">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mis. userbaru@idx-quant-lab.local"
              autoComplete="email"
              className="bg-canvas border-line focus:border-brand mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none"
              required
            />
          </label>

          <label className="text-muted text-sm">
            Nama (opsional)
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama Lengkap"
              autoComplete="name"
              className="bg-canvas border-line focus:border-brand mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none"
            />
          </label>

          <label className="text-muted text-sm">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              className="bg-canvas border-line focus:border-brand mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none"
              required
            />
          </label>

          <label className="text-muted text-sm">
            Konfirmasi Password
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              className="bg-canvas border-line focus:border-brand mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none"
              required
            />
          </label>

          <button type="submit" className="btn-primary w-full inline-flex items-center justify-center gap-2" disabled={loading}>
            {loading ? (
              <>
                <Spinner />
                Mendaftar…
              </>
            ) : (
              'Daftar'
            )}
          </button>
        </form>

        <p className="text-faint mt-5 text-center text-sm">
          <Link className="hover:text-brand underline" to="/live">
            Kembali ke dashboard
          </Link>
        </p>
      </div>
    </div>
  )
}
