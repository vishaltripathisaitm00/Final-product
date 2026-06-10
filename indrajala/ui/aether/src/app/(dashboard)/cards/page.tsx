"use client";

import * as React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Layers, Plus, Search, RefreshCw, Grid3x3, KanbanSquare } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { KanbanBoard } from "@/components/aether/kanban-board";
import { SegmentedControl } from "@/components/aether/segmented-control";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCards, useCreateCard } from "@/lib/api";
import type { Card as CardT, CardSeverity } from "@/lib/api";

const STATUS_GROUPS = [
  { id: "all",              label: "All" },
  { id: "open",             label: "Active" },      // intake | triage | investigating | fix_design | sandbox | rollout
  { id: "awaiting_approval", label: "Approval" },
  { id: "investigating",    label: "Investigating" },
  { id: "closed",           label: "Closed" },
] as const;

const OPEN_STATUSES = new Set([
  "intake", "triage", "investigating", "fix_design",
  "sandbox_validation", "rollout", "in_progress",
]);

export default function CardsPage() {
  const cards = useCards();
  const createCard = useCreateCard();
  const [q, setQ] = React.useState("");
  const [tab, setTab] = React.useState<(typeof STATUS_GROUPS)[number]["id"]>("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [view, setView] = React.useState<"grid" | "kanban">("grid");

  const filtered = React.useMemo(() => {
    const list = cards.data?.cards ?? [];
    return list.filter((c) => {
      if (tab === "open")              return OPEN_STATUSES.has(c.status);
      if (tab === "investigating")     return c.status === "investigating";
      if (tab === "awaiting_approval") return c.status === "awaiting_approval";
      if (tab === "closed")            return c.status === "closed";
      return true;
    }).filter((c) =>
      q.trim() === ""
        ? true
        : c.title.toLowerCase().includes(q.toLowerCase()) ||
          c.affected_service?.toLowerCase().includes(q.toLowerCase())
    );
  }, [cards.data, tab, q]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cards"
        description="Every incident, drift, and remediation as a sovereign workflow card."
        icon={Layers}
        actions={
          <>
            <SegmentedControl
              size="md"
              className="hidden sm:inline-flex"
              value={view}
              onChange={setView}
              options={[
                { value: "grid",   label: "Grid",   icon: Grid3x3 },
                { value: "kanban", label: "Kanban", icon: KanbanSquare },
              ]}
            />
            <Button variant="outline" size="sm" onClick={() => cards.refetch()}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="size-3.5" />
                  <span className="ml-1.5">New Card</span>
                </Button>
              </DialogTrigger>
              <CreateCardDialog
                onSubmit={async (payload) => {
                  try {
                    await createCard.mutateAsync(payload);
                    toast.success("Card created successfully");
                    setCreateOpen(false);
                  } catch (err) {
                    // Show specific error — detect 503 (backend offline) vs other failures
                    const e = err as { status?: number; detail?: string; message?: string };
                    const msg =
                      e.status === 503
                        ? "Backend offline — start the full stack via ./start.sh"
                        : e.status === 401 || e.status === 403
                        ? "Not authorised — please sign in again"
                        : e.detail ?? e.message ?? "Failed to create card";
                    toast.error(msg);
                    // Dialog stays open so user can retry or adjust
                  }
                }}
                pending={createCard.isPending}
              />
            </Dialog>
          </>
        }
      />

      <div className="px-4 lg:px-6 space-y-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by title or service…"
              className="pl-9"
            />
          </div>
          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
            <TabsList>
              {STATUS_GROUPS.map((g) => (
                <TabsTrigger key={g.id} value={g.id}>
                  {g.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        {view === "kanban" ? (
          <KanbanBoard />
        ) : cards.isLoading ? (
          <div className="spatial-grid spatial-grid-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-36 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-16 text-center">
              <Layers className="size-8 mx-auto text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                No cards in this view.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => setCreateOpen(true)}
              >
                <Plus className="size-3.5" />
                <span className="ml-1.5">Create first card</span>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div
            className="spatial-grid spatial-grid-4"
            role="feed"
            aria-live="polite"
            aria-label="Incident cards"
            aria-busy={false}
          >
            <AnimatePresence mode="popLayout">
              {filtered.map((c, i) => (
                <CardTile key={c.id} card={c} index={i} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}

const SEV_COLOR: Record<CardSeverity, { bg: string; fg: string; border: string }> = {
  low:      { bg: "var(--muted)",        fg: "var(--muted-foreground)", border: "var(--border)" },
  medium:   { bg: "color-mix(in oklch, var(--info) 12%, transparent)", fg: "var(--info)", border: "var(--info)" },
  high:     { bg: "color-mix(in oklch, var(--warning) 12%, transparent)", fg: "var(--warning)", border: "var(--warning)" },
  critical: { bg: "color-mix(in oklch, var(--destructive) 12%, transparent)", fg: "var(--destructive)", border: "var(--destructive)" },
};

function CardTile({ card, index }: { card: CardT; index: number }) {
  const sev = SEV_COLOR[card.severity];
  return (
    <motion.div
      layout
      className="cv-tile"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.35, delay: Math.min(index, 12) * 0.03, ease: [0.16, 1, 0.3, 1] }}
    >
      <Link
        href={`/cards/${card.id}`}
        className="block rounded-xl border bg-card/60 p-4 lift group relative overflow-hidden"
      >
        {/* Severity accent bar */}
        <div
          className="absolute top-0 left-0 bottom-0 w-0.5"
          style={{ background: sev.border }}
        />

        <div className="flex items-start justify-between gap-2">
          <Badge
            variant="outline"
            className="font-mono text-[10px] py-0 px-1.5 h-5"
            style={{
              borderColor: sev.border,
              color: sev.fg,
              background: sev.bg,
            }}
          >
            {card.severity.toUpperCase()}
          </Badge>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
            risk · {card.risk_score}
          </span>
        </div>

        <p className="text-sm font-medium mt-2.5 line-clamp-2 group-hover:text-primary transition-colors">
          {card.title}
        </p>

        {card.affected_service && (
          <p className="text-[11px] text-muted-foreground mt-1 font-mono truncate">
            {card.affected_cluster ?? "—"} / {card.affected_namespace ?? "—"} / {card.affected_service}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between">
          <Badge variant="secondary" className="text-[10px] uppercase tracking-wider font-mono">
            {card.status.replace(/_/g, " ")}
          </Badge>
          <span className="text-[10px] text-muted-foreground font-mono">{card.card_type}</span>
        </div>
      </Link>
    </motion.div>
  );
}

function CreateCardDialog({
  onSubmit,
  pending,
}: {
  onSubmit: (payload: { title: string; description?: string; severity: CardSeverity; card_type: string }) => Promise<void>;
  pending: boolean;
}) {
  const [title, setTitle]           = React.useState("");
  const [description, setDescription] = React.useState("");
  const [severity, setSeverity]     = React.useState<CardSeverity>("medium");
  const [cardType, setCardType]     = React.useState("incident");

  const titleTooShort = title.trim().length > 0 && title.trim().length < 3;
  const canSubmit     = title.trim().length >= 3 && !pending;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    await onSubmit({
      title: title.trim(),
      description: description.trim() || undefined,
      severity,
      card_type: cardType,
    });
  };

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Create new card</DialogTitle>
        <DialogDescription>
          Open a new workflow card for the swarm to investigate and remediate.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="title">
            Title
            <span className="ml-1 text-destructive">*</span>
          </Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            placeholder="Pod CrashLoopBackOff in prod-cluster"
            className={titleTooShort ? "border-destructive focus-visible:ring-destructive" : ""}
            autoFocus
          />
          {titleTooShort && (
            <p className="text-[11px] text-destructive">Title must be at least 3 characters.</p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="desc">Description <span className="text-muted-foreground text-[10px]">(optional)</span></Label>
          <Textarea
            id="desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What happened, when, where, observed impact…"
            maxLength={2000}
          />
          {description.length > 1800 && (
            <p className="text-[11px] text-muted-foreground text-right">
              {description.length} / 2000
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Severity</Label>
            <Select value={severity} onValueChange={(v) => setSeverity(v as CardSeverity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={cardType} onValueChange={setCardType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="incident">Incident</SelectItem>
                <SelectItem value="drift">Drift</SelectItem>
                <SelectItem value="optimization">Optimization</SelectItem>
                <SelectItem value="compliance">Compliance</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <DialogFooter className="gap-2">
        <p className="text-[10px] text-muted-foreground mr-auto self-center">
          {canSubmit ? "Ready to create" : title.length === 0 ? "Enter a title to continue" : ""}
        </p>
        <Button onClick={handleSubmit} disabled={!canSubmit}>
          {pending ? "Creating…" : "Create card"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
