import { useQuery } from '@tanstack/react-query'
import { getHealth } from '../lib/api'

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => getHealth(signal),
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: 1,
  })
}
