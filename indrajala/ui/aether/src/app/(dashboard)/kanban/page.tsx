"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  KanbanSquare, Plus, RefreshCw, ChevronRight, Shield,
  Cpu, Activity, CheckCircle2, XCircle, AlertTriangle,
  Clock, Terminal, Brain, Layers, BarChart3, List,
  Zap, Info, Play, RotateCcw, Search, Filter,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

import { PageHeader } from "@/components/aether/page-header";
import { KanbanBoard } from "@/components/aether/kanban-board";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCards, useCreateCard, useKanbanStories, useDeleteKanbanStory } from "@/lib/api";
import type { CardSeverity } from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────
interface StoryEvent {
  ts: string; stage: string; message: string;
  type: "info" | "execute" | "approve" | "error" | "complete" | "rollback";
}
interface KanbanStory {
  id: string; card_id: string; title: string; description: string;
  severity: string; card_type: string; status: string; column: string;
  affected_service: string | null; affected_namespace: string | null;
  root_cause: string | null; resolution: string | null;
  commands_executed: string[]; timeline: StoryEvent[];
  auto_approved: boolean; ai_analysis: string | null;
  created_at: string; updated_at: string; resolved_at: string | null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
const SEV_COLOR: Record<string, string> = {
  critical: "var(--destructive)", high: "var(--warning)",
  medium: "var(--info)", low: "var(--muted-foreground)",
};
const SEV_CLASS: Record<string, string> = {
  critical: "bg-destructive/10 text-destructive border-destructive/20",
  high: "bg-warning/10 text-warning border-warning/20",
  medium: "bg-info/10 text-info border-info/20",
  low: "bg-muted/40 text-muted-foreground border-border",
};
const COL_LABEL: Record<string, string> = {
  intake: "Intake", investigating: "Investigating", fix_design: "Fix Design",
  sandbox_validation: "Sandbox", awaiting_approval: "Awaiting Approval",
  rollout: "Rollout", verifying: "Verifying", closed: "Closed", failed: "Failed",
};
const COL_COLOR: Record<string, string> = {
  intake: "var(--muted-foreground)", investigating: "var(--info)", fix_design: "var(--primary)",
  sandbox_validation: "var(--warning)", awaiting_approval: "var(--warning)",
  rollout: "var(--chart-3)", verifying: "var(--chart-3)",
  closed: "var(--success)", failed: "var(--destructive)",
};
const EV_ICON: Record<string, React.ElementType> = {
  info: Info, execute: Terminal, approve: Shield, error: XCircle,
  complete: CheckCircle2, rollback: RotateCcw,
};
const EV_COLOR: Record<string, string> = {
  info: "var(--muted-foreground)", execute: "var(--primary)", approve: "var(--success)",
  error: "var(--destructive)", complete: "var(--success)", rollback: "var(--warning)",
};

function timeAgo(iso?: string | null) {
  if (!iso) return "";
  try { return formatDistanceToNow(new Date(iso), { addSuffix: true }); }
  catch { return ""; }
}

function elapsed(created: string, resolved?: string | null) {
  const start = new Date(created).getTime();
  const end = resolved ? new Date(resolved).getTime() : Date.now();
  const m = Math.round((end - start) / 60_000);
  if (m < 60) return `${m}m`;
  return `${Math.round(m / 60)}h ${m % 60}m`;
}

// ─── Stats bar ────────────────────────────────────────────────────────────────
function StatsBar({ stories }: { stories: KanbanStory[] }) {
  const total = stories.length;
  const active = stories.filter(s => !["closed", "failed"].includes(s.status)).length;
  const closed = stories.filter(s => s.status === "closed").length;
  const autoApproved = stories.filter(s => s.auto_approved).length;
  const withErrors = stories.filter(s => s.status === "failed").length;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
      {[
        { label: "Total Stories", value: total, icon: Layers, color: "var(--foreground)" },
        { label: "Active", value: active, icon: Activity, color: "var(--info)" },
        { label: "Resolved", value: closed, icon: CheckCircle2, color: "var(--success)" },
        { label: "Auto-Approved", value: autoApproved, icon: Zap, color: "var(--warning)" },
        { label: "Failed", value: withErrors, icon: AlertTriangle, color: "var(--destructive)" },
      ].map(({ label, value, icon: Icon, color }) => (
        <div
          key={label}
          className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3"
        >
          <div className="size-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
            <Icon className="size-4" style={{ color }} />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold tabular-nums leading-none">{value}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5 font-medium">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Story card ───────────────────────────────────────────────────────────────
function StoryCard({
  story, onClick,
}: { story: KanbanStory; onClick: () => void }) {
  const colColor = COL_COLOR[story.column] ?? "var(--muted-foreground)";
  const isResolved = story.status === "closed";
  const isFailed = story.status === "failed";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      onClick={onClick}
      className="group relative cursor-pointer rounded-xl border bg-card hover:bg-accent/30 transition-all duration-200 overflow-hidden"
    >
      {/* left severity accent */}
      <div className="absolute left-0 top-0 bottom-0 w-0.5 rounded-full"
        style={{ background: SEV_COLOR[story.severity] ?? "var(--muted-foreground)" }} />

      <div className="p-4 pl-5">
        {/* header row */}
        <div className="flex items-start gap-2.5 justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <Badge className={`text-[10px] font-mono uppercase border ${SEV_CLASS[story.severity] ?? ""}`}>
                {story.severity}
              </Badge>
              <Badge variant="outline" className="text-[10px] font-mono capitalize">
                {story.card_type}
              </Badge>
              {story.auto_approved && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge variant="outline" className="text-[10px] font-mono gap-1 border-warning/30 text-warning">
                        <Zap className="size-2.5" /> AUTO
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs">
                      Approval gate bypassed in full-autonomy mode
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
            <p className="text-sm font-semibold leading-snug line-clamp-2">{story.title}</p>
            {story.root_cause && (
              <p className="text-[11px] text-muted-foreground mt-1 line-clamp-1 font-mono">
                {story.root_cause.replace(/^1\.\s*/, "").slice(0, 90)}
              </p>
            )}
          </div>

          {/* column status pill */}
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <div className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-mono font-medium border"
              style={{
                color: colColor,
                borderColor: `color-mix(in srgb, ${colColor} 30%, transparent)`,
                background: `color-mix(in srgb, ${colColor} 8%, transparent)`,
              }}>
              {isResolved ? <CheckCircle2 className="size-2.5" /> :
               isFailed ? <XCircle className="size-2.5" /> :
               <Activity className="size-2.5 animate-pulse" />}
              {COL_LABEL[story.column] ?? story.column}
            </div>
          </div>
        </div>

        {/* metadata row */}
        <div className="mt-3 flex items-center gap-3 text-[10px] text-muted-foreground font-mono flex-wrap">
          {story.affected_service && (
            <span className="flex items-center gap-1">
              <Cpu className="size-2.5" /> {story.affected_service}
            </span>
          )}
          {story.affected_namespace && (
            <span>{story.affected_namespace}</span>
          )}
          <span className="flex items-center gap-1">
            <Clock className="size-2.5" /> {elapsed(story.created_at, story.resolved_at)}
          </span>
          {story.commands_executed.length > 0 && (
            <span className="flex items-center gap-1">
              <Terminal className="size-2.5" /> {story.commands_executed.length} cmds
            </span>
          )}
          {story.timeline.length > 0 && (
            <span className="flex items-center gap-1">
              <BarChart3 className="size-2.5" /> {story.timeline.length} events
            </span>
          )}
          <span className="ml-auto">{timeAgo(story.updated_at)}</span>
        </div>

        {/* mini timeline preview */}
        {story.timeline.length > 0 && (
          <div className="mt-3 flex items-center gap-1 overflow-hidden">
            {story.timeline.slice(-8).map((ev, i) => {
              const dot = EV_COLOR[ev.type] ?? "var(--muted-foreground)";
              return (
                <TooltipProvider key={i}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="size-1.5 rounded-full shrink-0 cursor-default"
                        style={{ background: dot }} />
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs font-mono max-w-xs">
                      [{ev.stage}] {ev.message.slice(0, 60)}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              );
            })}
            {story.timeline.length > 8 && (
              <span className="text-[9px] text-muted-foreground ml-1">+{story.timeline.length - 8}</span>
            )}
          </div>
        )}
      </div>

      <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
    </motion.div>
  );
}

// ─── Story Detail Sheet ───────────────────────────────────────────────────────
function StoryDetailSheet({
  story, open, onClose,
}: { story: KanbanStory | null; open: boolean; onClose: () => void }) {
  if (!story) return null;
  const colColor = COL_COLOR[story.column] ?? "var(--muted-foreground)";

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-0 flex flex-col">
        <SheetHeader className="px-6 pt-6 pb-4 border-b">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <Badge className={`text-[10px] font-mono uppercase border ${SEV_CLASS[story.severity] ?? ""}`}>
                  {story.severity}
                </Badge>
                {story.auto_approved && (
                  <Badge variant="outline" className="text-[10px] font-mono gap-1 border-warning/30 text-warning">
                    <Zap className="size-2.5" /> BYPASSED APPROVAL
                  </Badge>
                )}
              </div>
              <SheetTitle className="text-base leading-snug">{story.title}</SheetTitle>
            </div>
            <div className="px-2 py-1 rounded-full text-[10px] font-mono border shrink-0"
              style={{ color: colColor, borderColor: `color-mix(in srgb, ${colColor} 30%, transparent)`, background: `color-mix(in srgb, ${colColor} 8%, transparent)` }}>
              {COL_LABEL[story.column] ?? story.column}
            </div>
          </div>
          <div className="flex gap-3 text-[10px] font-mono text-muted-foreground mt-1 flex-wrap">
            {story.affected_service && <span><Cpu className="inline size-2.5 mr-1" />{story.affected_service}</span>}
            {story.affected_namespace && <span>{story.affected_namespace}</span>}
            <span><Clock className="inline size-2.5 mr-1" />Elapsed: {elapsed(story.created_at, story.resolved_at)}</span>
          </div>
        </SheetHeader>

        <ScrollArea className="flex-1 px-6 py-4">
          <div className="space-y-6">
            {/* Description */}
            {story.description && (
              <section>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Description</h4>
                <p className="text-sm text-muted-foreground leading-relaxed">{story.description}</p>
              </section>
            )}

            {/* Root cause */}
            {story.root_cause && (
              <section className="rounded-lg border bg-warning/5 border-warning/20 p-4">
                <h4 className="text-xs font-semibold text-warning uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Brain className="size-3" /> Root Cause Hypothesis
                </h4>
                <p className="text-sm font-mono leading-relaxed">{story.root_cause}</p>
              </section>
            )}

            {/* Resolution */}
            {story.resolution && (
              <section className="rounded-lg border bg-success/5 border-success/20 p-4">
                <h4 className="text-xs font-semibold text-success uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <CheckCircle2 className="size-3" /> Resolution
                </h4>
                <p className="text-sm leading-relaxed">{story.resolution}</p>
              </section>
            )}

            {/* Auto-approve notice */}
            {story.auto_approved && (
              <section className="rounded-lg border bg-warning/5 border-warning/20 p-4">
                <h4 className="text-xs font-semibold text-warning uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Zap className="size-3" /> Approval Gate Bypassed
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  This incident was handled in <strong className="text-warning">full-autonomy mode</strong>.
                  The approval gate was bypassed by PolicyAgent — story recorded for audit trail.
                </p>
              </section>
            )}

            {/* Commands executed */}
            {story.commands_executed.length > 0 && (
              <section>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Terminal className="size-3" /> Commands Executed ({story.commands_executed.length})
                </h4>
                <div className="space-y-1.5">
                  {story.commands_executed.map((cmd, i) => (
                    <div key={i} className="font-mono text-[11px] bg-muted/40 rounded-md px-3 py-1.5 text-foreground/80 break-all">
                      $ {cmd}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* AI Analysis */}
            {story.ai_analysis && (
              <section>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Brain className="size-3" /> AI Analysis
                </h4>
                <div className="rounded-lg border bg-muted/20 p-4">
                  <p className="text-[11px] font-mono text-muted-foreground leading-relaxed whitespace-pre-wrap">
                    {story.ai_analysis.slice(0, 600)}{story.ai_analysis.length > 600 ? "…" : ""}
                  </p>
                </div>
              </section>
            )}

            {/* Full Timeline */}
            <section>
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Activity className="size-3" /> Full Timeline ({story.timeline.length} events)
              </h4>
              <ol className="relative space-y-3 pl-6 before:absolute before:left-2 before:top-1 before:bottom-1 before:w-px before:bg-border">
                {story.timeline.map((ev, i) => {
                  const Icon = EV_ICON[ev.type] ?? Info;
                  const color = EV_COLOR[ev.type] ?? "var(--muted-foreground)";
                  return (
                    <li key={i} className="relative">
                      <span className="absolute -left-[1.45rem] top-1 size-3 rounded-full border-2 border-background flex items-center justify-center"
                        style={{ background: `color-mix(in srgb, ${color} 20%, var(--card))`, borderColor: color }}>
                        <Icon className="size-1.5" style={{ color }} />
                      </span>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">{ev.stage}</span>
                          <p className="text-[11px] font-mono mt-0.5 leading-snug break-all">{ev.message}</p>
                        </div>
                        <span className="text-[9px] font-mono text-muted-foreground/60 shrink-0 mt-0.5">
                          {new Date(ev.ts).toLocaleTimeString()}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

// ─── Stories List ─────────────────────────────────────────────────────────────
function StoriesList() {
  const storiesQ = useKanbanStories();
  const deleteStory = useDeleteKanbanStory();
  const [selected, setSelected] = React.useState<KanbanStory | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [filterSev, setFilterSev] = React.useState("all");
  const [filterStatus, setFilterStatus] = React.useState("all");

  const allStories: KanbanStory[] = (storiesQ.data as { stories?: KanbanStory[] } | null)?.stories ?? [];

  const filtered = React.useMemo(() => {
    let s = allStories;
    if (search) s = s.filter(x => x.title.toLowerCase().includes(search.toLowerCase()) || x.root_cause?.toLowerCase().includes(search.toLowerCase()));
    if (filterSev !== "all") s = s.filter(x => x.severity === filterSev);
    if (filterStatus !== "all") s = s.filter(x => filterStatus === "active" ? !["closed", "failed"].includes(x.status) : x.status === filterStatus);
    return s;
  }, [allStories, search, filterSev, filterStatus]);

  const openDetail = (story: KanbanStory) => { setSelected(story); setSheetOpen(true); };

  return (
    <div className="space-y-4">
      <StatsBar stories={allStories} />

      {/* filter bar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            placeholder="Search stories…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="size-3.5 text-muted-foreground" />
          <Select value={filterSev} onValueChange={setFilterSev}>
            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All severity</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="closed">Resolved</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="awaiting_approval">Awaiting Approval</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="ml-auto text-xs text-muted-foreground font-mono">
          {filtered.length}/{allStories.length} stories
        </div>
      </div>

      {storiesQ.isLoading ? (
        <div className="grid gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border bg-card animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground rounded-xl border bg-card/50">
          <Layers className="size-8 opacity-30 mb-3" />
          <p className="text-sm font-medium">No stories yet</p>
          <p className="text-xs mt-1">Stories are auto-created when incidents are detected and processed by the orchestrator.</p>
        </div>
      ) : (
        <AnimatePresence mode="popLayout">
          <div className="grid gap-3">
            {filtered.map(story => (
              <StoryCard key={story.id} story={story} onClick={() => openDetail(story)} />
            ))}
          </div>
        </AnimatePresence>
      )}

      <StoryDetailSheet story={selected} open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </div>
  );
}

// ─── New card dialog ──────────────────────────────────────────────────────────
function NewCardDialog({
  pending, onSubmit,
}: {
  pending: boolean;
  onSubmit: (p: { title: string; description?: string; severity: CardSeverity; card_type: string }) => void;
}) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [severity, setSeverity] = React.useState<CardSeverity>("medium");
  const [cardType, setCardType] = React.useState("incident");

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Create incident card</DialogTitle>
        <DialogDescription>
          Lands in <strong>Intake</strong>. The orchestrator will autonomously triage, design a fix, and advance it through the pipeline — a story is created automatically.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="title">Title</Label>
          <Input id="title" placeholder="e.g. CrashLoopBackOff: api-gateway in prod-ns" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="desc">Description</Label>
          <Textarea id="desc" rows={3} placeholder="Symptoms, context, impacted systems…" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Severity</Label>
            <Select value={severity} onValueChange={(v) => setSeverity(v as CardSeverity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["critical", "high", "medium", "low"].map(s => (
                  <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={cardType} onValueChange={setCardType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["incident", "drift", "optimization", "compliance"].map(t => (
                  <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button disabled={pending || title.length < 3}
          onClick={() => onSubmit({ title, description: description || undefined, severity, card_type: cardType })}>
          {pending ? "Creating…" : "Create card + story"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function KanbanPage() {
  const cards = useCards();
  const createCard = useCreateCard();
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState("stories");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kanban · Stories"
        description="Every incident auto-generates a story. In full-autonomy mode approvals are bypassed but stories are always created for the audit trail."
        icon={KanbanSquare}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => { cards.refetch(); }}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="size-3.5" />
                  <span className="ml-1.5">New incident</span>
                </Button>
              </DialogTrigger>
              <NewCardDialog
                pending={createCard.isPending}
                onSubmit={async (p) => {
                  try {
                    await createCard.mutateAsync(p);
                    toast.success("Card created — orchestrator pipeline engaged, story auto-generated");
                    setOpen(false);
                  } catch {
                    toast.error("Failed to create card");
                  }
                }}
              />
            </Dialog>
          </>
        }
      />

      <div className="px-4 lg:px-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-5">
            <TabsTrigger value="stories" className="gap-1.5">
              <List className="size-3.5" /> Stories
            </TabsTrigger>
            <TabsTrigger value="board" className="gap-1.5">
              <KanbanSquare className="size-3.5" /> Board
            </TabsTrigger>
          </TabsList>

          <TabsContent value="stories">
            <StoriesList />
          </TabsContent>

          <TabsContent value="board">
            <KanbanBoard />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
