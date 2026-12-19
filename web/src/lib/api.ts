export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    const err = new Error(text || res.statusText)
    ;(err as Error & { status?: number }).status = res.status
    throw err
  }
  return res.json()
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    const err = new Error(text || res.statusText)
    ;(err as Error & { status?: number }).status = res.status
    throw err
  }
  return res.json()
}
