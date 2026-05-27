"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider as NextThemeProvider } from "next-themes";
import { SidebarConfigProvider } from "@/contexts/sidebar-context";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Treat data as fresh for 60s so revisiting a page is instant
            staleTime: 60_000,
            // Keep cache 10 minutes — covers most "back" navigations
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnMount: false,        // serve from cache on remount
            refetchOnReconnect: "always", // but always refresh when network returns
            retry: (failureCount, error) => {
              // Don't retry 4xx — those won't get better
              const status = (error as { status?: number })?.status;
              if (status && status >= 400 && status < 500) return false;
              return failureCount < 2;
            },
            retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
          },
          mutations: {
            retry: 0,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={client}>
      <NextThemeProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem
        storageKey="aether.theme"
      >
        <SidebarConfigProvider>
          {children}
          <Toaster
            position="top-right"
            offset={16}
            duration={3200}
            toastOptions={{
              className: "glass",
            }}
          />
        </SidebarConfigProvider>
      </NextThemeProvider>
      {process.env.NODE_ENV !== "production" && (
        <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
      )}
    </QueryClientProvider>
  );
}
