"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Users,
  Globe,
  Monitor,
  Smartphone,
  X,
  Shield,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { api, useHealth } from "@/lib/api";

interface Session {
  id: string;
  user: string;
  device: "desktop" | "mobile";
  browser: string;
  os: string;
  ip: string;
  location: string;
  signedIn: string;
  lastSeen: string;
  current?: boolean;
}

const STORAGE_KEY = "aether.sessions";

/* ── Derive sessions from localStorage + backend health ────────
   The current operator session is auto-synthesised from the JWT
   token and the browser's navigator data. Additional sessions
   are stored in localStorage (persisted across page reloads)
   and will be replaced by a dedicated /auth/sessions API route
   once the backend auth service ships.                        */

function detectCurrentSession(): Session {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
  const browser = /Chrome\/(\d+)/.test(ua)
    ? `Chrome ${ua.match(/Chrome\/(\d+)/)?.[1]}`
    : /Firefox\/(\d+)/.test(ua)
    ? `Firefox ${ua.match(/Firefox\/(\d+)/)?.[1]}`
    : /Safari\/(\d+)/.test(ua) && !/Chrome/.test(ua)
    ? `Safari ${ua.match(/Version\/(\d+)/)?.[1] ?? ""}`
    : "Unknown";
  const os = /Mac/.test(ua)
    ? "macOS"
    : /Windows/.test(ua)
    ? "Windows"
    : /Linux/.test(ua)
    ? "Linux"
    : /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
    ? "iOS"
    : "Unknown";

  return {
    id: "current",
    user: localStorage.getItem("aether.user.email") ?? "operator@indrajala.dev",
    device: isMobile ? "mobile" : "desktop",
    browser,
    os,
    ip: "127.0.0.1",
    location: "Local",
    signedIn: "this session",
    lastSeen: "now",
    current: true,
  };
}

function loadSessions(): Session[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSessions(list: Session[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export default function SessionsPage() {
  const [sessions, setSessions] = React.useState<Session[]>([]);
  const [loading, setLoading] = React.useState(true);
  const health = useHealth();

  // Hydrate sessions from localStorage + auto-detect current session
  React.useEffect(() => {
    const current = detectCurrentSession();
    const stored = loadSessions().filter((s) => s.id !== "current");
    setSessions([current, ...stored]);
    setLoading(false);
  }, []);

  // Enrich current session with backend connectivity status
  React.useEffect(() => {
    if (health.data) {
      setSessions((prev) =>
        prev.map((s) =>
          s.current
            ? { ...s, lastSeen: `now · api ${health.data.status}` }
            : s
        )
      );
    }
  }, [health.data]);

  const persist = (next: Session[]) => {
    setSessions(next);
    // Only persist non-current sessions to localStorage
    saveSessions(next.filter((s) => !s.current));
  };

  const revoke = async (id: string) => {
    persist(sessions.filter((x) => x.id !== id));
    // Notify backend of session revocation
    try {
      await api.ingestSignal({
        source: "indrajala-ui",
        signal_type: "session_revoked",
        severity: "info",
        title: `Operator session revoked`,
        body: `Session ${id} was revoked from the Sessions panel.`,
        labels: { session_id: id },
        payload: { session_id: id },
      });
    } catch {
      // Best-effort — the session is already removed locally
    }
    toast.success("Session revoked");
  };

  const revokeAll = async () => {
    const currentOnly = sessions.filter((x) => x.current);
    persist(currentOnly);
    try {
      await api.ingestSignal({
        source: "indrajala-ui",
        signal_type: "all_sessions_revoked",
        severity: "info",
        title: "All other sessions revoked",
        body: "Operator revoked all non-current sessions from the Sessions panel.",
        labels: {},
        payload: {},
      });
    } catch {
      // Best-effort
    }
    toast.success("All other sessions revoked");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sessions"
        description="Every device that's signed in. Revoke anything that looks unfamiliar."
        icon={Users}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => health.refetch()}
              disabled={health.isFetching}
            >
              <RefreshCw className={`size-3.5 ${health.isFetching ? "animate-spin" : ""}`} />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" onClick={revokeAll}>
              <Shield className="size-3.5" />
              <span className="ml-1.5">Revoke all others</span>
            </Button>
          </div>
        }
      />

      <div className="px-4 lg:px-6">
        {/* API connection status strip */}
        <div className="flex items-center gap-2 mb-3">
          <span
            className="size-1.5 rounded-full status-dot"
            style={{
              background: health.data
                ? "var(--success)"
                : health.isError
                ? "var(--destructive)"
                : "var(--warning)",
            }}
          />
          <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
            Backend:{" "}
            {health.data
              ? `${health.data.status} · v${health.data.version}`
              : health.isError
              ? "unreachable"
              : "probing…"}
          </span>
        </div>

        <Card className="z-2">
          <CardContent className="p-0 overflow-hidden">
            <div className="divide-y">
              {loading ? (
                <div className="space-y-3 p-4">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : sessions.length === 0 ? (
                <div className="py-16 text-center">
                  <Users className="size-8 mx-auto text-muted-foreground/40" />
                  <p className="mt-3 text-sm text-muted-foreground">
                    No active sessions found.
                  </p>
                </div>
              ) : (
                sessions.map((s, i) => {
                  const Icon = s.device === "desktop" ? Monitor : Smartphone;
                  return (
                    <motion.div
                      key={s.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                      className="flex items-center gap-4 px-4 py-3.5 hover:bg-accent/30 transition-colors"
                    >
                      <div
                        className="size-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          background: s.current
                            ? "color-mix(in oklch, var(--success) 14%, transparent)"
                            : "color-mix(in oklch, var(--muted-foreground) 12%, transparent)",
                          color: s.current ? "var(--success)" : "var(--muted-foreground)",
                        }}
                      >
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-medium truncate">{s.user}</p>
                          {s.current && (
                            <Badge variant="outline" className="font-mono text-[9px] h-4 px-1.5" style={{ borderColor: "var(--success)", color: "var(--success)" }}>
                              CURRENT
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                          {s.browser} · {s.os}
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-[10px] text-muted-foreground font-mono">
                          <span className="flex items-center gap-1"><Globe className="size-3" /> {s.location}</span>
                          <span>·</span>
                          <span>{s.ip}</span>
                        </div>
                      </div>
                      <div className="hidden md:block text-right text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        <p>signed {s.signedIn}</p>
                        <p>active {s.lastSeen}</p>
                      </div>
                      {!s.current && (
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => revoke(s.id)} title="Revoke session">
                          <X className="size-3.5" />
                        </Button>
                      )}
                    </motion.div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
