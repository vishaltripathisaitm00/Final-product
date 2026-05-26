import { QueryClient } from "@tanstack/react-query";

export const REFRESH_MS = 2500;

export const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1_000,
      gcTime: 60_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});
