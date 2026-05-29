"use client";

import * as React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck, Check, X, Clock, Play, Loader2, Terminal,
  CheckCircle2, Zap, AlertTriangle, RotateCcw, Info,
  ChevronDown, ChevronUp, Eye, Bot, Filter, Search,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  useCards, useApproveAction, useRejectAction,
  useKanbanStories,
} from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────
type CardItem = {
  id: string; title: string; severity: string; status: string;
  risk_score: number; affected_cluster?: string | null;
  affected_namespace?: string | null; affected_service?: string | null;
  suggested_fix?: string | null;
};

type StoryEvent = {
  ts: string; stage: string; message: string;
  type: "info" | "execute" | "approve" | "error" | "complete" | "rollback";
};

type KanbanStory = {
  id: string; card_id: string; title: string; description: string;
  severity: string; card_type: string; status: string; column: string;
  affected_service: string | null; affected_namespace: string | null;
  root_cause: string | null; resolution: string | null;
  commands_executed: string[]; timeline: StoryEvent[];
  auto_approved: boolean; ai_analysis: string | null;
  created_at: string; updated_at: string; resolved_at: string | null;
};

// ─── Severity config ──────────────────────────────────────────────────────────
const SEV_COLOR: Record<string, string> = {
  critical: "var(--destructive)", high: "var(--warning)",
  medium: "var(--info)", low: "var(--muted-foreground)",
};

const SEV_BG: Record<string, string> = {
  critical: "color-mix(in srgb, var(--destructive) 10%, transparent)",
  high: "color-mix(in srgb, var(--warning) 10%, transparent)",
  medium: "color-mix(in srgb, var(--info) 10%, transparent)",
  low: "color-mix(in srgb, var(--muted-foreground) 10%, transparent)",
};

// ─── Timeline event icon ──────────────────────────────────────────────────────
const TIMELINE_ICONS: Record<StoryEvent["type"], React.ElementType> = {
  info: Info, execute: Terminal, approve: CheckCircle2,
  error: AlertTriangle, complete: CheckCircle2, rollback: RotateCcw,
};

const TIMELINE_COLORS: Record<StoryEvent["type"], string> = {
  info: "var(--muted-foreground)", execute: "var(--chart-2)",
  approve: "var(--success)", error: "var(--destructive)",
  complete: "var(--success)", rollback: "var(--warning)",
};

// ─── Stats bar ────────────────────────────────────────────────────────────────
function StatsBar({
  pendingCount, autoApprovedCount, resolvedCount,
}: { pendingCount: number; autoApprovedCount: number; resolvedCount: number }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {[
        { label: "Awaiting Human Review", value: pendingCount, icon: Clock, color: "var(--warning)" },
        { label: "Auto-Approved (Full Mode)", value: autoApprovedCount, icon: Zap, color: "var(--success)" },
        { label: "Resolved / Closed", value: resolvedCount, icon: CheckCircle2, color: "var(--chart-3)" },
      ].map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <div className="size-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
            <Icon className="size-4" style={{ color }} />
          </div>
          <div>
            <p className="text-xl font-bold tabular-nums leading-none">{value}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5 font-mono uppercase tracking-wider">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Auto-bypass story card ───────────────────────────────────────────────────
function AutoBypassStoryCard({ story, onClick }: { story: KanbanStory; onClick: () => void }) {
  const sevColor = SEV_COLOR[story.severity] ?? "var(--muted-foreground)";
  const statusLabel = story.status === "closed" ? "RESOLVED" : story.status.replace("_", " ").toUpperCase();

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="overflow-hidden relative cursor-pointer group hover:border-primary/40 transition-colors" onClick={onClick}>
        {/* left accent bar */}
        <div className="absolute top-0 left-0 bottom-0 w-1 rounded-l-xl" style={{ background: sevColor }} />
        <CardContent className="pl-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger>
                      <div className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold"
                        style={{ background: "color-mix(in srgb, var(--success) 12%, transparent)", color: "var(--success)" }}>
                        <Zap className="size-2.5" />
                        AUTO-APPROVED
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>PolicyAgent bypassed approval gate (full-autonomy mode)</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <Badge variant="outline" className="font-mono text-[9px] uppercase h-5"
                  style={{ borderColor: sevColor, color: sevColor }}>
                  {story.severity}
                </Badge>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded"
                  style={{ background: "color-mix(in srgb, var(--primary) 10%, transparent)", color: "var(--primary)" }}>
                  {statusLabel}
                </span>
                <span className="text-[9px] font-mono text-muted-foreground ml-auto">
                  {formatDistanceToNow(new Date(story.created_at), { addSuffix: true })}
                </span>
              </div>
              <h3 className="text-sm font-semibold leading-snug group-hover:text-primary transition-colors">{story.title}</h3>
              {story.root_cause && (
                <p className="text-[11px] font-mono text-muted-foreground mt-1 line-clamp-1">
                  Root cause: {story.root_cause}
                </p>
              )}
              <div className="flex items-center gap-3 mt-2">
                {story.affected_service && (
                  <span className="text-[10px] font-mono text-muted-foreground/70">
                    {story.affected_namespace ?? "—"}/{story.affected_service}
                  </span>
                )}
                <span className="text-[10px] font-mono text-muted-foreground/70">
                  {story.commands_executed.length} cmd{story.commands_executed.length !== 1 ? "s" : ""}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground/70">
                  {story.timeline.length} events
                </span>
              </div>
            </div>
            <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 text-xs opacity-0 group-hover:opacity-100 transition-opacity">
              <Eye className="size-3.5" />
              Audit Trail
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── Story detail sheet ───────────────────────────────────────────────────────
function StoryAuditSheet({ story, open, onClose }: { story: KanbanStory | null; open: boolean; onClose: () => void }) {
  if (!story) return null;
  return (
    <Sheet open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader className="mb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-mono font-bold"
              style={{ background: "color-mix(in srgb, var(--success) 12%, transparent)", color: "var(--success)" }}>
              <Zap className="size-3" />
              AUTO-APPROVED
            </div>
            <Badge variant="outline" className="font-mono text-[9px]"
              style={{ borderColor: SEV_COLOR[story.severity], color: SEV_COLOR[story.severity] }}>
              {story.severity.toUpperCase()}
            </Badge>
          </div>
          <SheetTitle className="text-base font-semibold leading-snug mt-2">{story.title}</SheetTitle>
          <p className="text-xs text-muted-foreground">{story.description}</p>
        </SheetHeader>

        <div className="space-y-4">
          {/* Root cause */}
          {story.root_cause && (
            <div className="rounded-xl border p-3"
              style={{ background: "color-mix(in srgb, var(--warning) 8%, transparent)", borderColor: "color-mix(in srgb, var(--warning) 25%, transparent)" }}>
              <div className="flex items-center gap-2 mb-1.5">
                <AlertTriangle className="size-3.5 text-warning" style={{ color: "var(--warning)" }} />
                <span className="text-[10px] font-mono font-semibold uppercase tracking-wider" style={{ color: "var(--warning)" }}>Root Cause</span>
              </div>
              <p className="text-xs font-mono leading-relaxed">{story.root_cause}</p>
            </div>
          )}

          {/* Auto-approve audit notice */}
          <div className="rounded-xl border p-3"
            style={{ background: "color-mix(in srgb, var(--success) 8%, transparent)", borderColor: "color-mix(in srgb, var(--success) 25%, transparent)" }}>
            <div className="flex items-center gap-2 mb-1.5">
              <Zap className="size-3.5" style={{ color: "var(--success)" }} />
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider" style={{ color: "var(--success)" }}>PolicyAgent Decision</span>
            </div>
            <p className="text-xs font-mono leading-relaxed text-muted-foreground">
              Orchestrator running in <strong className="text-foreground">full-autonomy mode</strong>. PolicyAgent validated
              sandbox test results and auto-approved all remediation actions. No human approval was required.
              Approval gate bypassed at {story.updated_at ? new Date(story.updated_at).toLocaleString() : "—"}.
            </p>
          </div>

          {/* Resolution */}
          {story.resolution && (
            <div className="rounded-xl border p-3 bg-muted/20">
              <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Resolution</p>
              <p className="text-xs font-mono leading-relaxed">{story.resolution}</p>
            </div>
          )}

          {/* Commands executed */}
          {story.commands_executed.length > 0 && (
            <div className="rounded-xl border overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 border-b bg-muted/10">
                <Terminal className="size-3.5 text-muted-foreground" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  Commands Executed ({story.commands_executed.length})
                </span>
              </div>
              <div className="divide-y divide-border/40">
                {story.commands_executed.map((cmd, i) => (
                  <div key={i} className="px-3 py-2 font-mono text-[11px] bg-black/20 text-foreground/80">{cmd}</div>
                ))}
              </div>
            </div>
          )}

          {/* Timeline */}
          {story.timeline.length > 0 && (
            <div className="rounded-xl border overflow-hidden">
              <div className="px-3 py-2 border-b bg-muted/10">
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  Audit Timeline ({story.timeline.length} events)
                </span>
              </div>
              <div className="relative">
                <div className="absolute left-6 top-0 bottom-0 w-px bg-border/40" />
                <div className="py-2 space-y-0">
                  {story.timeline.map((ev, i) => {
                    const Icon = TIMELINE_ICONS[ev.type] ?? Info;
                    const color = TIMELINE_COLORS[ev.type] ?? "var(--muted-foreground)";
                    return (
                      <div key={i} className="relative flex items-start gap-3 px-3 py-2 hover:bg-muted/10 transition-colors">
                        <div className="size-5 rounded-full flex items-center justify-center shrink-0 z-10 mt-0.5"
                          style={{ background: `color-mix(in srgb, ${color} 15%, var(--card))`, border: `1px solid color-mix(in srgb, ${color} 30%, transparent)` }}>
                          <Icon className="size-2.5" style={{ color }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[9px] font-mono font-semibold" style={{ color }}>
                              {ev.stage}
                            </span>
                            <span className="text-[9px] font-mono text-muted-foreground/50 ml-auto whitespace-nowrap">
                              {new Date(ev.ts).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-foreground/80 leading-snug mt-0.5">{ev.message}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* AI Analysis */}
          {story.ai_analysis && (
            <div className="rounded-xl border overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 border-b bg-muted/10">
                <Bot className="size-3.5 text-muted-foreground" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">AI Analysis</span>
              </div>
              <div className="p-3 max-h-60 overflow-y-auto">
                <pre className="text-[11px] font-mono leading-relaxed whitespace-pre-wrap text-foreground/80">
                  {story.ai_analysis}
                </pre>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Human-approval card ──────────────────────────────────────────────────────
type ApprovalState = "pending" | "approved" | "rejected" | "executing" | "executed";

function HumanApprovalCard({
  card, onApprove, onReject, approving, rejecting,
}: {
  card: CardItem; onApprove: (id: string) => void; onReject: (id: string) => void;
  approving: boolean; rejecting: boolean;
}) {
  const [state, setState] = React.useState<ApprovalState>("pending");
  const [execOutput, setExecOutput] = React.useState("");
  const [expanded, setExpanded] = React.useState(false);
  const outputRef = React.useRef<HTMLDivElement>(null);
  const sevColor = SEV_COLOR[card.severity] ?? "var(--muted-foreground)";

  const executeRollout = async () => {
    setState("executing");
    setExecOutput("");
    setExpanded(true);
    try {
      const tok = typeof window !== "undefined"
        ? (window.localStorage.getItem("aether.token") ?? "") : "";
      const res = await fetch("/api/v1/ai/chat-stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify({
          prompt: `You are RolloutAgent in INDRAJALA. Execute approved remediation for card "${card.title}".
${card.suggested_fix ? `Approved fix:\n${card.suggested_fix}` : "Generate kubectl/helm commands to remediate this incident."}
Provide exact commands in bash code blocks. Be decisive and act now.`,
          selectedModel: "auto",
        }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          const clean = line.trim();
          if (!clean.startsWith("data: ")) continue;
          try {
            const d = JSON.parse(clean.slice(6));
            if (d.type === "token") {
              setExecOutput(p => p + d.token);
              if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
            }
          } catch { /* skip */ }
        }
      }
      setState("executed");
      toast.success("Rollout commands generated — review and execute via Narada");
    } catch (e) {
      toast.error(`Rollout dispatch failed: ${e instanceof Error ? e.message : String(e)}`);
      setState("approved");
    }
  };

  if (state === "rejected") return null;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, scale: 0.96 }}
      transition={{ ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="overflow-hidden relative">
        <div className="absolute top-0 left-0 bottom-0 w-1 rounded-l-xl"
          style={{ background: state === "approved" || state === "executing" || state === "executed" ? "var(--success)" : sevColor }} />
        <CardContent className="pl-6 py-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                {state === "pending" && (
                  <Badge variant="outline" className="font-mono text-[9px]" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
                    <Clock className="size-2.5 mr-1" /> AWAITING HUMAN APPROVAL
                  </Badge>
                )}
                {(state === "approved" || state === "executing") && (
                  <Badge variant="outline" className="font-mono text-[9px]" style={{ borderColor: "var(--success)", color: "var(--success)" }}>
                    <CheckCircle2 className="size-2.5 mr-1" /> HUMAN APPROVED
                  </Badge>
                )}
                {state === "executed" && (
                  <Badge variant="outline" className="font-mono text-[9px]" style={{ borderColor: "var(--success)", color: "var(--success)" }}>
                    <CheckCircle2 className="size-2.5 mr-1" /> ROLLOUT DISPATCHED
                  </Badge>
                )}
                <Badge variant="outline" className="font-mono text-[9px]"
                  style={{ borderColor: sevColor, color: sevColor }}>
                  {card.severity.toUpperCase()}
                </Badge>
                <span className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">
                  risk · {card.risk_score}
                </span>
              </div>
              <Link href={`/cards/${card.id}`}>
                <h3 className="text-sm font-semibold hover:text-primary transition-colors">{card.title}</h3>
              </Link>
              {card.affected_service && (
                <p className="text-[11px] text-muted-foreground font-mono mt-1">
                  {card.affected_cluster ?? "—"}/{card.affected_namespace ?? "—"}/{card.affected_service}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {state === "pending" && (
                <>
                  <Button variant="outline" size="sm" onClick={() => { setState("rejected"); onReject(card.id); }}
                    disabled={rejecting || approving}>
                    <X className="size-3.5" /><span className="ml-1.5">Reject</span>
                  </Button>
                  <Button size="sm" onClick={() => { setState("approved"); onApprove(card.id); }}
                    disabled={approving || rejecting}
                    style={{ background: "var(--success)", color: "var(--primary-foreground)" }}>
                    <Check className="size-3.5" /><span className="ml-1.5">Approve</span>
                  </Button>
                </>
              )}
              {state === "approved" && (
                <Button size="sm" variant="outline" className="gap-1.5" onClick={executeRollout}>
                  <Play className="size-3.5" /> Execute Rollout
                </Button>
              )}
              {state === "executing" && (
                <Button size="sm" variant="outline" disabled>
                  <Loader2 className="size-3.5 animate-spin" /><span className="ml-1.5">Running…</span>
                </Button>
              )}
              {(state === "executing" || state === "executed") && (
                <Button variant="ghost" size="sm" onClick={() => setExpanded(v => !v)}>
                  {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </Button>
              )}
            </div>
          </div>

          <AnimatePresence>
            {(state === "executing" || state === "executed") && expanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden mt-4"
              >
                <div className="rounded-xl border overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b bg-muted/20">
                    <Terminal className="size-3.5 text-muted-foreground" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      RolloutAgent Output
                    </span>
                    {state === "executing"
                      ? <Loader2 className="size-3 animate-spin text-primary ml-auto" />
                      : <CheckCircle2 className="size-3 ml-auto" style={{ color: "var(--success)" }} />}
                  </div>
                  <div ref={outputRef} className="bg-black/50 max-h-[200px] overflow-y-auto p-3">
                    <pre className="text-[11px] font-mono text-foreground/90 whitespace-pre-wrap leading-relaxed">
                      {execOutput || "Initializing RolloutAgent…"}
                      {state === "executing" && (
                        <motion.span className="inline-block w-1.5 h-3 bg-primary ml-0.5 align-middle"
                          animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 0.8, repeat: Infinity }} />
                      )}
                    </pre>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function ApprovalsPage() {
  const cards = useCards();
  const stories = useKanbanStories();
  const approve = useApproveAction();
  const reject = useRejectAction();
  const [selectedStory, setSelectedStory] = React.useState<KanbanStory | null>(null);
  const [storySearch, setStorySearch] = React.useState("");
  const [storySevFilter, setStorySevFilter] = React.useState("all");

  const allStories = (stories.data?.stories ?? []) as KanbanStory[];
  const queue = (cards.data?.cards ?? []).filter(c => c.status === "awaiting_approval");
  const autoApproved = allStories.filter(s => s.auto_approved);
  const resolved = allStories.filter(s => s.status === "closed" || s.status === "failed");

  const filteredAutoApproved = React.useMemo(() => {
    let s = autoApproved;
    if (storySevFilter !== "all") s = s.filter(x => x.severity === storySevFilter);
    if (storySearch) {
      const q = storySearch.toLowerCase();
      s = s.filter(x => x.title.toLowerCase().includes(q) || x.root_cause?.toLowerCase().includes(q));
    }
    return s;
  }, [autoApproved, storySevFilter, storySearch]);

  return (
    <TooltipProvider>
      <div className="space-y-6">
        <PageHeader
          title="Approval Gate"
          description="Human-in-the-loop oversight plus full audit trail of PolicyAgent autonomous decisions."
          icon={ShieldCheck}
          actions={
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono"
                style={{ background: queue.length > 0 ? "color-mix(in srgb, var(--warning) 8%, transparent)" : "transparent",
                  borderColor: queue.length > 0 ? "color-mix(in srgb, var(--warning) 30%, transparent)" : "var(--border)" }}>
                <Clock className="size-3" style={{ color: queue.length > 0 ? "var(--warning)" : "var(--muted-foreground)" }} />
                <span style={{ color: queue.length > 0 ? "var(--warning)" : "var(--muted-foreground)" }}>
                  {queue.length} pending
                </span>
              </div>
            </div>
          }
        />

        <div className="px-4 lg:px-6 space-y-4">
          <StatsBar
            pendingCount={queue.length}
            autoApprovedCount={autoApproved.length}
            resolvedCount={resolved.length}
          />

          <Tabs defaultValue={queue.length > 0 ? "queue" : "autonomous"}>
            <TabsList className="h-9">
              <TabsTrigger value="queue" className="text-xs gap-1.5">
                <Clock className="size-3" />
                Human Queue
                {queue.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold"
                    style={{ background: "var(--warning)", color: "var(--primary-foreground)" }}>
                    {queue.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="autonomous" className="text-xs gap-1.5">
                <Zap className="size-3" />
                Auto-Approved Audit
                {autoApproved.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold"
                    style={{ background: "var(--success)", color: "var(--primary-foreground)" }}>
                    {autoApproved.length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            {/* ── Human approval queue ── */}
            <TabsContent value="queue" className="mt-4 space-y-3">
              {cards.isLoading ? (
                Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
              ) : queue.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="py-16 text-center">
                    <ShieldCheck className="size-8 mx-auto text-muted-foreground/30 mb-3" />
                    <p className="text-sm font-medium text-muted-foreground">No pending human approvals</p>
                    <p className="text-xs text-muted-foreground/60 mt-1">
                      The orchestrator is operating within full-autonomy. Check the Auto-Approved tab for audit records.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <AnimatePresence mode="popLayout">
                  {queue.map(c => (
                    <HumanApprovalCard
                      key={c.id} card={c as CardItem}
                      approving={approve.isPending} rejecting={reject.isPending}
                      onApprove={async id => {
                        try { await approve.mutateAsync(id); toast.success("Approved — click Execute Rollout to dispatch"); }
                        catch { toast.error("Failed to approve"); }
                      }}
                      onReject={async id => {
                        try { await reject.mutateAsync({ approvalId: id }); toast.success("Rejected"); }
                        catch { toast.error("Failed to reject"); }
                      }}
                    />
                  ))}
                </AnimatePresence>
              )}
            </TabsContent>

            {/* ── Auto-approved audit tab ── */}
            <TabsContent value="autonomous" className="mt-4 space-y-3">
              {/* filter bar */}
              <div className="flex items-center gap-3 flex-wrap">
                <div className="relative flex-1 min-w-48 max-w-xs">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search auto-approved stories…"
                    value={storySearch}
                    onChange={e => setStorySearch(e.target.value)}
                    className="w-full h-8 pl-8 pr-3 rounded-md border bg-background text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Filter className="size-3.5 text-muted-foreground" />
                  <select
                    value={storySevFilter}
                    onChange={e => setStorySevFilter(e.target.value)}
                    className="h-8 px-2 rounded-md border bg-background text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary/50"
                  >
                    <option value="all">All severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <span className="text-xs font-mono text-muted-foreground ml-auto">
                  {filteredAutoApproved.length} record{filteredAutoApproved.length !== 1 ? "s" : ""}
                </span>
              </div>

              {stories.isLoading ? (
                Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
              ) : filteredAutoApproved.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="py-16 text-center">
                    <Zap className="size-8 mx-auto text-muted-foreground/30 mb-3" />
                    <p className="text-sm font-medium text-muted-foreground">No auto-approved records yet</p>
                    <p className="text-xs text-muted-foreground/60 mt-1">
                      When the orchestrator runs in full-autonomy mode, it auto-approves remediation actions and logs them here.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <AnimatePresence mode="popLayout">
                  {filteredAutoApproved.map(story => (
                    <AutoBypassStoryCard key={story.id} story={story} onClick={() => setSelectedStory(story)} />
                  ))}
                </AnimatePresence>
              )}
            </TabsContent>
          </Tabs>
        </div>

        <StoryAuditSheet
          story={selectedStory}
          open={selectedStory !== null}
          onClose={() => setSelectedStory(null)}
        />
      </div>
    </TooltipProvider>
  );
}
