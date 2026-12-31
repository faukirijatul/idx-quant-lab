import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/lib/api'
import type { LiveState, ScanRequest, ConfigUpdate, HoldingsUpdate, TradeRequest } from '@/types'

export function useLiveState() {
  const {
    data: state,
    isLoading: loading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['live-state'],
    queryFn: () => apiGet<LiveState>('/api/live/state'),
    retry: 2,
  })
  return { state, isLoading: loading, error, refetch }
}

export function useLiveHistory() {
  return useQuery({
    queryKey: ['live-history'],
    queryFn: () => apiGet<Record<string, unknown>[]>('/api/live/history'),
    retry: 1,
  })
}

export function useScan() {
  const scanMutation = useMutation({
    mutationFn: (body?: ScanRequest) => apiPost<LiveState>('/api/live/scan', body ?? {}),
    retry: 1,
  })
  return {
    scan: scanMutation.mutateAsync,
    isScanning: scanMutation.isPending,
    scanError: scanMutation.error,
  }
}

export function useConfig() {
  const qc = useQueryClient()
  const configMutation = useMutation({
    mutationFn: (body: ConfigUpdate) => apiPost<LiveState>('/api/live/config', body),
    onSuccess: (data) => {
      qc.setQueryData(['live-state'], data)
    },
    retry: 1,
  })
  return {
    updateConfig: configMutation.mutateAsync,
    isUpdating: configMutation.isPending,
    configError: configMutation.error,
  }
}

export function useHoldings() {
  const qc = useQueryClient()
  const holdingsMutation = useMutation({
    mutationFn: (body: HoldingsUpdate) => apiPost<LiveState>('/api/live/holdings', body),
    onSuccess: (data) => {
      qc.setQueryData(['live-state'], data)
    },
    retry: 1,
  })
  return {
    updateHoldings: holdingsMutation.mutateAsync,
    isSaving: holdingsMutation.isPending,
    holdingsError: holdingsMutation.error,
  }
}

export function useBuyHolding() {
  const qc = useQueryClient()
  const buyMutation = useMutation({
    mutationFn: (body: TradeRequest) => apiPost<LiveState>('/api/live/buy', body),
    onSuccess: (data) => {
      qc.setQueryData(['live-state'], data)
    },
    retry: 0,
  })
  return {
    buyHolding: buyMutation.mutateAsync,
    isBuying: buyMutation.isPending,
    buyError: buyMutation.error,
  }
}

export function useSellHolding() {
  const qc = useQueryClient()
  const sellMutation = useMutation({
    mutationFn: (body: TradeRequest) => apiPost<LiveState>('/api/live/sell', body),
    onSuccess: (data) => {
      qc.setQueryData(['live-state'], data)
    },
    retry: 0,
  })
  return {
    sellHolding: sellMutation.mutateAsync,
    isSelling: sellMutation.isPending,
    sellError: sellMutation.error,
  }
}

export function useTelegramTest() {
  const tgMutation = useMutation({
    mutationFn: (body: { type: string }) =>
      apiPost<Record<string, unknown>>('/api/telegram/test', body),
    retry: 1,
  })
  return {
    test: tgMutation.mutateAsync,
    isTesting: tgMutation.isPending,
    tgError: tgMutation.error,
  }
}
