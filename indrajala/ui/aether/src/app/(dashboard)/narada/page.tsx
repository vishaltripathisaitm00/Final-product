"use client";

export const dynamic = "force-dynamic";

/* NĀRADA — the INDRAJĀLA AI panel. ChatGPT/Claude/Gemini-style replica:
   - Conversation list (left rail)
   - Streaming-ready chat thread (center)
   - Inline tool-call & reasoning blocks
   - Composer with attachments, model switcher, slash commands
   - Suggestion grid on empty state
   Tightly coupled to the v2 backend Cards + Models APIs. */

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  Paperclip,
  Sparkles,
  Plus,
  MoreHorizontal,
  Copy,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  Mic,
  StopCircle,
  ChevronDown,
  MessageSquare,
  Trash2,
  Search,
  Wand2,
  Activity,
  Brain,
  Cpu,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/logo";
import { useModels } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  streaming?: boolean;
  reasoning?: string;
  toolCalls?: { name: string; args: string; result?: string }[];
}

interface Conversation {
  id: string;
  title: string;
  updated: number;
  messages: ChatMessage[];
}

const SUGGESTIONS = [
  { icon: Activity, title: "Summarize today's incidents", prompt: "Summarize the cards opened in the last 24 hours by severity and affected service.", accent: "var(--chart-1)" },
  { icon: Wand2,    title: "Draft a remediation plan",    prompt: "Draft a step-by-step remediation plan for the top critical card, including rollback.", accent: "var(--chart-3)" },
  { icon: Brain,    title: "Find similar past incidents", prompt: "Find past incidents with patterns similar to the most recent critical card.", accent: "var(--chart-2)" },
  { icon: Cpu,      title: "Which agent should I assign?", prompt: "Recommend which agent role should handle the most recent investigating card and why.", accent: "var(--chart-5)" },
];

const STORAGE_KEY = "aether.narada.conversations";

function loadConvos(): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveConvos(list: Conversation[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export default function NaradaPage() {
  const [convos, setConvos] = React.useState<Conversation[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [input, setInput] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const [model, setModel] = React.useState("auto");
  const [search, setSearch] = React.useState("");
  const models = useModels();
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = React.useState(true);

  React.useEffect(() => {
    const list = loadConvos();
    setConvos(list);
    if (list[0]) setActiveId(list[0].id);
  }, []);

  const persist = React.useCallback((next: Conversation[]) => {
    setConvos(next);
    saveConvos(next);
  }, []);

  const active = convos.find((c) => c.id === activeId) ?? null;

  // Auto-scroll to bottom while user is already near the bottom.
  // If the user has scrolled up to read, don't yank them down.
  React.useEffect(() => {
    if (!scrollRef.current) return;
    if (!atBottom) return;
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
  });

  const onScroll = React.useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(distance < 80);
  }, []);

  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setAtBottom(true);
  };

  const newConvo = (initial?: string) => {
    const id = crypto.randomUUID();
    const conv: Conversation = {
      id,
      title: initial ? initial.slice(0, 40) : "New conversation",
      updated: Date.now(),
      messages: [],
    };
    const next = [conv, ...convos];
    persist(next);
    setActiveId(id);
    return conv;
  };

  const deleteConvo = (id: string) => {
    const next = convos.filter((c) => c.id !== id);
    persist(next);
    if (activeId === id) setActiveId(next[0]?.id ?? null);
    toast.success("Conversation deleted");
  };

  const send = async (text: string) => {
    if (!text.trim() || streaming) return;

    let conv = active;
    if (!conv) conv = newConvo(text);

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      ts: Date.now(),
    };
    const aiMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      ts: Date.now(),
      streaming: true,
      reasoning: "",
    };

    let updated = convos.map((c) =>
      c.id === conv!.id
        ? { ...c, title: c.messages.length === 0 ? text.slice(0, 40) : c.title, messages: [...c.messages, userMsg, aiMsg], updated: Date.now() }
        : c
    );
    persist(updated);
    setInput("");
    setStreaming(true);

    // Simulated streaming response. Production: pipe Server-Sent Events
    // from the backend (e.g. /narada/stream) into msg.content / msg.reasoning.
    const fullResponse = synthesizeResponse(text);
    const fullReasoning = synthesizeReasoning(text);

    let i = 0;
    let r = 0;
    const stepReasoning = () => {
      if (r < fullReasoning.length) {
        r = Math.min(fullReasoning.length, r + 8 + Math.floor(Math.random() * 14));
        updated = updated.map((c) =>
          c.id !== conv!.id
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === aiMsg.id ? { ...m, reasoning: fullReasoning.slice(0, r) } : m
                ),
              }
        );
        persist(updated);
      }
    };
    const step = () => {
      if (i < fullResponse.length) {
        i = Math.min(fullResponse.length, i + 4 + Math.floor(Math.random() * 8));
        updated = updated.map((c) =>
          c.id !== conv!.id
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === aiMsg.id ? { ...m, content: fullResponse.slice(0, i) } : m
                ),
              }
        );
        persist(updated);
        setTimeout(step, 18 + Math.random() * 28);
      } else {
        updated = updated.map((c) =>
          c.id !== conv!.id
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === aiMsg.id ? { ...m, streaming: false } : m
                ),
              }
        );
        persist(updated);
        setStreaming(false);
      }
    };
    // Phase 1: reasoning trickle, then phase 2: response token stream
    const reasoningTimer = setInterval(stepReasoning, 80);
    setTimeout(() => {
      clearInterval(reasoningTimer);
      step();
    }, 700);
  };

  const filtered = convos.filter((c) =>
    search ? c.title.toLowerCase().includes(search.toLowerCase()) : true
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nārada"
        description="Your AI co-pilot for infrastructure intelligence. Ask anything."
        icon={Sparkles}
      />

      <div className="px-4 lg:px-6 pb-4">
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 h-[calc(100dvh-200px)] min-h-[520px] max-h-[calc(100dvh-160px)]">
          {/* ── Sidebar: conversation history ────────────────────── */}
          <aside className="hidden lg:flex flex-col rounded-2xl border bg-card/40 backdrop-blur-md overflow-hidden">
            <div className="p-3 border-b">
              <Button
                onClick={() => newConvo()}
                className="w-full justify-start gap-2"
                variant="outline"
              >
                <Plus className="size-3.5" />
                New conversation
              </Button>
              <div className="relative mt-2">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search…"
                  className="pl-7 h-8 text-xs"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0">
              <ul className="p-2 space-y-0.5">
                {filtered.length === 0 ? (
                  <li className="text-[11px] text-center text-muted-foreground py-8 px-3">
                    No conversations yet
                  </li>
                ) : (
                  filtered.map((c) => (
                    <li key={c.id}>
                      <button
                        onClick={() => setActiveId(c.id)}
                        className={cn(
                          "w-full text-left rounded-lg px-2.5 py-2 group flex items-center gap-2 transition-colors",
                          activeId === c.id
                            ? "bg-accent text-accent-foreground"
                            : "hover:bg-accent/50"
                        )}
                      >
                        <MessageSquare className="size-3 text-muted-foreground shrink-0" />
                        <span className="text-xs truncate flex-1">{c.title}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteConvo(c.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </aside>

          {/* ── Thread + composer ────────────────────────────────── */}
          <section className="flex flex-col rounded-2xl border bg-card/30 backdrop-blur-md overflow-hidden relative">
            {/* Model selector strip */}
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b bg-background/40">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-1.5 -ml-2">
                    <Sparkles className="size-3.5 text-primary" />
                    <span className="text-xs font-mono">{model}</span>
                    <ChevronDown className="size-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuItem onClick={() => setModel("auto")}>
                    <Sparkles className="size-3.5 text-primary" />
                    <span className="ml-1">auto · best-fit</span>
                  </DropdownMenuItem>
                  {models.data?.models.slice(0, 8).map((m) => (
                    <DropdownMenuItem key={m.model_name} onClick={() => setModel(m.model_name)}>
                      <Cpu className="size-3.5" />
                      <span className="ml-1 truncate">{m.display_name ?? m.model_name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                {active?.messages.length ?? 0} turn{(active?.messages.length ?? 0) === 1 ? "" : "s"}
              </span>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              onScroll={onScroll}
              className="flex-1 overflow-y-auto min-h-0 relative"
              style={{ overscrollBehavior: "contain" }}
            >
              <div className="px-4 py-6 max-w-3xl mx-auto w-full">
                {!active || active.messages.length === 0 ? (
                  <EmptyState onPick={(p) => send(p)} />
                ) : (
                  <div className="space-y-6">
                    {active.messages.map((m) => (
                      <Message key={m.id} message={m} />
                    ))}
                    {/* Sentinel for scroll-to-bottom anchor */}
                    <div aria-hidden className="h-1" />
                  </div>
                )}
              </div>

              {/* Jump-to-bottom floating button */}
              <AnimatePresence>
                {!atBottom && active && active.messages.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    onClick={jumpToBottom}
                    className="sticky bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border bg-card/90 backdrop-blur-md px-3 py-1.5 text-xs shadow-lg hover:bg-card transition-colors z-10"
                    style={{ marginInline: "auto", width: "fit-content" }}
                  >
                    <ChevronDown className="size-3" />
                    Jump to latest
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            {/* Composer */}
            <div className="border-t bg-background/60 backdrop-blur-md p-3">
              <div className="max-w-3xl mx-auto">
                <Composer
                  value={input}
                  onChange={setInput}
                  onSend={() => send(input)}
                  streaming={streaming}
                />
                <p className="text-[10px] text-center text-muted-foreground mt-2 px-4">
                  Nārada may produce inaccurate intelligence. Verify before applying changes to production.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── Empty state with suggestion grid ─────────────────────── */
function EmptyState({ onPick }: { onPick: (prompt: string) => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-10 text-center"
    >
      <Logo size={64} className="mb-4" />
      <h2 className="text-2xl font-semibold tracking-tight optical">
        How can Nārada help?
      </h2>
      <p className="text-sm text-muted-foreground mt-1.5 max-w-md">
        Diagnose, summarize, plan, or query your infrastructure conversationally.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-8 w-full max-w-2xl">
        {SUGGESTIONS.map((s, i) => {
          const Icon = s.icon;
          return (
            <motion.button
              key={s.title}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.06 + i * 0.04 }}
              onClick={() => onPick(s.prompt)}
              className="float-panel z-1 text-left group"
            >
              <div className="flex items-start gap-3">
                <div
                  className="size-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    background: `color-mix(in oklch, ${s.accent} 14%, transparent)`,
                    color: s.accent,
                  }}
                >
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium group-hover:text-primary transition-colors">
                    {s.title}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                    {s.prompt}
                  </p>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}

/* ── Single message ───────────────────────────────────────── */
function Message({ message }: { message: ChatMessage }) {
  const [reasoningOpen, setReasoningOpen] = React.useState(false);
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex justify-end"
      >
        <div className="max-w-[80%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-primary text-primary-foreground shadow-sm">
          <p className="text-sm whitespace-pre-wrap leading-relaxed optical">{message.content}</p>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex gap-3"
    >
      <Avatar className="size-7 shrink-0">
        <AvatarFallback className="bg-gradient-to-br from-primary to-info text-primary-foreground text-[10px]">
          <Sparkles className="size-3.5" />
        </AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0 space-y-2">
        {/* Reasoning collapsible */}
        {message.reasoning && (
          <button
            onClick={() => setReasoningOpen(!reasoningOpen)}
            className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          >
            <motion.span
              animate={{ rotate: reasoningOpen ? 90 : 0 }}
              transition={{ duration: 0.15 }}
            >
              ▸
            </motion.span>
            <Brain className="size-3" />
            <span>
              {message.streaming && message.reasoning.length < 60
                ? "thinking…"
                : `thought · ${Math.round((message.reasoning.length / 80))}s`}
            </span>
          </button>
        )}
        <AnimatePresence initial={false}>
          {reasoningOpen && message.reasoning && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="rounded-lg border-l-2 border-info/40 bg-muted/30 px-3 py-2 text-xs italic text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {message.reasoning}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Tool call cards */}
        {message.toolCalls?.map((tc, i) => (
          <div
            key={i}
            className="rounded-lg border bg-card/50 px-3 py-2 text-xs space-y-1"
          >
            <div className="flex items-center gap-1.5 text-muted-foreground font-mono uppercase tracking-wider text-[10px]">
              <Cpu className="size-3" />
              {tc.name}
            </div>
            <code className="block text-[11px] text-foreground/80">{tc.args}</code>
          </div>
        ))}

        {/* Assistant content */}
        <div className="prose prose-sm dark:prose-invert max-w-none">
          <p className="text-sm whitespace-pre-wrap leading-relaxed optical text-foreground/95">
            {message.content}
            {message.streaming && (
              <motion.span
                className="inline-block w-0.5 h-3.5 bg-primary ml-0.5 align-middle"
                animate={{ opacity: [1, 0.2, 1] }}
                transition={{ duration: 0.9, repeat: Infinity }}
              />
            )}
          </p>
        </div>

        {/* Actions */}
        {!message.streaming && (
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={() => {
                navigator.clipboard.writeText(message.content);
                toast.success("Copied");
              }}
            >
              <Copy className="size-3" />
            </Button>
            <Button variant="ghost" size="icon" className="size-7">
              <RefreshCw className="size-3" />
            </Button>
            <Button variant="ghost" size="icon" className="size-7">
              <ThumbsUp className="size-3" />
            </Button>
            <Button variant="ghost" size="icon" className="size-7">
              <ThumbsDown className="size-3" />
            </Button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* ── Composer ─────────────────────────────────────────────── */
function Composer({
  value,
  onChange,
  onSend,
  streaming,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  streaming: boolean;
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null);

  // Auto-grow textarea
  React.useEffect(() => {
    if (!ref.current) return;
    ref.current.style.height = "auto";
    ref.current.style.height = `${Math.min(200, ref.current.scrollHeight)}px`;
  }, [value]);

  return (
    <div className="relative rounded-2xl border bg-background shadow-sm focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary transition-all">
      <Textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        placeholder="Message Nārada…"
        rows={1}
        className="border-0 resize-none min-h-[44px] py-3 px-4 pr-24 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none text-sm"
      />
      <div className="absolute right-2 bottom-2 flex items-center gap-1">
        <Button variant="ghost" size="icon" className="size-8">
          <Paperclip className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="size-8">
          <Mic className="size-3.5" />
        </Button>
        <Button
          size="icon"
          className="size-8 rounded-full"
          disabled={!value.trim() && !streaming}
          onClick={onSend}
        >
          {streaming ? <StopCircle className="size-3.5" /> : <Send className="size-3.5" />}
        </Button>
      </div>
    </div>
  );
}

/* ── Mock response synthesizer (replace with backend stream) ── */
function synthesizeResponse(prompt: string): string {
  const p = prompt.toLowerCase();
  if (p.includes("summarize") || p.includes("incident")) {
    return `Here's a summary of recent incidents:

• **3 critical** — affecting prod-cluster/payments and auth-service. Triage agent is investigating the auth flow regression.
• **5 high** — distributed across staging and observability layers. Most are correlated to the 02:14 UTC deployment.
• **12 medium** — primarily resource warnings and slow-query patterns in postgres-primary.

Recommended next step: open the most recent critical card and dispatch the Evidence agent to gather logs, then I can draft a remediation plan.`;
  }
  if (p.includes("remediation") || p.includes("plan")) {
    return `Draft remediation plan:

1. **Isolate** — drain traffic from the affected pod set; advertise maintenance to upstream.
2. **Snapshot** — capture current state (etcd + persistent volumes + sidecar logs).
3. **Apply patch** — roll out the proposed manifest change in canary (5%); verify SLO recovery.
4. **Promote** — if canary green for 10 minutes, promote to 100%.
5. **Verify** — Verification agent confirms metric/log signatures match baseline.

Rollback: if any step fails, the Rollback agent reverts via the snapshot in step 2. Blast radius: contained to 1 service in 1 namespace.`;
  }
  if (p.includes("similar") || p.includes("past")) {
    return `Found 3 historically similar incidents:

• **2026-04-12** — same OOMKill pattern in payments-svc; resolved by raising memory limit + adding HPA. Confidence 92%.
• **2026-02-28** — auth-service crashloop after deploy; resolved via env-var rollback. Confidence 88%.
• **2026-01-09** — postgres connection-leak from sidecar; resolved by replacing the connection pooler. Confidence 76%.

The first match is closest. Should I generate a fix patch based on that pattern?`;
  }
  return `Reviewing your request now.

Based on the current state of the cluster and the cards in flight, I'd suggest starting with a focused investigation on the highest-risk open card. I can dispatch the appropriate agent and report back when the evidence has been gathered.

What would you like me to do next — investigate, summarize, or draft a plan?`;
}

function synthesizeReasoning(prompt: string): string {
  return `Parsing intent → "${prompt.slice(0, 60)}…"
Fetching context: open cards (12), active agents (4), recent timeline (last 24h).
Correlating signals → cross-referencing with success_patterns.
Selecting best-fit response template; ranking by relevance.
Composing answer with grounded references to the kanban state.`;
}
