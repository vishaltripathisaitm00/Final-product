"use client";

import * as React from "react";
import Link from "next/link";
import { Activity, Bell, BellOff, Check, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { CommandSearch, SearchTrigger } from "@/components/command-search";
import { ModeToggle } from "@/components/mode-toggle";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useHealth, useNotifications, useCards } from "@/lib/api";
import { OrchestratorStatusPill } from "@/components/aether/orchestrator-feed";

// ─── Severity dot colour ────────────────────────────────────────────────────
function sevColor(sev: string): string {
  if (sev === "critical") return "var(--destructive)";
  if (sev === "high")     return "var(--warning)";
  if (sev === "medium")   return "var(--info)";
  return "var(--muted-foreground)";
}

function timeAgo(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "";
  const m = Math.round(ms / 60_000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

// ─── Notification Bell ──────────────────────────────────────────────────────
function NotificationBell() {
  const notif = useNotifications(20);
  const cards = useCards();

  // ── localStorage state (SSR-safe) ────────────────────────────────────────
  const [floatEnabled, setFloatEnabled] = React.useState(true);
  const [lastSeenAt, setLastSeenAt] = React.useState(0);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const stored = localStorage.getItem("aether.notifications.float");
    setFloatEnabled(stored !== "false");
    const ts = parseInt(localStorage.getItem("aether.notifications.lastSeenAt") ?? "0");
    // Default: treat anything older than 5 minutes as already-seen on first load
    setLastSeenAt(ts > 0 ? ts : Date.now() - 5 * 60_000);
  }, []);

  // ── Build unified feed ────────────────────────────────────────────────────
  type FeedItem = { id: string; title: string; severity: string; created_at?: string | null; body: string };

  const feed: FeedItem[] = React.useMemo(() => {
    const real = (notif.data?.items ?? []).map((n) => ({
      id: n.id,
      title: n.title ?? "Notification",
      severity: n.severity ?? "info",
      created_at: n.created_at,
      body: n.body ?? "",
    }));
    if (real.length > 0) return real;
    return (cards.data?.cards ?? []).slice(0, 15).map((c) => ({
      id: c.id,
      title: c.title,
      severity: c.severity,
      created_at: (c as Record<string, unknown>).created_at as string | undefined,
      body: `${c.status.replace(/_/g, " ")} · ${c.affected_service ?? "—"}`,
    }));
  }, [notif.data, cards.data]);

  // ── Unread count ──────────────────────────────────────────────────────────
  const unreadCount = React.useMemo(() => {
    if (lastSeenAt === 0) return 0;
    return feed.filter((n) => {
      const ts = n.created_at ? new Date(n.created_at).getTime() : 0;
      return ts > lastSeenAt;
    }).length;
  }, [feed, lastSeenAt]);

  // ── Float-toast new arrivals ──────────────────────────────────────────────
  const seenIdsRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    if (feed.length === 0) return;
    if (seenIdsRef.current.size === 0) {
      // First load — seed seen set without toasting
      feed.forEach((n) => seenIdsRef.current.add(n.id));
      return;
    }
    const fresh = feed.filter((n) => !seenIdsRef.current.has(n.id));
    fresh.forEach((n) => {
      seenIdsRef.current.add(n.id);
      if (!floatEnabled) return;
      const color = sevColor(n.severity);
      toast(n.title, {
        description: n.body || undefined,
        duration: 7_000,
        icon: (
          <span
            className="size-2 rounded-full shrink-0 mt-0.5"
            style={{ background: color, display: "inline-block" }}
          />
        ),
        action: {
          label: "View",
          onClick: () => { window.location.href = "/notifications"; },
        },
      });
    });
  }, [feed, floatEnabled]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const markAllSeen = React.useCallback(() => {
    const now = Date.now();
    setLastSeenAt(now);
    localStorage.setItem("aether.notifications.lastSeenAt", String(now));
  }, []);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) markAllSeen();
  };

  const toggleFloat = (val: boolean) => {
    setFloatEnabled(val);
    localStorage.setItem("aether.notifications.float", String(val));
    toast(val ? "Float alerts enabled" : "Float alerts paused", {
      duration: 2_000,
      icon: val ? <Bell className="size-3" /> : <BellOff className="size-3" />,
    });
  };

  const recent = feed.slice(0, 6);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-8 shrink-0"
          aria-label="Notifications"
        >
          <Bell className="size-4" />
          <AnimatePresence>
            {unreadCount > 0 && (
              <motion.span
                key="badge"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground leading-none"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </motion.span>
            )}
          </AnimatePresence>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[340px] p-0 shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b bg-muted/20">
          <div className="flex items-center gap-2">
            <Bell className="size-3.5 text-muted-foreground" />
            <span className="text-sm font-semibold">Notifications</span>
            {unreadCount > 0 && (
              <Badge variant="destructive" className="h-4 min-w-4 px-1 text-[10px] font-bold">
                {unreadCount}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-muted-foreground select-none">
              {floatEnabled ? "Alerts on" : "Alerts off"}
            </span>
            <Switch
              checked={floatEnabled}
              onCheckedChange={toggleFloat}
              className="scale-[0.7] origin-right"
              aria-label="Toggle float alerts"
            />
          </div>
        </div>

        {/* Float-alert info strip */}
        <AnimatePresence initial={false}>
          {!floatEnabled && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-muted/30 text-[10px] text-muted-foreground border-b">
                <BellOff className="size-3 shrink-0" />
                Float alerts are paused — toggle to re-enable popup notifications.
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Feed */}
        <div className="max-h-[320px] overflow-y-auto divide-y">
          {recent.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
              <Bell className="size-6 opacity-30 mb-2" />
              <p className="text-xs">You&apos;re all caught up</p>
            </div>
          ) : (
            recent.map((n) => {
              const isNew = n.created_at
                ? new Date(n.created_at).getTime() > lastSeenAt
                : false;
              return (
                <div
                  key={n.id}
                  className={`flex items-start gap-2.5 px-3 py-2.5 transition-colors hover:bg-muted/30 ${isNew ? "bg-primary/5" : ""}`}
                >
                  <span
                    className="size-1.5 rounded-full shrink-0 mt-1.5"
                    style={{ background: sevColor(n.severity) }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <p className="text-xs font-medium truncate flex-1">{n.title}</p>
                      {isNew && (
                        <span className="text-[9px] font-mono text-primary shrink-0">NEW</span>
                      )}
                    </div>
                    {n.body && (
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                        {n.body}
                      </p>
                    )}
                    {n.created_at && (
                      <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                        {timeAgo(n.created_at)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="border-t px-3 py-2 flex items-center justify-between bg-muted/10">
          <button
            type="button"
            onClick={markAllSeen}
            className="text-[10px] text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
          >
            <Check className="size-3" />
            Mark all read
          </button>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
          >
            View all
            <ChevronRight className="size-3" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ─── Site Header ────────────────────────────────────────────────────────────
export function SiteHeader() {
  const [searchOpen, setSearchOpen] = React.useState(false);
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

  const isOnline = health.data?.status === "ok" || health.data?.status === "healthy";
  const status = isOnline ? "online" : health.isError ? "offline" : "checking";
  const statusColor =
    status === "online"  ? "bg-success"     :
    status === "offline" ? "bg-destructive" : "bg-warning";

  return (
    <>
      <header className="aurora-edge flex h-(--header-height) shrink-0 items-center gap-2 material-chrome transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height) sticky top-0 z-30">
        <div className="flex w-full items-center gap-2 px-4 py-3 lg:gap-3 lg:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />

          <div className="flex-1 max-w-md">
            <SearchTrigger onClick={() => setSearchOpen(true)} />
          </div>

          <div className="ml-auto flex items-center gap-1.5">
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

            <div className="hidden md:flex items-center">
              <OrchestratorStatusPill />
            </div>

            <Button variant="ghost" size="sm" className="hidden sm:flex" asChild>
              <Link href="/activity">
                <Activity className="size-4" />
                <span className="ml-1.5">Live</span>
              </Link>
            </Button>

            {/* Notification Bell */}
            <NotificationBell />

            <ModeToggle />
          </div>
        </div>
      </header>
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
