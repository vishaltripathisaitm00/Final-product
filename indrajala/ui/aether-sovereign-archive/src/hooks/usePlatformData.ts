import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useSSE } from "@/hooks/useSSE";

/**
 * Unified TanStack Query hook layer for INDRAJĀLA platform data.
 * Automating query invalidation upon receiving data change events via SSE.
 */
export function usePlatformData() {
  const queryClient = useQueryClient();

  // Invalidate relevant queries when SSE reports changes
  useSSE({
    url: "/sse/events",
    events: ["data_changed", "platform_sync", "incident_update"],
    onEvent: (payload) => {
      const type = payload.type || "";
      if (type === "data_changed" || type === "platform_sync" || type === "incident_update") {
        queryClient.invalidateQueries({ queryKey: ["platforms"] });
        queryClient.invalidateQueries({ queryKey: ["incidents"] });
        queryClient.invalidateQueries({ queryKey: ["events"] });
        queryClient.invalidateQueries({ queryKey: ["healings"] });
      }
    },
  });

  const platformsQuery = useQuery({
    queryKey: ["platforms"],
    queryFn: () => api.platforms(),
    staleTime: 30_000,
  });

  const incidentsQuery = useQuery({
    queryKey: ["incidents"],
    queryFn: () => api.incidents(),
    staleTime: 10_000,
  });

  const healingsQuery = useQuery({
    queryKey: ["healings"],
    queryFn: () => api.healings(),
    staleTime: 15_000,
  });

  const eventsQuery = useQuery({
    queryKey: ["events"],
    queryFn: () => api.events({ limit: 100 }),
    staleTime: 10_000,
  });

  // Mutator for connecting a platform
  const connectPlatformMutation = useMutation({
    mutationFn: api.connectPlatform,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platforms"] });
    },
  });

  // Mutator for disconnecting a platform
  const disconnectPlatformMutation = useMutation({
    mutationFn: api.disconnectPlatform,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platforms"] });
    },
  });

  // Mutator for resolving incident
  const resolveIncidentMutation = useMutation({
    mutationFn: api.resolveIncident,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["incidents"] });
    },
  });

  return {
    platforms: platformsQuery.data ?? [],
    platformsLoading: platformsQuery.isLoading,
    platformsError: platformsQuery.error,

    incidents: incidentsQuery.data ?? [],
    incidentsLoading: incidentsQuery.isLoading,
    incidentsError: incidentsQuery.error,

    healings: healingsQuery.data ?? [],
    healingsLoading: healingsQuery.isLoading,
    healingsError: healingsQuery.error,

    events: eventsQuery.data ?? [],
    eventsLoading: eventsQuery.isLoading,
    eventsError: eventsQuery.error,

    connectPlatform: connectPlatformMutation.mutateAsync,
    disconnectPlatform: disconnectPlatformMutation.mutateAsync,
    resolveIncident: resolveIncidentMutation.mutateAsync,
  };
}
