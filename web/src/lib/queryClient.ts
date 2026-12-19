import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      refetchOnWindowFocus: false,
      retry: 2,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 2,
    },
  },
})
