"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Activity, ExternalLink } from "lucide-react";
import { motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { CommandSearch, SearchTrigger } from "@/components/command-search";
import { ModeToggle } from "@/components/mode-toggle";
import { Badge } from "@/components/ui/badge";
import { useHealth } from "@/lib/api";

export function SiteHeader() {
  const [searchOpen, setSearchOpen] = React.useState(false);
  const router = useRouter();
  const health = useHealth();

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const status = health.data?.status === "healthy" ? "online" : health.isError ? "offline" : "checking";
  const statusColor =
    status === "online" ? "bg-success" : status === "offline" ? "bg-destructive" : "bg-warning";

  return (
    <>
      <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b backdrop-blur-md bg-background/70 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height) sticky top-0 z-30">
        <div className="flex w-full items-center gap-2 px-4 py-3 lg:gap-3 lg:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />

          <div className="flex-1 max-w-md">
            <SearchTrigger onClick={() => setSearchOpen(true)} />
          </div>

          <div className="ml-auto flex items-center gap-2">
            {/* Backend status pill */}
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-full glass text-xs"
            >
              <span className="relative flex">
                <span className={`absolute inline-flex h-2 w-2 rounded-full ${statusColor} opacity-75 animate-ping`} />
                <span className={`relative inline-flex h-2 w-2 rounded-full ${statusColor}`} />
              </span>
              <span className="text-muted-foreground font-medium">
                {status === "online" ? "API connected" : status === "offline" ? "API offline" : "Connecting…"}
              </span>
              {health.data?.version && (
                <Badge variant="outline" className="font-mono text-[10px] py-0 px-1.5 h-4">
                  v{health.data.version}
                </Badge>
              )}
            </motion.div>

            <Button variant="ghost" size="sm" className="hidden sm:flex" asChild>
              <Link href="/activity">
                <Activity className="size-4" />
                <span className="ml-1.5">Live</span>
              </Link>
            </Button>
            <ModeToggle />
          </div>
        </div>
      </header>
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
