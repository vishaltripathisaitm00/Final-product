"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Terminal as TerminalIcon,
  Plus,
  X,
  Play,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

interface TerminalLine {
  kind: "in" | "out" | "err" | "sys";
  text: string;
  ts: number;
}

interface Session {
  id: string;
  name: string;
  lines: TerminalLine[];
}

export default function TerminalPage() {
  const [sessions, setSessions] = React.useState<Session[]>([
    {
      id: "s1",
      name: "agentic-1",
      lines: [
        { kind: "sys", text: "INDRAJĀLA agentic terminal", ts: Date.now() },
        { kind: "sys", text: "Type 'help' for commands. Outputs run through the sandbox engine.", ts: Date.now() },
      ],
    },
  ]);
  const [activeId, setActiveId] = React.useState("s1");
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const sessionRef = React.useRef<string | null>(null);

  const active = sessions.find((s) => s.id === activeId);

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [active?.lines?.length]);

  const append = (sid: string, line: TerminalLine) => {
    setSessions((prev) => prev.map((s) => (s.id === sid ? { ...s, lines: [...s.lines, line] } : s)));
  };

  const newTab = () => {
    const n: Session = {
      id: crypto.randomUUID(),
      name: `agentic-${sessions.length + 1}`,
      lines: [{ kind: "sys", text: "New agentic shell ready.", ts: Date.now() }],
    };
    setSessions([...sessions, n]);
    setActiveId(n.id);
  };

  const closeTab = (id: string) => {
    if (sessions.length === 1) return;
    const next = sessions.filter((s) => s.id !== id);
    setSessions(next);
    if (activeId === id) setActiveId(next[0].id);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || busy || !active) return;
    const cmd = input.trim();
    setInput("");
    append(active.id, { kind: "in", text: cmd, ts: Date.now() });

    // Local commands
    if (cmd === "help") {
      append(active.id, {
        kind: "out",
        text: [
          "Available commands:",
          "  help            — this list",
          "  clear           — clear the screen",
          "  status          — fetch /health",
          "  cards           — list active cards",
          "  agents          — list active agents",
          "  spawn           — create sandbox session",
          "  <anything else> — runs in the sandbox via /sandbox/jobs",
        ].join("\n"),
        ts: Date.now(),
      });
      return;
    }
    if (cmd === "clear") {
      setSessions((prev) =>
        prev.map((s) => (s.id === active.id ? { ...s, lines: [] } : s))
      );
      return;
    }

    setBusy(true);
    try {
      if (cmd === "status") {
        const h = await api.health();
        append(active.id, { kind: "out", text: JSON.stringify(h, null, 2), ts: Date.now() });
      } else if (cmd === "cards") {
        const c = await api.listCards();
        append(active.id, {
          kind: "out",
          text: c.cards
            .map((x) => `${x.severity.padEnd(8)} ${x.status.padEnd(20)} ${x.title}`)
            .join("\n") || "(no cards)",
          ts: Date.now(),
        });
      } else if (cmd === "agents") {
        const a = await api.listActiveAgents();
        append(active.id, {
          kind: "out",
          text: a.agents.map((x) => `${x.role.padEnd(22)} ${x.status}`).join("\n"),
          ts: Date.now(),
        });
      } else if (cmd === "spawn") {
        const s = await api.createSandboxSession();
        sessionRef.current = s.session_id;
        append(active.id, {
          kind: "out",
          text: `Sandbox session created: ${s.session_id}\nstatus: ${s.status}`,
          ts: Date.now(),
        });
      } else {
        if (!sessionRef.current) {
          const s = await api.createSandboxSession();
          sessionRef.current = s.session_id;
          append(active.id, { kind: "sys", text: `auto-spawned sandbox ${s.session_id}`, ts: Date.now() });
        }
        const r = await api.createSandboxJob(sessionRef.current!, cmd);
        const jobId = (r as { job_id?: string }).job_id;
        append(active.id, {
          kind: "out",
          text: jobId ? `job ${jobId} queued` : JSON.stringify(r),
          ts: Date.now(),
        });
      }
    } catch (err) {
      append(active.id, {
        kind: "err",
        text: `error: ${err instanceof Error ? err.message : String(err)}`,
        ts: Date.now(),
      });
      toast.error("Command failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Agentic Terminal"
        description="A live shell into the swarm. Run commands; the sandbox executes safely."
        icon={TerminalIcon}
      />

      <div className="px-4 lg:px-6 pb-4">
        <Card className="z-2 overflow-hidden h-[calc(100dvh-220px)] min-h-[460px] flex flex-col font-mono text-[12.5px]">
          {/* Tab bar */}
          <div className="flex items-center gap-1 border-b bg-muted/30 px-2 py-1.5">
            {sessions.map((s) => (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveId(s.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveId(s.id);
                  }
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors group cursor-pointer select-none",
                  s.id === activeId
                    ? "bg-card text-foreground"
                    : "text-muted-foreground hover:bg-card/60"
                )}
              >
                <span className="size-1.5 rounded-full bg-success status-dot" />
                <span>{s.name}</span>
                {sessions.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${s.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(s.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            ))}
            <Button variant="ghost" size="icon" className="size-6" onClick={newTab} title="New tab">
              <Plus className="size-3" />
            </Button>
            <div className="ml-auto flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted-foreground">
              <Badge variant="outline" className="h-4 px-1.5 font-mono">
                gVisor sandbox
              </Badge>
            </div>
          </div>

          {/* Output */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-3 bg-[#06090f] text-[#e5e7eb]"
            style={{ fontFamily: "var(--font-mono), 'JetBrains Mono', ui-monospace, monospace" }}
          >
            {(active?.lines ?? []).map((l, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="whitespace-pre-wrap leading-snug"
                style={{
                  color:
                    l.kind === "in" ? "#22d3ee" :
                    l.kind === "err" ? "#f87171" :
                    l.kind === "sys" ? "#a78bfa" :
                                       "#e5e7eb",
                }}
              >
                {l.kind === "in" ? `$ ${l.text}` : l.text}
              </motion.div>
            ))}
            {busy && (
              <motion.div animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.9, repeat: Infinity }} className="text-[#a78bfa]">
                ⏵ executing…
              </motion.div>
            )}
          </div>

          {/* Prompt */}
          <form onSubmit={handleSubmit} className="border-t bg-[#0a0d14] px-3 py-2 flex items-center gap-2">
            <span className="text-[#22d3ee]">▸</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoFocus
              spellCheck={false}
              placeholder="type a command…"
              className="flex-1 bg-transparent text-[#e5e7eb] placeholder:text-muted-foreground/40 outline-none text-[12.5px]"
            />
            <Button type="submit" variant="ghost" size="icon" className="size-7 text-[#22d3ee] hover:bg-[#22d3ee]/10" disabled={busy || !input.trim()}>
              <Play className="size-3.5" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
