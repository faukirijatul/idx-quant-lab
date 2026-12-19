import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/lib/api'
import type { BacktestResult } from '@/types'

export function useBacktest() {
  return useQuery({
    queryKey: ['backtest'],
    queryFn: () => apiGet<BacktestResult>('/api/backtest'),
    retry: 1,
  })
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const res = await apiGet<Record<string, unknown>>('/api/health')
      return res
    },
    retry: 1,
  })
}
