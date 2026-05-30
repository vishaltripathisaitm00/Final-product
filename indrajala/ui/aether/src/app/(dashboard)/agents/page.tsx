"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot, RefreshCw, Play, Loader2, X, Terminal,
  CheckCircle2, XCircle, Brain, Cpu,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAgents } from "@/lib/api";

const AGENT_META: Record<string, { icon: string; desc: string; neural: string }> = {
  TriageAgent:       { icon: "⚡", desc: "Initial classification, severity scoring, ownership routing.", neural: "react" },
  EvidenceAgent:     { icon: "🔍", desc: "Gathers logs, metrics, traces, manifests for diagnosis.", neural: "reason" },
  SandboxAgent:      { icon: "🧪", desc: "Spawns ephemeral environments and runs proposed fixes.", neural: "react" },
  PolicyAgent:       { icon: "🛡", desc: "Enforces compliance, RBAC, blast-radius, approval policy.", neural: "reason" },
  FixDesignAgent:    { icon: "✨", desc: "Synthesizes patches, manifests, rollback plans.", neural: "reason" },
  RolloutAgent:      { icon: "🚀", desc: "Executes approved changes against the cluster.", neural: "react" },
  VerificationAgent: { icon: "✅", desc: "Validates that the fix resolved the signal.", neural: "reason" },
  RollbackAgent:     { icon: "↩", desc: "Reverts state cleanly on failure.", neural: "react" },
};

interface DispatchState {
  role: string;
  output: string;
  reasoning: string;
  status: "idle" | "running" | "done" | "error";
}

export default function AgentsPage() {
  const agents = useAgents();
  const [dispatch, setDispatch] = React.useState<DispatchState | null>(null);
  const [taskInput, setTaskInput] = React.useState("");
  const [dialogRole, setDialogRole] = React.useState<string | null>(null);
  const outputRef = React.useRef<HTMLDivElement>(null);
  const scrollRafRef = React.useRef<number | null>(null);

  const openDispatch = (role: string) => {
    setDialogRole(role);
    setTaskInput("");
    setDispatch(null);
  };

  const runDispatch = async () => {
    if (!dialogRole || !taskInput.trim()) return;
    const role = dialogRole;
    const meta = AGENT_META[role] ?? { neural: "react", icon: "◆", desc: "" };
    setDispatch({ role, output: "", reasoning: "", status: "running" });

    try {
      const tok = typeof window !== "undefined"
        ? (window.localStorage.getItem("aether.token") ?? "")
        : "";

      // Build an agentic prompt scoped to this agent role
      const agentPrompt = `You are the ${role} in INDRAJALA's autonomous AI swarm. Your specialization: ${meta.desc}

Task: ${taskInput.trim()}

Be decisive. Provide exact executable commands in bash code blocks. Think step by step.`;

      const response = await fetch("/api/v1/ai/chat-stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify({
          prompt: agentPrompt,
          selectedModel: "auto",
          webSearch: false,
        }),
      });

      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);

      const reader = response.body.getReader();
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
              setDispatch((p) => p ? { ...p, output: p.output + d.token } : p);
            } else if (d.type === "reasoning" || d.type === "reasoning_chunk") {
              setDispatch((p) => p ? { ...p, reasoning: p.reasoning + d.token } : p);
            } else if (d.type === "error") {
              throw new Error(d.detail || "Stream error");
            }
          } catch { /* skip malformed */ }
        }
        // Debounce scroll to rAF — avoids layout thrash on every token
        if (scrollRafRef.current === null) {
          scrollRafRef.current = requestAnimationFrame(() => {
            if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
            scrollRafRef.current = null;
          });
        }
      }

      setDispatch((p) => p ? { ...p, status: "done" } : p);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Dispatch failed: ${msg}`);
      setDispatch((p) => p ? { ...p, status: "error" } : p);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Fleet"
        description="The autonomous swarm — every role, every state, in real time."
        icon={Bot}
        actions={
          <Button variant="outline" size="sm" onClick={() => agents.refetch()}>
            <RefreshCw className="size-3.5" />
            <span className="ml-1.5 hidden sm:inline">Refresh</span>
          </Button>
        }
      />

      <div className="px-4 lg:px-6">
        {agents.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {(agents.data?.agents ?? []).map((a, i) => {
              const meta = AGENT_META[a.role] ?? { icon: "◆", desc: "Custom role.", neural: "react" };
              const accent =
                a.status === "running" ? "var(--success)" :
                a.status === "error"   ? "var(--destructive)" :
                                          "var(--muted-foreground)";
              return (
                <motion.div
                  key={a.role}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                >
                  <Card className="lift card-premium relative overflow-hidden">
                    <div
                      className="absolute top-0 left-0 right-0 h-px"
                      style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
                    />
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="size-10 rounded-xl flex items-center justify-center text-lg"
                            style={{
                              background: `color-mix(in oklch, ${accent} 14%, transparent)`,
                              color: accent,
                            }}
                          >
                            <span>{meta.icon}</span>
                          </div>
                          <div className="min-w-0">
                            <CardTitle className="text-sm">{a.role}</CardTitle>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span
                                className="size-1.5 rounded-full status-dot"
                                style={{ background: accent }}
                              />
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                                {a.status}
                              </span>
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          L3
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground leading-relaxed">{meta.desc}</p>

                      <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                        <div className="rounded-md border bg-muted/30 px-2.5 py-1.5">
                          <p className="uppercase tracking-wider text-muted-foreground">Last run</p>
                          <p className="font-mono mt-0.5">3m ago</p>
                        </div>
                        <div className="rounded-md border bg-muted/30 px-2.5 py-1.5">
                          <p className="uppercase tracking-wider text-muted-foreground">Success</p>
                          <p className="font-mono mt-0.5 text-success">98.4%</p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full mt-3 h-8 text-xs gap-1.5"
                        onClick={() => openDispatch(a.role)}
                      >
                        <Play className="size-3" />
                        Dispatch Task
                      </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dispatch dialog */}
      <Dialog open={!!dialogRole} onOpenChange={(o) => { if (!o) { setDialogRole(null); setTaskInput(""); setDispatch(null); } }}>
        <DialogContent className="sm:max-w-2xl max-h-[90dvh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{dialogRole ? (AGENT_META[dialogRole]?.icon ?? "◆") : ""}</span>
              Dispatch to {dialogRole}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 min-h-0 space-y-3 overflow-hidden flex flex-col">
            {/* Task input — hidden while running */}
            <AnimatePresence>
              {(!dispatch || dispatch.status === "idle") && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-1.5"
                >
                  <p className="text-xs text-muted-foreground">
                    Describe the task for this agent. It will reason, plan, and propose executable commands.
                  </p>
                  <Textarea
                    rows={3}
                    value={taskInput}
                    onChange={(e) => setTaskInput(e.target.value)}
                    placeholder="e.g. Investigate high memory usage in payment-api pod, identify root cause, and propose a fix…"
                    autoFocus
                    className="resize-none text-sm"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Streaming output */}
            {dispatch && (
              <div className="flex-1 min-h-0 rounded-xl border overflow-hidden flex flex-col">
                {/* Status bar */}
                <div className="flex items-center gap-2 px-3 py-2 border-b bg-muted/20 shrink-0">
                  <Terminal className="size-3.5 text-muted-foreground" />
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex-1">
                    {dispatch.role} · Output Stream
                  </span>
                  {dispatch.status === "running" && (
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                  )}
                  {dispatch.status === "done" && (
                    <CheckCircle2 className="size-3.5 text-success" />
                  )}
                  {dispatch.status === "error" && (
                    <XCircle className="size-3.5 text-destructive" />
                  )}
                </div>

                {/* Reasoning block */}
                {dispatch.reasoning && (
                  <div className="border-b bg-muted/10 px-3 py-2 max-h-[100px] overflow-y-auto shrink-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Brain className="size-3 text-muted-foreground" />
                      <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">Reasoning</span>
                    </div>
                    <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap leading-relaxed">
                      {dispatch.reasoning}
                    </pre>
                  </div>
                )}

                {/* Main output */}
                <div
                  ref={outputRef}
                  className="flex-1 overflow-y-auto min-h-[200px] bg-black/40 p-3"
                >
                  {dispatch.output ? (
                    <pre className="text-[12px] font-mono text-foreground/90 whitespace-pre-wrap leading-relaxed">
                      {dispatch.output}
                      {dispatch.status === "running" && (
                        <motion.span
                          className="inline-block w-1.5 h-3.5 bg-primary ml-0.5 align-middle"
                          animate={{ opacity: [1, 0.2, 1] }}
                          transition={{ duration: 0.8, repeat: Infinity }}
                        />
                      )}
                    </pre>
                  ) : dispatch.status === "running" ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Cpu className="size-3.5 animate-pulse" />
                      <span>Agent processing task…</span>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 shrink-0">
            {dispatch?.status === "running" ? (
              <Button variant="outline" size="sm" disabled>
                <Loader2 className="size-3.5 animate-spin" />
                <span className="ml-1.5">Running…</span>
              </Button>
            ) : dispatch?.status === "done" || dispatch?.status === "error" ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { setDispatch(null); setTaskInput(""); }}
                >
                  <X className="size-3.5" />
                  <span className="ml-1.5">New Task</span>
                </Button>
                <Button variant="outline" size="sm" onClick={() => setDialogRole(null)}>
                  Close
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setDialogRole(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={!taskInput.trim()}
                  onClick={runDispatch}
                >
                  <Play className="size-3.5" />
                  <span className="ml-1.5">Dispatch</span>
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
