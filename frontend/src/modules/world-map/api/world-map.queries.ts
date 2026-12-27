import { api } from "@/api";
import { qk } from "@/shared/queries/query-keys";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export function useWorldMapStatus(serverId: string) {
  return useQuery({
    queryKey: qk.worldMap.status(serverId),
    queryFn: () => api.worldMap.getStatus(serverId),
    // Install, config and render all move on without the page
    refetchInterval: (query) => (query.state.data?.state === "ready" ? false : 5_000),
    meta: { silent: true },
  });
}

export function useWorldMapTicket(serverId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.worldMap.ticket(serverId),
    queryFn: () => api.worldMap.openTicket(serverId),
    enabled,
    // A new ticket reloads the map, ask only when the page is opened
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    meta: { silent: true },
  });
}

export function useInstallWorldMapMutation(serverId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.worldMap.install(serverId),
    meta: { silent: true },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: qk.worldMap.status(serverId) }),
  });
}

export function useAcceptDownloadMutation(serverId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.worldMap.acceptDownload(serverId),
    meta: { silent: true },
    onSuccess: (status) => queryClient.setQueryData(qk.worldMap.status(serverId), status),
  });
}
