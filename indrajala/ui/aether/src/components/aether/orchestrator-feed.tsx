"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Zap, Pause, Play, Activity, CheckCircle2, XCircle,
  AlertTriangle, RefreshCw, Shield, Cpu, Radio, ToggleLeft,
} from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  useOrchestratorStatus,
  usePauseOrchestrator,
  useResumeOrchestrator,
  useSetOrchestratorMode,
} from "@/lib/api";

interface OrchestratorEvent {
  id: string;
  ts: string;
  type: string;
  card_id?: string;
  card_title?: string;
  severity?: string;
  message: string;
  data?: Record<string, unknown>;
}

const TYPE_CONFIG: Record<string, { color: string; icon: React.ElementType; label: string }> = {
  scan:         { color: "var(--primary)",     icon: Radio,         label: "SCAN" },
  pipeline:     { color: "var(--info)",        icon: Cpu,           label: "PIPELINE" },
  execute:      { color: "var(--success)",     icon: Play,          label: "EXECUTE" },
  verify:       { color: "var(--chart-3)",     icon: CheckCircle2,  label: "VERIFY" },
  auto_approve: { color: "var(--success)",     icon: Shield,        label: "AUTO-APPROVE" },
  complete:     { color: "var(--success)",     icon: CheckCircle2,  label: "COMPLETE" },
  rollback:     { color: "var(--warning)",     icon: RefreshCw,     label: "ROLLBACK" },
  error:        { color: "var(--destructive)", icon: XCircle,       label: "ERROR" },
  heartbeat:    { color: "var(--muted-foreground)", icon: Activity, label: "HEARTBEAT" },
  pause:        { color: "var(--warning)",     icon: Pause,         label: "PAUSED" },
  resume:       { color: "var(--success)",     icon: Play,          label: "RESUMED" },
};

const SEV_COLOR: Record<string, string> = {
  critical: "var(--destructive)",
  high:     "var(--warning)",
  medium:   "var(--info)",
  low:      "var(--muted-foreground)",
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.round(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}

interface Props {
  maxHeight?: string;
  showControls?: boolean;
  compact?: boolean;
}

export function OrchestratorFeed({ maxHeight = "380px", showControls = true, compact = false }: Props) {
  const [events, setEvents] = React.useState<OrchestratorEvent[]>([]);
  const [connected, setConnected] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const esRef = React.useRef<EventSource | null>(null);

  const status = useOrchestratorStatus();
  const pause  = usePauseOrchestrator();
  const resume = useResumeOrchestrator();
  const setMode = useSetOrchestratorMode();

  const orchStatus = status.data as {
    paused?: boolean; mode?: string;
    stats?: { cardsProcessed: number; commandsExecuted: number; autoApproved: number; errors: number; lastTick: string };
    uptime_seconds?: number;
  } | undefined;

  // Connect to SSE orchestrator feed
  React.useEffect(() => {
    const es = new EventSource("/api/v1/ai/orchestrator/feed");
    esRef.current = es;

    es.addEventListener("message", (e) => {
      try {
        const ev = JSON.parse(e.data) as OrchestratorEvent;
        setEvents((prev) => {
          const next = [...prev, ev].slice(-120); // keep last 120 events
          return next;
        });
        // Auto-scroll to bottom
        setTimeout(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        }, 50);
      } catch { /* skip malformed */ }
    });

    es.addEventListener("open", () => setConnected(true));
    es.addEventListener("error", () => setConnected(false));

    return () => { es.close(); setConnected(false); };
  }, []);

  const handlePause = async () => {
    try { await pause.mutateAsync(); toast.message("Orchestrator paused"); }
    catch { toast.error("Failed to pause"); }
  };

  const handleResume = async () => {
    try { await resume.mutateAsync(); toast.message("Orchestrator resumed"); }
    catch { toast.error("Failed to resume"); }
  };

  const handleMode = async (mode: "full" | "supervised" | "manual") => {
    try {
      await setMode.mutateAsync(mode);
      toast.success(`Autonomy → ${mode.toUpperCase()}`);
    } catch { toast.error("Failed to set mode"); }
  };

  const isPaused = orchStatus?.paused ?? false;
  const mode = (orchStatus?.mode ?? "full") as "full" | "supervised" | "manual";
  const stats = orchStatus?.stats;

  const MODE_COLOR = { full: "var(--success)", supervised: "var(--warning)", manual: "var(--muted-foreground)" } as const;

  return (
    <Card className="relative overflow-hidden">
      {/* Animated top accent */}
      <div
        className="absolute top-0 left-0 right-0 h-px"
        style={{
          background: isPaused
            ? "linear-gradient(90deg, transparent, var(--warning), transparent)"
            : `linear-gradient(90deg, transparent, ${MODE_COLOR[mode]}, transparent)`,
        }}
      />

      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Zap className="size-4 text-primary shrink-0" />
            <CardTitle className="text-sm">Neural Orchestrator</CardTitle>
            {/* Connection dot */}
            <span
              className="size-1.5 rounded-full shrink-0"
              style={{
                background: connected ? "var(--success)" : "var(--destructive)",
                boxShadow: connected ? "0 0 6px var(--success)" : "none",
                animation: connected ? "pulse 2s infinite" : "none",
              }}
            />
            <Badge
              variant="outline"
              className="font-mono text-[10px] h-5 px-1.5"
              style={{ borderColor: MODE_COLOR[mode], color: MODE_COLOR[mode] }}
            >
              {mode.toUpperCase()}
            </Badge>
            {isPaused && (
              <Badge variant="outline" className="font-mono text-[10px] h-5 px-1.5 text-warning border-warning">
                PAUSED
              </Badge>
            )}
          </div>

          {showControls && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Mode selector */}
              {(["full", "supervised", "manual"] as const).map((m) => (
                <Button
                  key={m}
                  size="sm"
                  variant={mode === m ? "default" : "outline"}
                  className="h-7 text-[11px] px-2"
                  style={mode === m ? { background: MODE_COLOR[m], color: "#fff" } : {}}
                  onClick={() => handleMode(m)}
                  disabled={setMode.isPending}
                >
                  {m === "full" ? "Full Auto" : m === "supervised" ? "Supervised" : "Manual"}
                </Button>
              ))}

              {/* Pause / Resume */}
              {isPaused ? (
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-[11px]" onClick={handleResume} disabled={resume.isPending}>
                  <Play className="size-3" /> Resume
                </Button>
              ) : (
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-[11px]" onClick={handlePause} disabled={pause.isPending}>
                  <Pause className="size-3" /> Pause
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Stats strip */}
        {stats && !compact && (
          <div className="flex items-center gap-4 mt-1 text-[10px] font-mono text-muted-foreground flex-wrap">
            <span>cards processed: <strong className="text-foreground">{stats.cardsProcessed}</strong></span>
            <span>commands executed: <strong className="text-foreground">{stats.commandsExecuted}</strong></span>
            <span>auto-approved: <strong className="text-success">{stats.autoApproved}</strong></span>
            {stats.errors > 0 && <span>errors: <strong className="text-destructive">{stats.errors}</strong></span>}
          </div>
        )}
      </CardHeader>

      <CardContent className="pt-0">
        <div
          ref={scrollRef}
          style={{ maxHeight, overflowY: "auto" }}
          className="space-y-0.5"
        >
          {events.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              <Activity className="size-5 mx-auto mb-2 opacity-40 animate-pulse" />
              Connecting to neural orchestrator…
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {events.map((ev) => {
                const cfg = TYPE_CONFIG[ev.type] ?? TYPE_CONFIG.heartbeat!;
                const Icon = cfg.icon;
                const isHeartbeat = ev.type === "heartbeat" || ev.type === "scan";
                if (compact && isHeartbeat) return null;
                return (
                  <motion.div
                    key={ev.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2 }}
                    className="flex items-start gap-2 py-1 px-1.5 rounded hover:bg-muted/20 transition-colors group"
                  >
                    <Icon
                      className="size-3 mt-0.5 shrink-0"
                      style={{ color: cfg.color }}
                    />
                    <div className="flex-1 min-w-0">
                      <p
                        className="text-[11px] leading-snug font-mono"
                        style={{ color: isHeartbeat ? "var(--muted-foreground)" : "var(--foreground)" }}
                      >
                        {ev.message}
                      </p>
                      {ev.card_title && !ev.message.includes(ev.card_title) && (
                        <p className="text-[10px] text-muted-foreground truncate">{ev.card_title}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ev.severity && (
                        <span
                          className="size-1.5 rounded-full"
                          style={{ background: SEV_COLOR[ev.severity] ?? "var(--muted-foreground)" }}
                        />
                      )}
                      <span className="text-[10px] text-muted-foreground font-mono opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                        {timeAgo(ev.ts)}
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Compact status pill for use in headers / sidebars ── */
export function OrchestratorStatusPill() {
  const status = useOrchestratorStatus();
  const orchStatus = status.data as { paused?: boolean; mode?: string } | undefined;
  const mode = orchStatus?.mode ?? "full";
  const isPaused = orchStatus?.paused ?? false;

  const COLOR = { full: "var(--success)", supervised: "var(--warning)", manual: "var(--muted-foreground)" } as const;
  const color = COLOR[mode as keyof typeof COLOR] ?? "var(--muted-foreground)";

  return (
    <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
      <span
        className="size-1.5 rounded-full"
        style={{
          background: isPaused ? "var(--warning)" : color,
          boxShadow: isPaused ? "none" : `0 0 5px ${color}`,
          animation: isPaused ? "none" : "pulse 2s infinite",
        }}
      />
      <span>
        {isPaused ? "PAUSED" : `AUTO · ${mode.toUpperCase()}`}
      </span>
      <ToggleLeft className="size-3 opacity-50" />
    </div>
  );
}
