"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity, Radio, Cpu, Play, CheckCircle2, XCircle,
  AlertTriangle, RefreshCw, Shield, RotateCcw, Zap,
  BarChart3, Terminal, Pause, Wifi, WifiOff, Search,
  Filter, ChevronDown, Bot,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

import { PageHeader } from "@/components/aether/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

// ─── Types ────────────────────────────────────────────────────────────────────
interface OrchestratorEvent {
  id: string; ts: string; type: string;
  card_id?: string; card_title?: string; severity?: string;
  message: string; data?: Record<string, unknown>;
}

// ─── Event type config ────────────────────────────────────────────────────────
const TYPE_CFG: Record<string, { icon: React.ElementType; color: string; label: string; bg: string }> = {
  scan:         { icon: Radio,        color: "var(--primary)",           label: "SCAN",        bg: "var(--primary)" },
  pipeline:     { icon: Cpu,          color: "var(--info)",              label: "PIPELINE",    bg: "var(--info)" },
  execute:      { icon: Terminal,     color: "var(--chart-2)",           label: "EXECUTE",     bg: "var(--chart-2)" },
  verify:       { icon: CheckCircle2, color: "var(--chart-3)",           label: "VERIFY",      bg: "var(--chart-3)" },
  auto_approve: { icon: Shield,       color: "var(--success)",           label: "AUTO-APPROVE", bg: "var(--success)" },
  complete:     { icon: CheckCircle2, color: "var(--success)",           label: "COMPLETE",    bg: "var(--success)" },
  rollback:     { icon: RotateCcw,    color: "var(--warning)",           label: "ROLLBACK",    bg: "var(--warning)" },
  error:        { icon: XCircle,      color: "var(--destructive)",       label: "ERROR",       bg: "var(--destructive)" },
  heartbeat:    { icon: Activity,     color: "var(--muted-foreground)",  label: "HEARTBEAT",   bg: "var(--muted-foreground)" },
  pause:        { icon: Pause,        color: "var(--warning)",           label: "PAUSED",      bg: "var(--warning)" },
  resume:       { icon: Play,         color: "var(--success)",           label: "RESUMED",     bg: "var(--success)" },
};
const DEFAULT_CFG = TYPE_CFG.heartbeat!;

const SEV_DOT: Record<string, string> = {
  critical: "var(--destructive)", high: "var(--warning)",
  medium: "var(--info)", low: "var(--muted-foreground)",
};

function timeAgo(iso: string) {
  try { return formatDistanceToNow(new Date(iso), { addSuffix: true }); } catch { return ""; }
}

// ─── Stats bar ────────────────────────────────────────────────────────────────
function StatsBar({ events }: { events: OrchestratorEvent[] }) {
  const counts = React.useMemo(() => {
    const c: Record<string, number> = {};
    events.forEach(e => { c[e.type] = (c[e.type] ?? 0) + 1; });
    return c;
  }, [events]);

  return (
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
      {[
        { label: "Total", value: events.length, icon: BarChart3, color: "var(--foreground)" },
        { label: "Pipeline", value: counts["pipeline"] ?? 0, icon: Cpu, color: "var(--info)" },
        { label: "Execute", value: counts["execute"] ?? 0, icon: Terminal, color: "var(--chart-2)" },
        { label: "Auto-Approve", value: counts["auto_approve"] ?? 0, icon: Shield, color: "var(--success)" },
        { label: "Complete", value: counts["complete"] ?? 0, icon: CheckCircle2, color: "var(--success)" },
        { label: "Errors", value: counts["error"] ?? 0, icon: XCircle, color: "var(--destructive)" },
      ].map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
          <div className="size-6 rounded flex items-center justify-center shrink-0"
            style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
            <Icon className="size-3" style={{ color }} />
          </div>
          <div>
            <p className="text-sm font-bold tabular-nums leading-none">{value}</p>
            <p className="text-[9px] text-muted-foreground mt-0.5 font-mono uppercase tracking-wider">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Event row ────────────────────────────────────────────────────────────────
function EventRow({ event, isNew }: { event: OrchestratorEvent; isNew: boolean }) {
  const cfg = TYPE_CFG[event.type] ?? DEFAULT_CFG;
  const Icon = cfg.icon;
  const isHeartbeat = event.type === "heartbeat" || event.type === "scan";

  return (
    <motion.div
      layout
      initial={isNew ? { opacity: 0, x: -12, backgroundColor: "color-mix(in srgb, var(--primary) 8%, transparent)" } : false}
      animate={{ opacity: 1, x: 0, backgroundColor: "transparent" }}
      transition={{ duration: 0.3 }}
      className={`cv-row flex items-start gap-3 px-4 py-2.5 hover:bg-muted/20 transition-colors group border-b border-border/30 last:border-0 ${isHeartbeat ? "opacity-50" : ""}`}
    >
      {/* type icon */}
      <div className="size-6 rounded-md flex items-center justify-center shrink-0 mt-0.5"
        style={{ background: `color-mix(in srgb, ${cfg.color} 15%, transparent)` }}>
        <Icon className="size-3" style={{ color: cfg.color }} />
      </div>

      {/* content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded"
            style={{ background: `color-mix(in srgb, ${cfg.color} 12%, transparent)`, color: cfg.color }}>
            {cfg.label}
          </span>
          {event.card_title && (
            <span className="text-[11px] text-muted-foreground font-mono truncate max-w-40">
              {event.card_title}
            </span>
          )}
          {event.severity && (
            <span className="size-1.5 rounded-full shrink-0"
              style={{ background: SEV_DOT[event.severity] ?? "var(--muted-foreground)" }} />
          )}
          {isNew && (
            <motion.span
              initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
              className="text-[9px] font-mono text-primary font-bold bg-primary/10 px-1 rounded">
              NEW
            </motion.span>
          )}
        </div>
        <p className="text-xs mt-0.5 font-mono leading-snug text-foreground/80 break-words">
          {event.message}
        </p>
        {event.data?.output != null && (
          <p className="text-[10px] font-mono text-muted-foreground mt-0.5 bg-muted/30 px-2 py-1 rounded truncate">
            {String(event.data.output).slice(0, 120)}
          </p>
        )}
      </div>

      {/* timestamp */}
      <span className="text-[9px] font-mono text-muted-foreground/50 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1 whitespace-nowrap">
        {new Date(event.ts).toLocaleTimeString()}
      </span>
    </motion.div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function ActivityPage() {
  const [events, setEvents] = React.useState<OrchestratorEvent[]>([]);
  const [connected, setConnected] = React.useState(false);
  const [newIds, setNewIds] = React.useState<Set<string>>(new Set());
  const [paused, setPaused] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [filterType, setFilterType] = React.useState("all");
  const [autoScroll, setAutoScroll] = React.useState(true);
  const pendingRef = React.useRef<OrchestratorEvent[]>([]);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const esRef = React.useRef<EventSource | null>(null);

  // SSE connection
  React.useEffect(() => {
    const es = new EventSource("/api/v1/ai/orchestrator/feed");
    esRef.current = es;
    es.addEventListener("open", () => setConnected(true));
    es.addEventListener("error", () => setConnected(false));
    es.addEventListener("message", (e) => {
      try {
        const ev = JSON.parse(e.data) as OrchestratorEvent;
        if (paused) { pendingRef.current.push(ev); return; }
        setEvents(prev => {
          const next = [ev, ...prev].slice(0, 500);
          return next;
        });
        setNewIds(prev => {
          const next = new Set(prev);
          next.add(ev.id);
          setTimeout(() => setNewIds(p => { const n = new Set(p); n.delete(ev.id); return n; }), 3000);
          return next;
        });
      } catch { /* skip malformed */ }
    });
    return () => { es.close(); setConnected(false); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // flush pending when unpaused
  React.useEffect(() => {
    if (!paused && pendingRef.current.length > 0) {
      const batch = pendingRef.current.splice(0);
      setEvents(prev => [...batch.reverse(), ...prev].slice(0, 500));
    }
  }, [paused]);

  // auto-scroll
  React.useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [events, autoScroll]);

  const filtered = React.useMemo(() => {
    let ev = events;
    if (filterType !== "all") ev = ev.filter(e => e.type === filterType);
    if (search) ev = ev.filter(e => e.message.toLowerCase().includes(search.toLowerCase()) || e.card_title?.toLowerCase().includes(search.toLowerCase()));
    return ev;
  }, [events, filterType, search]);

  const eventTypes = React.useMemo(() => [...new Set(events.map(e => e.type))].sort(), [events]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Activity"
        description="Real-time SSE stream from the neural orchestrator — every pipeline event, agent transition, and system signal."
        icon={Activity}
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              {connected ? (
                <><Wifi className="size-3 text-success" /><span className="text-success font-mono">LIVE</span></>
              ) : (
                <><WifiOff className="size-3 text-destructive" /><span className="text-destructive font-mono">DISCONNECTED</span></>
              )}
            </div>
            <Button
              variant={paused ? "default" : "outline"}
              size="sm"
              onClick={() => setPaused(p => !p)}
              className="gap-1.5"
            >
              {paused ? <><Play className="size-3" /> Resume ({pendingRef.current.length})</> : <><Pause className="size-3" /> Pause</>}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEvents([])}>
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
        }
      />

      <div className="px-4 lg:px-6 space-y-4">
        <StatsBar events={events} />

        {/* filter bar */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48 max-w-sm">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              placeholder="Search events…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="size-3.5 text-muted-foreground" />
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {eventTypes.map(t => (
                  <SelectItem key={t} value={t}>
                    {TYPE_CFG[t]?.label ?? t.toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <Label htmlFor="autoscroll" className="text-xs text-muted-foreground cursor-pointer">Auto-scroll</Label>
            <Switch id="autoscroll" checked={autoScroll} onCheckedChange={setAutoScroll} className="scale-75 origin-right" />
          </div>
          <span className="text-xs font-mono text-muted-foreground">{filtered.length} events</span>
        </div>

        {/* event feed */}
        <div className="rounded-xl border bg-card overflow-hidden">
          {/* live indicator header */}
          <div className="flex items-center gap-2 px-4 py-2 border-b bg-muted/10">
            <span className="relative flex size-2">
              {connected && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />}
              <span className={`relative inline-flex rounded-full size-2 ${connected ? "bg-success" : "bg-destructive"}`} />
            </span>
            <span className="text-[10px] font-mono text-muted-foreground">
              {connected ? "Receiving events from neural orchestrator" : "Reconnecting…"}
              {paused && <span className="ml-2 text-warning font-semibold">· PAUSED</span>}
            </span>
            <span className="ml-auto text-[10px] font-mono text-muted-foreground">{events.length} buffered</span>
          </div>

          <div ref={scrollRef} className="max-h-[520px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Bot className="size-8 opacity-20 mb-3 animate-pulse" />
                <p className="text-sm font-medium">
                  {connected ? "Waiting for events…" : "Connecting to orchestrator feed…"}
                </p>
                <p className="text-xs mt-1 opacity-60">Events stream in real-time as the orchestrator processes incidents</p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {filtered.map(ev => (
                  <EventRow key={ev.id} event={ev} isNew={newIds.has(ev.id)} />
                ))}
              </AnimatePresence>
            )}
          </div>

          {filtered.length > 0 && (
            <div className="border-t px-4 py-2 flex items-center justify-between bg-muted/5">
              <span className="text-[10px] font-mono text-muted-foreground">{filtered.length} events · last 500 buffered</span>
              <Button variant="ghost" size="sm" className="text-[10px] h-6 gap-1 font-mono"
                onClick={() => scrollRef.current && (scrollRef.current.scrollTop = scrollRef.current.scrollHeight)}>
                <ChevronDown className="size-3" /> Jump to bottom
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
