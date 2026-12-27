export interface AuthUser {
  id: string
  email: string
  name?: string | null
  role: string
}

export interface AuthResponse {
  token: string
  user: AuthUser
}

const TOKEN_KEY = 'idxql_token'
const USER_KEY = 'idxql_user'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    if (!raw) return null
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

function setAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

async function authPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let message = res.statusText
    try {
      const data = await res.json()
      if (data && typeof data.detail === 'string') {
        message = data.detail
      }
    } catch {
      // ignore non-JSON error bodies
    }
    const err = new Error(message) as Error & { status?: number }
    err.status = res.status
    throw err
  }
  return res.json() as Promise<T>
}

export async function apiLogin(email: string, password: string): Promise<AuthResponse> {
  return authPost<AuthResponse>('/api/auth/login', { email, password })
}

export async function apiRegister(
  email: string,
  password: string,
  name?: string
): Promise<{ user: AuthUser }> {
  return authPost<{ user: AuthUser }>('/api/auth/register', { email, password, name })
}

export function saveAuth(token: string, user: AuthUser): void {
  setAuth(token, user)
}

export function logout(): void {
  clearAuth()
}
