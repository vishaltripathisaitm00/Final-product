"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { AuroraBackground } from "@/components/aether/aurora-bg";
import { PageTransition } from "@/components/aether/page-transition";
import { BottomTabBar } from "@/components/aether/bottom-tab-bar";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { startHealthPolling, stopHealthPolling } from "@/stores/systemHealth";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const token = window.localStorage.getItem("aether.token");
    if (!token) {
      router.replace("/sign-in");
    } else {
      setReady(true);
      startHealthPolling(30_000);
    }
    return () => stopHealthPolling();
  }, [router]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <SidebarProvider
      style={{
        "--sidebar-width": "16rem",
        "--sidebar-width-icon": "3.25rem",
        "--header-height": "calc(var(--spacing) * 14)",
      } as React.CSSProperties}
    >
      <AuroraBackground />
      <AppSidebar variant="inset" collapsible="icon" />
      <SidebarInset className="relative isolate overflow-hidden">
        {/* Sovereign Aurora — holographic grid backdrop across the whole shell */}
        <div className="holo-grid" aria-hidden />
        <div className="relative z-10 contents">
          <SiteHeader />
        </div>
        <div className="relative z-10 flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2">
            {/* Extra bottom padding on mobile so content clears the BottomTabBar */}
            <div className="flex flex-col gap-4 py-4 pb-20 md:gap-6 md:py-6 md:pb-6">
              <PageTransition>{children}</PageTransition>
            </div>
          </div>
        </div>
      </SidebarInset>
      {/* Mobile bottom navigation — only renders on sm–md screens */}
      <BottomTabBar />
    </SidebarProvider>
  );
}
