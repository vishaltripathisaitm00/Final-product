"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Search,
  Wand2,
  Beaker,
  ShieldCheck,
  Clock,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  useCard,
  useCardTimeline,
  useStartInvestigation,
  useGenerateFix,
  useTestFix,
  useRequestApproval,
} from "@/lib/api";

export default function CardDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const card = useCard(id);
  const timeline = useCardTimeline(id);

  const startInv = useStartInvestigation(id ?? "");
  const generateFix = useGenerateFix(id ?? "");
  const testFix = useTestFix(id ?? "");
  const requestApproval = useRequestApproval(id ?? "");

  if (card.isLoading) {
    return (
      <div className="px-4 lg:px-6 space-y-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-32 w-full" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="md:col-span-2 h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  if (card.isError || !card.data) {
    const err = card.error as { status?: number; detail?: string } | null;
    const is404 = err?.status === 404;
    const is503 = err?.status === 503;
    const errMsg = is503
      ? "Backend offline — start the full stack via ./start.sh"
      : is404
      ? "This card does not exist or has been deleted."
      : err?.detail ?? "Failed to load card. Check your connection and try again.";
    return (
      <div className="px-4 lg:px-6">
        <Card className="border-destructive/30">
          <CardContent className="py-8 text-center">
            <AlertCircle className="size-6 mx-auto text-destructive" />
            <p className="mt-2 text-sm font-medium">{is404 ? "Card not found" : is503 ? "Service unavailable" : "Error loading card"}</p>
            <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">{errMsg}</p>
            <div className="flex items-center justify-center gap-2 mt-4">
              {!is404 && (
                <Button variant="outline" size="sm" onClick={() => card.refetch()}>
                  Retry
                </Button>
              )}
              <Button asChild variant="outline" size="sm">
                <Link href="/cards">← Back to cards</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const c = card.data;
  const sevColor =
    c.severity === "critical"
      ? "var(--destructive)"
      : c.severity === "high"
      ? "var(--warning)"
      : c.severity === "medium"
      ? "var(--info)"
      : "var(--muted-foreground)";

  const trigger = (
    label: string,
    fn: () => Promise<unknown>,
    successMsg: string
  ) => async () => {
    try {
      await fn();
      toast.success(successMsg);
    } catch {
      toast.error(`Failed: ${label}`);
    }
  };

  return (
    <div className="px-4 lg:px-6 space-y-6">
      {/* Top bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/cards">
            <ArrowLeft className="size-3.5" />
            <span className="ml-1.5">Back to cards</span>
          </Link>
        </Button>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={trigger("investigation", startInv.mutateAsync, "Investigation started")}
            disabled={startInv.isPending}
          >
            <Search className="size-3.5" />
            <span className="ml-1.5">Investigate</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={trigger("generate-fix", generateFix.mutateAsync, "Fix generated")}
            disabled={generateFix.isPending}
          >
            <Wand2 className="size-3.5" />
            <span className="ml-1.5">Generate Fix</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={trigger("test-fix", testFix.mutateAsync, "Sandbox test queued")}
            disabled={testFix.isPending}
          >
            <Beaker className="size-3.5" />
            <span className="ml-1.5">Test in Sandbox</span>
          </Button>
          <Button
            size="sm"
            onClick={trigger("request-approval", requestApproval.mutateAsync, "Approval requested")}
            disabled={requestApproval.isPending}
          >
            <ShieldCheck className="size-3.5" />
            <span className="ml-1.5">Request Approval</span>
          </Button>
        </div>
      </div>

      {/* Hero card */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border bg-card/60 p-6 relative overflow-hidden"
      >
        <div
          className="absolute left-0 top-0 bottom-0 w-1"
          style={{ background: sevColor }}
        />
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant="outline"
                className="font-mono text-[10px] uppercase"
                style={{ borderColor: sevColor, color: sevColor }}
              >
                {c.severity}
              </Badge>
              <Badge variant="secondary" className="font-mono text-[10px] uppercase">
                {c.status.replace(/_/g, " ")}
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px] uppercase">
                {c.card_type}
              </Badge>
              <span className="text-[10px] text-muted-foreground font-mono">
                risk · {c.risk_score}
              </span>
            </div>
            <h1 className="mt-3 text-xl font-semibold tracking-tight">{c.title}</h1>
            {c.affected_service && (
              <p className="mt-1.5 text-xs text-muted-foreground font-mono">
                {c.affected_cluster ?? "—"} / {c.affected_namespace ?? "—"} / {c.affected_service}
              </p>
            )}
          </div>
        </div>
        {c.description && (
          <>
            <Separator className="my-4" />
            <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">
              {c.description}
            </p>
          </>
        )}
      </motion.div>

      {/* Diagnostic + timeline */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2 space-y-4">
          {c.root_cause_hypothesis && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Root Cause Hypothesis</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{c.root_cause_hypothesis}</p>
              </CardContent>
            </Card>
          )}
          {c.suggested_fix && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Suggested Fix</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="font-mono text-xs overflow-x-auto p-3 rounded-lg bg-muted/40 border whitespace-pre-wrap">
                  {c.suggested_fix}
                </pre>
              </CardContent>
            </Card>
          )}
          {c.rollback_plan && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Rollback Plan</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="font-mono text-xs overflow-x-auto p-3 rounded-lg bg-muted/40 border whitespace-pre-wrap">
                  {c.rollback_plan}
                </pre>
              </CardContent>
            </Card>
          )}
          {!c.root_cause_hypothesis && !c.suggested_fix && !c.rollback_plan && (
            <Card className="border-dashed">
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No diagnostic yet. Click <strong>Investigate</strong> to dispatch the swarm.
              </CardContent>
            </Card>
          )}
        </div>

        {/* Timeline */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Clock className="size-3.5" /> Timeline
            </CardTitle>
          </CardHeader>
          <CardContent>
            {timeline.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (timeline.data?.events?.length ?? 0) === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                Awaiting first event.
              </p>
            ) : (
              <ScrollArea className="h-[420px] pr-3">
                <ol className="relative space-y-3 pl-5 before:absolute before:left-1.5 before:top-1 before:bottom-1 before:w-px before:bg-border">
                  {(timeline.data?.events ?? []).map((ev, i) => (
                    <motion.li
                      key={i}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.04 }}
                      className="relative"
                    >
                      <span className="absolute -left-[1.4rem] top-1 size-2 rounded-full bg-primary" />
                      <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                        {new Date(ev.created_at).toLocaleTimeString()} ·{" "}
                        {ev.event_type}
                      </p>
                      <p className="text-xs mt-0.5 font-medium">
                        {ev.actor_type}
                        {ev.actor_id ? ` · ${ev.actor_id}` : ""}
                      </p>
                      {ev.message && (
                        <p className="text-xs mt-0.5 text-muted-foreground">
                          {ev.message}
                        </p>
                      )}
                    </motion.li>
                  ))}
                </ol>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
