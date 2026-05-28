"use client";

import * as React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck, Check, X, Clock,
  Play, Loader2, Terminal, CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCards,
  useApproveAction,
  useRejectAction,
} from "@/lib/api";

type CardItem = {
  id: string;
  title: string;
  severity: string;
  status: string;
  risk_score: number;
  affected_cluster?: string | null;
  affected_namespace?: string | null;
  affected_service?: string | null;
  suggested_fix?: string | null;
};

type ApprovalState = "pending" | "approved" | "rejected" | "executing" | "executed";

function ApprovalCard({
  card,
  onApprove,
  onReject,
  approving,
  rejecting,
}: {
  card: CardItem;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  approving: boolean;
  rejecting: boolean;
}) {
  const [state, setState] = React.useState<ApprovalState>("pending");
  const [execOutput, setExecOutput] = React.useState("");
  const outputRef = React.useRef<HTMLDivElement>(null);

  const executeRollout = async () => {
    setState("executing");
    setExecOutput("");
    try {
      const tok = typeof window !== "undefined"
        ? (window.localStorage.getItem("aether.token") ?? "")
        : "";

      // Dispatch to BFF agentic chat-stream — generates rollout commands
      const res = await fetch("/api/v1/ai/chat-stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify({
          prompt: `You are the RolloutAgent in INDRAJALA. Execute the approved remediation for card "${card.title}".
${card.suggested_fix ? `Approved fix:\n${card.suggested_fix}` : "Generate the appropriate kubectl/helm commands to remediate this issue."}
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
              setExecOutput((p) => p + d.token);
              if (outputRef.current) {
                outputRef.current.scrollTop = outputRef.current.scrollHeight;
              }
            }
          } catch { /* skip */ }
        }
      }
      setState("executed");
      toast.success("Rollout commands generated — review and execute via Narada");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Rollout dispatch failed: ${msg}`);
      setState("approved");
    }
  };

  const handleApprove = async () => {
    setState("approved");
    onApprove(card.id);
  };

  const handleReject = () => {
    setState("rejected");
    onReject(card.id);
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
        <div
          className="absolute top-0 left-0 bottom-0 w-1"
          style={{
            background: state === "approved" || state === "executing" || state === "executed"
              ? "var(--success)"
              : "var(--warning)",
          }}
        />
        <CardContent className="py-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                {state === "pending" && (
                  <Badge variant="outline" className="font-mono text-[10px]" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
                    <Clock className="size-3 mr-1" />
                    AWAITING APPROVAL
                  </Badge>
                )}
                {(state === "approved" || state === "executing") && (
                  <Badge variant="outline" className="font-mono text-[10px]" style={{ borderColor: "var(--success)", color: "var(--success)" }}>
                    <CheckCircle2 className="size-3 mr-1" />
                    APPROVED
                  </Badge>
                )}
                {state === "executed" && (
                  <Badge variant="outline" className="font-mono text-[10px]" style={{ borderColor: "var(--success)", color: "var(--success)" }}>
                    <CheckCircle2 className="size-3 mr-1" />
                    ROLLOUT DISPATCHED
                  </Badge>
                )}
                <Badge variant="outline" className="font-mono text-[10px]">
                  {card.severity.toUpperCase()}
                </Badge>
                <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                  risk · {card.risk_score}
                </span>
              </div>
              <Link href={`/cards/${card.id}`}>
                <h3 className="mt-2 text-base font-semibold hover:text-primary transition-colors">
                  {card.title}
                </h3>
              </Link>
              {card.affected_service && (
                <p className="text-xs text-muted-foreground font-mono mt-1">
                  {card.affected_cluster ?? "—"} / {card.affected_namespace ?? "—"} / {card.affected_service}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {state === "pending" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleReject}
                    disabled={rejecting || approving}
                  >
                    <X className="size-3.5" />
                    <span className="ml-1.5">Reject</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleApprove}
                    disabled={approving || rejecting}
                    style={{ background: "var(--success)", color: "var(--primary-foreground)" }}
                  >
                    <Check className="size-3.5" />
                    <span className="ml-1.5">Approve</span>
                  </Button>
                </>
              )}
              {state === "approved" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={executeRollout}
                >
                  <Play className="size-3.5" />
                  Execute Rollout
                </Button>
              )}
              {state === "executing" && (
                <Button size="sm" variant="outline" disabled>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="ml-1.5">Running…</span>
                </Button>
              )}
            </div>
          </div>

          {/* Rollout output stream */}
          <AnimatePresence>
            {(state === "executing" || state === "executed") && (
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
                      Rollout · RolloutAgent
                    </span>
                    {state === "executing" ? (
                      <Loader2 className="size-3 animate-spin text-primary ml-auto" />
                    ) : (
                      <CheckCircle2 className="size-3 text-success ml-auto" />
                    )}
                  </div>
                  <div
                    ref={outputRef}
                    className="bg-black/50 max-h-[220px] overflow-y-auto p-3"
                  >
                    <pre className="text-[11px] font-mono text-foreground/90 whitespace-pre-wrap leading-relaxed">
                      {execOutput || "Initializing RolloutAgent…"}
                      {state === "executing" && (
                        <motion.span
                          className="inline-block w-1.5 h-3 bg-primary ml-0.5 align-middle"
                          animate={{ opacity: [1, 0.2, 1] }}
                          transition={{ duration: 0.8, repeat: Infinity }}
                        />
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

export default function ApprovalsPage() {
  const cards = useCards();
  const approve = useApproveAction();
  const reject = useRejectAction();

  const queue = (cards.data?.cards ?? []).filter(
    (c) => c.status === "awaiting_approval"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Gate"
        description="Human-in-the-loop oversight. Every consequential change passes through here."
        icon={ShieldCheck}
      />

      <div className="px-4 lg:px-6 space-y-4">
        {cards.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        ) : queue.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-16 text-center">
              <ShieldCheck className="size-8 mx-auto text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                No pending approvals. The swarm is operating within autonomy.
              </p>
            </CardContent>
          </Card>
        ) : (
          <AnimatePresence mode="popLayout">
            {queue.map((c) => (
              <ApprovalCard
                key={c.id}
                card={c as CardItem}
                approving={approve.isPending}
                rejecting={reject.isPending}
                onApprove={async (id) => {
                  try {
                    await approve.mutateAsync(id);
                    toast.success("Approved — click Execute Rollout to dispatch");
                  } catch {
                    toast.error("Failed to approve");
                  }
                }}
                onReject={async (id) => {
                  try {
                    await reject.mutateAsync({ approvalId: id });
                    toast.success("Rejected");
                  } catch {
                    toast.error("Failed to reject");
                  }
                }}
              />
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
