"use client";

export const dynamic = "force-dynamic";

/* NĀRADA — World-Class AI Panel
   - Conversation list (left rail)
   - Streaming-ready chat thread (center)
   - Slash commands with autocomplete popup
   - Smart follow-up suggestion chips after responses
   - Deep research mode (/deep)
   - Inline tool-call & reasoning blocks
   - Composer with attachments, model switcher, web search, voice
   - Knowledge base panel
   - Premium glassmorphism visual design */

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  Paperclip,
  Sparkles,
  Plus,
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
  ShieldCheck,
  Globe,
  Square,
  X,
  FileText,
  Play,
  Terminal,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldAlert,
  Upload,
  BookOpen,
  Microscope,
  Code2,
  BarChart2,
  Layers,
  Zap,
  Check,
  Calculator,
  Languages,
  Bug,
  ListChecks,
  Link2,
  GitBranch,
  Lightbulb,
  FileSearch,
  ExternalLink,
  Hash,
  Database,
  MessageCircle,
  FolderOpen,
  FileEdit,
  Users,
  Image,
  ArrowRight,
  Eye,
  Wifi,
  AlertCircle,
  Server,
  Clock,
  PanelRightOpen,
  PanelRightClose,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MarkdownRenderer } from "@/components/aether/markdown-renderer";
import { cn } from "@/lib/utils";
import {
  useHealth,
  useCards,
  useNotifications,
  useBraincoreKnowledgeList,
  useBraincoreAgentSessions,
  useBraincoreAvailable,
} from "@/lib/api/hooks";

interface ActionProposal {
  id: string;
  command: string;
  risk: "safe" | "moderate" | "high";
  status: "pending_approval" | "approved" | "rejected" | "running" | "completed" | "failed";
  context?: string;
}

// Internal model ID → branded display label. Internal IDs never appear in the UI.
const _MODEL_LABEL: Record<string, string> = {
  "auto":                               "Dynamic Routing",
  "gpt-4o":                             "Neural Synthesis · Pro",
  "gpt-4o-mini":                        "Neural Core · Lite",
  "o1-preview":                         "Neural Ultra · Reasoning",
  "o1-mini":                            "Neural Ultra · Compact",
  "claude-3-5-sonnet-latest":           "Neural Synthesis · Deep",
  "claude-3-5-haiku-latest":            "Neural Core · Swift",
  "claude-3-opus-20240229":             "Neural Ultra · Opus",
  "gemini-1.5-pro":                     "Neural Synthesis · Vision",
  "gemini-1.5-flash":                   "Neural Core · Flash",
  "gemini-2.0-flash-exp":               "Neural Ultra · Multimodal",
  "llama-3.3-70b-versatile":            "Neural Synthesis · Versatile",
  "llama-3.1-70b-versatile":            "Neural Synthesis · Broad",
  "llama3-70b-8192":                    "Neural Core · LPU",
  "mixtral-8x7b-32768":                 "Neural Synthesis · Sparse MoE",
  "gemma2-9b-it":                       "Neural Core · Balanced",
  "llama-3.3-70b":                      "Neural Synthesis · WSC",
  "llama3.1-70b":                       "Neural Synthesis · WSC II",
  "llama3.1-8b":                        "Neural Core · Compact",
  "Meta-Llama-3.1-405B-Instruct":       "Neural Ultra · 405B",
  "Meta-Llama-3.1-70B-Instruct":        "Neural Synthesis · 70B",
  "Meta-Llama-3.1-8B-Instruct":        "Neural Core · 8B",
  "Meta-Llama-3.2-3B-Instruct":        "Neural Core · 3B",
  "deepseek/deepseek-r1:free":          "Neural Ultra · Research",
  "meta-llama/llama-3.3-70b-instruct:free": "Neural Synthesis · Open",
  "google/gemini-2.0-flash-exp:free":   "Neural Core · Multimodal",
  "mistralai/mistral-7b-instruct:free": "Neural Core · Efficient",
  "llama3":                             "Neural Local · On-Device",
  "neural-react":                       "Neural Engine · ReAct",
  "neural-reason":                      "Neural Engine · Reason",
  "neural-society":                     "Neural Engine · Swarm",
  "neural-self-heal":                   "Neural Engine · SRE",
  "neural":                             "Sovereign Neural Engine",
  "braincore-agent":                    "Sovereign Agent · Agentic",
};
const _modelLabel = (id: string) => _MODEL_LABEL[id] ?? "Neural Engine";

// Slash commands available in the composer
const SLASH_COMMANDS = [
  { cmd: "/deep",      label: "Deep Research",     desc: "Multi-angle web research + structured report",      icon: Microscope,  accent: "var(--chart-2)" },
  { cmd: "/search",    label: "Web Search",        desc: "Targeted live web search for any topic",            icon: Globe,       accent: "var(--chart-1)" },
  { cmd: "/imagine",   label: "Generate Image",    desc: "AI image generation — any scene, 3D, art",          icon: Wand2,       accent: "var(--chart-3)" },
  { cmd: "/explain",   label: "Explain",           desc: "3-level explanation: simple → expert",              icon: Lightbulb,   accent: "var(--chart-1)" },
  { cmd: "/analyze",   label: "Analyze",           desc: "Structured analysis with strengths & risks",        icon: BarChart2,   accent: "var(--chart-3)" },
  { cmd: "/code",      label: "Generate Code",     desc: "Production-quality code for any task",              icon: Code2,       accent: "var(--chart-5)" },
  { cmd: "/debug",     label: "Debug",             desc: "Root-cause analysis + fix for any code or error",   icon: Bug,         accent: "var(--destructive)" },
  { cmd: "/plan",      label: "Action Plan",       desc: "Multi-phase plan with rollback and risk analysis",  icon: ListChecks,  accent: "var(--chart-4)" },
  { cmd: "/math",      label: "Solve Math",        desc: "Step-by-step math solver with verification",        icon: Calculator,  accent: "var(--chart-2)" },
  { cmd: "/translate", label: "Translate",         desc: "Translate to any language with cultural notes",     icon: Languages,   accent: "var(--chart-3)" },
  { cmd: "/summarize", label: "Summarize",         desc: "Condense any text into key points",                 icon: FileSearch,  accent: "var(--chart-5)" },
  { cmd: "/diagram",   label: "Diagram",           desc: "Generate Mermaid diagrams — flow, sequence, ER",    icon: GitBranch,   accent: "var(--chart-1)" },
  { cmd: "/fetch",     label: "Fetch URL",         desc: "Fetch and analyze any web page or resource",        icon: Link2,       accent: "var(--chart-2)" },
  { cmd: "/compare",   label: "Compare",           desc: "Side-by-side comparison table",                     icon: Layers,      accent: "var(--chart-4)" },
  { cmd: "/neural",   label: "Neural Engine",      desc: "Sovereign AI — reasons, plans & executes without external models", icon: Brain, accent: "var(--chart-5)" },
];

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  streaming?: boolean;
  reasoning?: string;
  providerUsed?: string;
  modelUsed?: string;
  toolCalls?: { name: string; args: string; result?: string }[];
  actionProposals?: ActionProposal[];
  kbSources?: string[];
  suggestions?: string[];
  isDeepResearch?: boolean;
  imageUrls?: string[];
  neuralSteps?: NeuralStep[];
  isNeural?: boolean;
}

interface NeuralStep {
  type: string;
  label: string;
  detail?: string;
  confidence?: number;
  done: boolean;
}

interface KbDoc { id: string; name: string; chunk_count: number; embed_model: string; created_at: string }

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
  const [selectedModel, setSelectedModel] = React.useState("auto");
  const [search, setSearch] = React.useState("");

  // AI Vault parameters loaded from settings
  const [vaultKeys, setVaultKeys] = React.useState<Record<string, string>>({});
  const [vaultEnabled, setVaultEnabled] = React.useState<Record<string, boolean>>({});
  const [vaultModels, setVaultModels] = React.useState<Record<string, string>>({});
  const [vaultUrls, setVaultUrls] = React.useState<Record<string, string>>({});
  const [vaultChain, setVaultChain] = React.useState<string[]>([]);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = React.useState(true);
  const [webSearch, setWebSearch] = React.useState(false);
  const [attachments, setAttachments] = React.useState<Array<{ id: string; name: string; size: number; type: string }>>([]);
  const abortRef = React.useRef<{ aborted: boolean }>({ aborted: false });
  const [kbDocs, setKbDocs] = React.useState<KbDoc[]>([]);
  const [kbPanelOpen, setKbPanelOpen] = React.useState(false);
  const [kbUploading, setKbUploading] = React.useState(false);

  // Slash command popup state
  const [slashOpen, setSlashOpen] = React.useState(false);
  const [slashFilter, setSlashFilter] = React.useState("");

  // Sidebar — starts collapsed; user toggles it open
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  // Right context panels: INVESTIGATE (research/knowledge) or OBSERVE (platform health/alerts)
  const [rightPanel, setRightPanel] = React.useState<"none" | "investigate" | "observe">("none");
  const toggleRightPanel = (panel: "investigate" | "observe") =>
    setRightPanel((p) => (p === panel ? "none" : panel));

  // Data for right panels
  const { data: healthData } = useHealth();
  const { data: cardsData } = useCards();
  const { data: notificationsData } = useNotifications(8);
  const { data: knowledgeData } = useBraincoreKnowledgeList();
  const { data: agentSessionsData } = useBraincoreAgentSessions();
  const { data: braincoreAvail } = useBraincoreAvailable();

  const stopGeneration = () => {
    abortRef.current.aborted = true;
    setStreaming(false);
    toast.message("Generation stopped");
  };

  const regenerateLast = () => {
    if (!active || active.messages.length < 2 || streaming) return;
    const reversed = [...active.messages].reverse();
    const lastUser = reversed.find((m) => m.role === "user");
    if (!lastUser) return;
    const lastUserIndex = active.messages.findIndex((m) => m.id === lastUser.id);
    const trimmed = active.messages.slice(0, lastUserIndex + 1);
    const next = convos.map((c) =>
      c.id === active.id ? { ...c, messages: trimmed } : c
    );
    persist(next);
    setTimeout(() => send(lastUser.content), 50);
  };

  const fetchKbDocs = React.useCallback(async () => {
    try {
      const tok = typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
      const r = await fetch("/api/v1/knowledge/docs", { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
      if (r.ok) { const d = await r.json() as { documents: KbDoc[] }; setKbDocs(d.documents ?? []); }
    } catch { /* ignore */ }
  }, []);

  const uploadKbFile = async (file: File) => {
    setKbUploading(true);
    try {
      const text = await file.text();
      const tok = typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
      const r = await fetch("/api/v1/knowledge/ingest/text", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
        body: JSON.stringify({ name: file.name, content: text, mime: file.type || "text/plain" }),
      });
      if (r.ok) { toast.success(`"${file.name}" learned — knowledge base updated`); await fetchKbDocs(); }
      else toast.error("Failed to ingest document");
    } catch (e) { toast.error(`Upload failed: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setKbUploading(false); }
  };

  const deleteKbDoc = async (docId: string, name: string) => {
    const tok = typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
    await fetch(`/api/v1/knowledge/docs/${docId}`, { method: "DELETE", headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
    toast.success(`"${name}" removed from knowledge base`);
    await fetchKbDocs();
  };

  React.useEffect(() => {
    const list = loadConvos();
    setConvos(list);
    if (list[0]) setActiveId(list[0].id);
    fetchKbDocs();

    try {
      const keys = localStorage.getItem("aether.providers.keys");
      const enabled = localStorage.getItem("aether.providers.enabled");
      const modelMap = localStorage.getItem("aether.providers.models");
      const urls = localStorage.getItem("aether.providers.urls");
      const chain = localStorage.getItem("aether.providers.chain");

      if (keys) setVaultKeys(JSON.parse(keys));
      if (enabled) setVaultEnabled(JSON.parse(enabled));
      if (modelMap) setVaultModels(JSON.parse(modelMap));
      if (urls) setVaultUrls(JSON.parse(urls));
      if (chain) setVaultChain(JSON.parse(chain));
    } catch (e) {
      console.warn("Failed to load settings vault configurations:", e);
    }
  }, []);

  const persist = React.useCallback((next: Conversation[]) => {
    setConvos(next);
    saveConvos(next);
  }, []);

  const active = convos.find((c) => c.id === activeId) ?? null;

  // ── P1.4/P1.5: Mode triggers — react to neural steps in the latest message ──
  const latestNeuralSteps = React.useMemo(() => {
    const msgs = active?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].neuralSteps?.length) return msgs[i].neuralSteps!;
    }
    return [];
  }, [active?.messages]);

  // P1.4 — healing/SRE keywords in neural steps → auto-open OBSERVE panel
  React.useEffect(() => {
    if (!latestNeuralSteps.length) return;
    const healKeywords = /heal|remedia|patch|rollback|fix|restart|recovery|sre|incident/i;
    const hasHeal = latestNeuralSteps.some((s) => healKeywords.test(s.label ?? ""));
    if (hasHeal && rightPanel === "none") setRightPanel("observe");
  }, [latestNeuralSteps]); // eslint-disable-line react-hooks/exhaustive-deps

  // P1.5 — diagnosis/investigation keywords → auto-open INVESTIGATE panel
  React.useEffect(() => {
    if (!latestNeuralSteps.length) return;
    const investigateKeywords = /diagnos|analyz|search|research|investigat|root.?cause|evidence/i;
    const hasInvestigate = latestNeuralSteps.some((s) => investigateKeywords.test(s.label ?? ""));
    if (hasInvestigate && rightPanel === "none") setRightPanel("investigate");
  }, [latestNeuralSteps]); // eslint-disable-line react-hooks/exhaustive-deps

  // P1.6 — URL param ?panel=observe opens the OBSERVE panel on mount (e.g. from sidebar platform click)
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const panel = params.get("panel");
    if (panel === "observe") setRightPanel("observe");
    else if (panel === "investigate") setRightPanel("investigate");
  }, []);

  const lastMsgContent = active?.messages[active.messages.length - 1]?.content ?? "";
  React.useEffect(() => {
    if (!atBottom || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lastMsgContent, atBottom]);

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
      title: initial ? initial.replace(/^\/\w+\s*/, "").slice(0, 40) || "New conversation" : "New conversation",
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

  const executeChatRequest = async (
    prompt: string,
    onToken: (token: string) => void,
    onReasoning: (token: string) => void,
    onReasoningChunk: (token: string) => void,
    onMeta: (provider: string, model: string) => void,
    onWebSources: (sources: Array<{ title: string; url: string; snippet: string }>) => void,
    onActionProposals: (proposals: ActionProposal[]) => void,
    onKbSources: (docs: string[]) => void,
    onSuggestions: (chips: string[]) => void,
    onImages: (urls: string[]) => void,
    onToolCall: (tc: { name: string; args: string; result?: string }) => void,
    onNeuralStep: (step: NeuralStep) => void
  ): Promise<boolean> => {
    try {
      const token = typeof window !== "undefined"
        ? window.localStorage.getItem("aether.token") ?? ""
        : "";

      // ── Sovereign Neural Engine — no external LLM ──────────────────────────
      if (selectedModel === "neural" || /^\/neural\s*/i.test(prompt.trim())) {
        onMeta("Indrajāla", "Sovereign Neural Engine");
        onNeuralStep({ type: "start", label: "Neural Cognition Engine activated", done: false });

        const historyMessages = (active?.messages ?? [])
          .filter((m) => !m.streaming && m.content.trim())
          .slice(-6)
          .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 2000) }));

        const response = await fetch("/api/v1/ai/neural-stream", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            prompt: prompt.replace(/^\/neural\s*/i, "").trim() || prompt,
            conversationHistory: historyMessages,
          }),
        });

        if (!response.ok || !response.body) throw new Error(`Neural engine error: HTTP ${response.status}`);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            const clean = line.trim();
            if (!clean.startsWith("data: ")) continue;
            try {
              const ev = JSON.parse(clean.slice(6)) as Record<string, unknown>;
              if (ev.type === "token") onToken(String(ev.token ?? ""));
              else if (ev.type === "reasoning") onReasoning(String(ev.token ?? ""));
              else if (ev.type === "suggestions" && Array.isArray(ev.items)) onSuggestions(ev.items as string[]);
              else if (ev.type === "tool_call") {
                const name = String(ev.name ?? "");
                if (name === "image_generate" && (ev.result as Record<string,unknown>)?.url) {
                  onImages([(ev.result as Record<string,unknown>).url as string]);
                } else {
                  onToolCall({ name, args: JSON.stringify(ev.toolArgs ?? ev.args ?? {}), result: ev.result ? JSON.stringify(ev.result) : undefined });
                }
              }
              else if (ev.type === "neural_perception") onNeuralStep({ type: "perception", label: `Intent: ${String(ev.intent ?? "")}`, detail: String(ev.summary ?? ""), confidence: Number(ev.confidence ?? 0), done: true });
              else if (ev.type === "neural_memory")    onNeuralStep({ type: "memory",    label: `Memory: ${(ev.concepts as string[] ?? []).slice(0,3).join(", ")}`,       confidence: Number(ev.activation ?? 0), done: true });
              else if (ev.type === "neural_reasoning") onNeuralStep({ type: "reasoning", label: String(ev.inference ?? ""), confidence: Number(ev.confidence ?? 0), done: true });
              else if (ev.type === "neural_plan")      onNeuralStep({ type: "plan",      label: `Plan: ${(ev.tasks as string[] ?? []).slice(0,2).join(" → ")}`, done: false });
              else if (ev.type === "neural_task_start") onNeuralStep({ type: "task",     label: `Running: ${String(ev.description ?? ev.tool ?? "")}`, done: false });
              else if (ev.type === "neural_task_done")  onNeuralStep({ type: "task_done",label: String(ev.summary ?? "done"), confidence: Number(ev.confidence ?? 0.9), done: true });
              else if (ev.type === "neural_task_fail")  onNeuralStep({ type: "task_fail",label: `Failed: ${String(ev.error ?? "")}`, done: true });
              else if (ev.type === "neural_synthesis")  onNeuralStep({ type: "synthesis",label: `Synthesizing (${String(ev.evidence_count ?? 0)} sources)`, done: false });
              else if (ev.type === "neural_done")       onNeuralStep({ type: "done",     label: `Done: ${String(ev.steps ?? 0)} steps · ${String(ev.tools_used ?? 0)} tools`, confidence: Number(ev.confidence ?? 0.9), done: true });
            } catch { /* ignore parse errors */ }
          }
        }
        return true;
      }

      if (selectedModel.startsWith("neural-")) {
        const sub = selectedModel.slice("neural-".length);
        onMeta("Indrajāla Neural Engine", `Phase ${sub === "react" ? "2 ReAct Agent" : sub === "reason" ? "3 Reasoning Engine" : sub === "society" ? "4 Debate Society" : "5 Self-Healer"}`);
        onReasoningChunk(`Engaging Indrajāla Neural Engine [Phase ${sub.toUpperCase()}] to analyze: "${prompt}"...\n`);

        let body: Record<string, unknown> = {};
        if (sub === "react") {
          body = { query: prompt, namespace: "default", approved: true };
        } else if (sub === "reason") {
          body = { query: prompt, max_depth: 3, enable_backtracking: true };
        } else if (sub === "society") {
          body = { query: prompt, debate_rounds: 2, system_instructions: "Perform rigorous debate." };
        } else if (sub === "self-heal") {
          body = { anomaly_id: crypto.randomUUID(), service_name: "payment-api", description: prompt, platform_type: "kubernetes" };
        }

        const response = await fetch(`/api/v1/neural/${sub}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { "Authorization": `Bearer ${token}` } : {}) },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `HTTP ${response.status} from Neural Engine`);
        }

        const result = await response.json();

        if (sub === "react") {
          onReasoning(`Neural ReAct sequence executed. Iterations: ${result.iterations ?? 1}`);
          if (result.thought_log && Array.isArray(result.thought_log)) {
            result.thought_log.forEach((t: string) => onReasoning(`[Thought] ${t}`));
          }
          onToken(result.final_answer || "ReAct execution completed successfully.");
        } else if (sub === "reason") {
          onReasoning(`Meta-Reasoning engine generated optimal strategy.`);
          if (result.deductions && Array.isArray(result.deductions)) {
            result.deductions.forEach((d: string) => onReasoning(`[Deduction] ${d}`));
          }
          onToken(result.final_answer || "Reasoning solved successfully.");
        } else if (sub === "society") {
          onReasoning(`Multi-Agent debate complete. Debaters: ${result.participants?.join(", ") ?? "SRE swarm"}`);
          if (result.debate_transcript) onReasoning(`[Transcript]\n${result.debate_transcript}`);
          onToken(result.final_answer || "Debate finished.");
        } else if (sub === "self-heal") {
          onReasoning(`Self-healing complete. Status: ${result.remediation_status || "Plan Curated"}`);
          if (result.anomalies_found && Array.isArray(result.anomalies_found)) {
            result.anomalies_found.forEach((a: string) => onReasoning(`[Anomaly] ${a}`));
          }
          onToken(result.recommended_remediation_plan || "Remediation plan generated.");
        }

        return true;
      }

      // ── BrainCore Autonomous Agent (streaming SSE) ────────────────────────
      if (selectedModel === "braincore-agent") {
        onMeta("Indrajāla", "Autonomous Agent");
        onNeuralStep({ type: "start", label: "Autonomous agent initialising…", done: false });

        // 1 — Start agent session
        const startRes = await fetch("/api/v1/braincore/agent/start", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ objective: prompt }),
        });
        if (!startRes.ok) {
          const e = await startRes.json().catch(() => ({})) as Record<string, unknown>;
          throw new Error((e.error as string) || `Agent start failed: HTTP ${startRes.status}`);
        }
        const startData = await startRes.json() as Record<string, unknown>;
        const agentSessionId = startData.session_id as string | undefined;
        if (!agentSessionId) throw new Error("Agent session ID not returned by BrainCore");

        onNeuralStep({ type: "tool", label: `Agent session started`, done: false });

        // 2 — Stream SSE events
        const streamRes = await fetch(`/api/v1/braincore/agent/stream/${agentSessionId}`, {
          headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        });
        if (!streamRes.ok || !streamRes.body) throw new Error("BrainCore agent stream unavailable");

        const reader = streamRes.body.getReader();
        const dec = new TextDecoder();
        let ssBuf = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          ssBuf += dec.decode(value, { stream: true });
          const lines = ssBuf.split("\n");
          ssBuf = lines.pop() ?? "";

          for (const line of lines) {
            const raw = line.trim();
            if (!raw || raw.startsWith(":")) continue;
            const payload = raw.startsWith("data: ") ? raw.slice(6) : raw;
            try {
              const ev = JSON.parse(payload) as Record<string, unknown>;
              const evType = String(ev.type ?? "");
              const evContent = ev.content;

              if (evType === "done") {
                onNeuralStep({ type: "done", label: "Agent task completed", done: true });
                break;
              } else if (evType === "error") {
                onReasoning(`[Error] ${String(evContent ?? "unknown error")}`);
              } else if (evType === "final_report") {
                const report = typeof evContent === "string" ? evContent
                  : typeof evContent === "object" && evContent !== null
                    ? JSON.stringify(evContent, null, 2)
                    : String(evContent ?? "");
                onToken(report);
              } else if (evType === "plan") {
                const steps = (typeof evContent === "object" && evContent !== null && Array.isArray((evContent as Record<string, unknown>).steps))
                  ? ((evContent as Record<string, unknown>).steps as string[]).join("; ")
                  : "";
                onReasoning(`[Plan] ${steps}`);
                onNeuralStep({ type: "tool", label: `Planning: ${steps.slice(0, 80)}`, done: false });
              } else if (evType === "thought") {
                onReasoning(`[Thought] ${String(evContent ?? "")}`);
              } else if (evType === "tool_call") {
                const tc = typeof evContent === "object" && evContent !== null ? evContent as Record<string, unknown> : {};
                onNeuralStep({ type: "tool", label: `Tool: ${String(tc.tool ?? "unknown")}`, done: false });
                onReasoning(`[Tool call] ${String(tc.tool ?? "")} — ${JSON.stringify(tc.arguments ?? {}).slice(0, 120)}`);
              } else if (evType === "tool_result") {
                const tr = typeof evContent === "object" && evContent !== null ? evContent as Record<string, unknown> : {};
                onNeuralStep({ type: "tool", label: `Result: ${String(tr.tool ?? "")}`, done: true });
              } else if (evType === "reflection") {
                onReasoning(`[Reflection] ${typeof evContent === "string" ? evContent : JSON.stringify(evContent).slice(0, 200)}`);
              } else if (evType === "status") {
                onNeuralStep({ type: "start", label: String(evContent ?? ""), done: false });
              } else if (evType === "ask_user") {
                const q = typeof evContent === "object" && evContent !== null ? (evContent as Record<string, unknown>).question : evContent;
                onToken(`\n\n**Agent needs your input:**\n${String(q ?? "Please respond in the chat.")}`);
              } else if (evContent !== undefined) {
                // streaming token chunks (content field)
                if ("content" in ev && typeof ev.content === "string") {
                  onToken(ev.content as string);
                }
              }
            } catch {
              // non-JSON line — ignore
            }
          }
        }

        return true;
      }

      const TOOL_CMD_RE = /^\s*(kubectl|helm|k9s|bash|sh|docker|podman|curl|wget|git|terraform|ansible|python3?|node)\s+/i;
      const isCommand = TOOL_CMD_RE.test(prompt);
      if (isCommand) onReasoning(`Command detected — routing to agentic sandbox executor…`);

      const storedSessionId = typeof window !== "undefined"
        ? window.localStorage.getItem("aether.sandbox.session") ?? undefined
        : undefined;

      const historyMessages = (active?.messages ?? [])
        .filter((m) => !m.streaming && m.content.trim())
        .slice(-12)
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 4000) }));

      const response = await fetch(`/api/v1/ai/chat-stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { "Authorization": `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          prompt,
          selectedModel,
          webSearch,
          toolUse: isCommand,
          sessionId: storedSessionId,
          vaultKeys,
          vaultEnabled,
          vaultModels,
          vaultUrls,
          vaultChain,
          conversationHistory: historyMessages,
        }),
      });

      if (!response.ok) throw new Error(`HTTP Error status: ${response.status}`);
      if (!response.body) throw new Error("No response body received from server.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine) continue;

          if (cleanLine.startsWith("data: ")) {
            const dataStr = cleanLine.slice(6);
            try {
              const data = JSON.parse(dataStr);
              if (data.type === "token") {
                onToken(data.token);
              } else if (data.type === "reasoning") {
                onReasoning(data.token);
              } else if (data.type === "reasoning_chunk") {
                onReasoningChunk(data.token);
              } else if (data.type === "meta") {
                onMeta(data.provider, data.model);
              } else if (data.type === "suggestions") {
                if (Array.isArray(data.chips)) onSuggestions(data.chips as string[]);
              } else if (data.type === "tool_call") {
                if (data.name === "web_search" && Array.isArray(data.result)) {
                  onWebSources(data.result as Array<{ title: string; url: string; snippet: string }>);
                } else if (data.name === "knowledge_recall" && Array.isArray(data.result)) {
                  onKbSources(data.result as string[]);
                } else if (data.name === "image_generate" && data.result && typeof (data.result as Record<string, unknown>).url === "string") {
                  onImages([(data.result as Record<string, unknown>).url as string]);
                } else if (data.name === "math_eval" || data.name === "web_fetch") {
                  onToolCall({
                    name: String(data.name),
                    args: String(data.args ?? ""),
                    result: data.result ? JSON.stringify(data.result) : undefined,
                  });
                } else {
                  onReasoning(`⚙ Tool: ${data.name}${data.args ? ` → ${String(data.args).slice(0, 120)}` : ""}`);
                }
              } else if (data.type === "tool_result") {
                if (data.session_id && typeof window !== "undefined") {
                  window.localStorage.setItem("aether.sandbox.session", String(data.session_id));
                }
                if (data.error) {
                  onReasoning(`⚠ Tool error: ${String(data.error)}`);
                } else {
                  const preview = String(data.stdout ?? "").slice(0, 300);
                  onReasoning(`✓ Exit ${data.exit_code ?? 0}${preview ? `\n${preview}` : ""}`);
                }
              } else if (data.type === "action_proposals") {
                onActionProposals(data.proposals as ActionProposal[]);
              } else if (data.type === "suggestions" && Array.isArray(data.items)) {
                onSuggestions(data.items as string[]);
              } else if (data.type === "neural_perception") {
                onReasoning(`[Neural] Perception: ${String(data.summary ?? "")}`);
                onNeuralStep({ type: "perception", label: `Intent: ${String(data.intent ?? "")}`, detail: String(data.summary ?? ""), confidence: Number(data.confidence ?? 0), done: true });
              } else if (data.type === "neural_memory") {
                const concepts = (data.concepts as string[] | undefined ?? []).slice(0, 4).join(", ");
                onNeuralStep({ type: "memory", label: `Memory activated: ${concepts}`, confidence: Number(data.activation ?? 0), done: true });
              } else if (data.type === "neural_reasoning") {
                onReasoning(`[Neural] ${String(data.inference ?? "")}`);
                onNeuralStep({ type: "reasoning", label: String(data.inference ?? ""), confidence: Number(data.confidence ?? 0), done: true });
              } else if (data.type === "neural_plan") {
                const taskList = (data.tasks as string[] | undefined ?? []).slice(0, 3).join(" → ");
                onNeuralStep({ type: "plan", label: `Plan: ${taskList}`, done: false });
              } else if (data.type === "neural_task_start") {
                onNeuralStep({ type: "task", label: `Executing: ${String(data.description ?? data.tool ?? "")}`, done: false });
              } else if (data.type === "neural_task_done") {
                onNeuralStep({ type: "task_done", label: String(data.summary ?? "done"), confidence: Number(data.confidence ?? 0), done: true });
              } else if (data.type === "neural_task_fail") {
                onNeuralStep({ type: "task_fail", label: `Failed: ${String(data.error ?? "")}`, done: true });
              } else if (data.type === "neural_synthesis") {
                onNeuralStep({ type: "synthesis", label: `Synthesizing (${String(data.evidence_count ?? 0)} evidence sources)`, done: false });
              } else if (data.type === "neural_done") {
                onNeuralStep({ type: "done", label: `Neural complete: ${String(data.steps ?? 0)} steps, ${String(data.tools_used ?? 0)} tools`, confidence: Number(data.confidence ?? 0), done: true });
              } else if (data.type === "tool_call" && data.name) {
                // Already handled above for special cases — catch-all for integration tools
                if (!["web_search","image_generate","math_eval","web_fetch","knowledge_recall"].includes(String(data.name))) {
                  onToolCall({
                    name: String(data.name),
                    args: typeof data.args === "string" ? data.args : JSON.stringify(data.args ?? {}),
                    result: data.result ? JSON.stringify(data.result) : undefined,
                  });
                }
              } else if (data.type === "error") {
                throw new Error(data.detail || "Server stream pipeline error.");
              }
            } catch (e) {
              if (e instanceof Error) throw e;
            }
          }
        }
      }

      return true;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      toast.error(`AI Proxy Pipeline Error: ${errMsg}`);
      onReasoning(`AI Pipeline Error: ${errMsg}`);
      return false;
    }
  };

  const send = async (text: string) => {
    if (!text.trim() || streaming) return;

    const isDeepResearch = /^\/deep\s+/i.test(text.trim());

    let conv = active;
    // BUGFIX: build baseConvos inline so React stale-closure doesn't cause
    // the new conversation to be invisible when mapping to add messages.
    let baseConvos = convos;

    if (!conv) {
      const id = crypto.randomUUID();
      conv = {
        id,
        title: text.replace(/^\/\w+\s*/, "").slice(0, 40) || "New conversation",
        updated: Date.now(),
        messages: [],
      };
      baseConvos = [conv, ...convos]; // include new conv in base immediately
      setActiveId(id);
    }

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
      isDeepResearch,
      toolCalls: webSearch || /^\/search\s+/i.test(text.trim()) || isDeepResearch
        ? [{ name: "web_search", args: text, result: "indexing sources…" }]
        : [],
    };

    let updated = baseConvos.map((c) =>
      c.id === conv!.id
        ? { ...c, title: c.messages.length === 0 ? text.replace(/^\/\w+\s*/, "").slice(0, 40) || text.slice(0, 40) : c.title, messages: [...c.messages, userMsg, aiMsg], updated: Date.now() }
        : c
    );
    persist(updated);
    setInput("");
    setStreaming(true);

    let accumulatedContent = "";
    let accumulatedReasoning = "";

    const appendToken = (token: string) => {
      accumulatedContent += token;
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, content: accumulatedContent } : m
          ),
        }
      );
      persist(updated);
    };

    const appendReasoning = (token: string) => {
      accumulatedReasoning += (accumulatedReasoning ? "\n" : "") + token;
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, reasoning: accumulatedReasoning } : m
          ),
        }
      );
      persist(updated);
    };

    const appendReasoningChunk = (token: string) => {
      accumulatedReasoning += token;
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, reasoning: accumulatedReasoning } : m
          ),
        }
      );
      persist(updated);
    };

    const setMeta = (provider: string, model: string) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, providerUsed: provider, modelUsed: model } : m
          ),
        }
      );
      persist(updated);
    };

    const setWebSources = (sources: Array<{ title: string; url: string; snippet: string }>) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id
              ? {
                  ...m,
                  toolCalls: [
                    { name: "web_search", args: text, result: JSON.stringify(sources) },
                    ...(m.toolCalls ?? []).filter((tc) => tc.name !== "web_search"),
                  ],
                }
              : m
          ),
        }
      );
      persist(updated);
    };

    const appendActionProposals = (proposals: ActionProposal[]) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, actionProposals: proposals } : m
          ),
        }
      );
      persist(updated);
    };

    const setKbSourcesOnMsg = (docs: string[]) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, kbSources: docs } : m
          ),
        }
      );
      persist(updated);
    };

    const setSuggestions = (chips: string[]) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, suggestions: chips } : m
          ),
        }
      );
      persist(updated);
    };

    const appendImages = (urls: string[]) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, imageUrls: [...(m.imageUrls ?? []), ...urls] } : m
          ),
        }
      );
      persist(updated);
    };

    const appendToolCall = (tc: { name: string; args: string; result?: string }) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id
              ? { ...m, toolCalls: [...(m.toolCalls ?? []).filter((x) => x.name !== tc.name), tc] }
              : m
          ),
        }
      );
      persist(updated);
    };

    const appendNeuralStep = (step: NeuralStep) => {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id
              ? { ...m, neuralSteps: [...(m.neuralSteps ?? []), step], isNeural: true }
              : m
          ),
        }
      );
      persist(updated);
    };

    const bffSuccess = await executeChatRequest(
      text, appendToken, appendReasoning, appendReasoningChunk,
      setMeta, setWebSources, appendActionProposals, setKbSourcesOnMsg, setSuggestions, appendImages, appendToolCall, appendNeuralStep
    );

    if (bffSuccess) {
      updated = updated.map((c) =>
        c.id !== conv!.id ? c : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === aiMsg.id ? { ...m, streaming: false } : m
          ),
        }
      );
      persist(updated);
      setStreaming(false);
      return;
    }

    appendReasoning("AI pipeline failed. Please verify your keys under Settings → Providers.");
    updated = updated.map((c) =>
      c.id !== conv!.id ? c : {
        ...c,
        messages: c.messages.map((m) =>
          m.id === aiMsg.id
            ? { ...m, streaming: false, content: m.content || "Error: Failed to connect to AI pipeline. Please verify your keys under Settings." }
            : m
        ),
      }
    );
    persist(updated);
    setStreaming(false);
  };

  const filtered = convos.filter((c) =>
    search ? c.title.toLowerCase().includes(search.toLowerCase()) : true
  );

  // Slash command popup logic
  const handleInputChange = (val: string) => {
    setInput(val);
    const trimmed = val.trimStart();
    if (trimmed.startsWith("/") && !trimmed.includes(" ")) {
      const filter = trimmed.slice(1).toLowerCase();
      setSlashFilter(filter);
      setSlashOpen(true);
    } else {
      setSlashOpen(false);
    }
  };

  const applySlashCommand = (cmd: string) => {
    setInput(cmd + " ");
    setSlashOpen(false);
  };

  const filteredSlashCommands = SLASH_COMMANDS.filter(
    (c) => !slashFilter || c.cmd.slice(1).startsWith(slashFilter) || c.label.toLowerCase().startsWith(slashFilter)
  );

  // Derive the narada mode from the active right panel for tri-accent CSS
  const naradaMode = rightPanel !== "none" ? rightPanel : undefined;

  return (
    <div
      className="flex flex-col h-[calc(100dvh-64px)]"
      data-narada-mode={naradaMode}
    >
      {/* Top bar — minimal chrome */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b bg-background/95 backdrop-blur-sm shrink-0 h-12">
        {/* Sidebar toggle */}
        <button
          type="button"
          onClick={() => setSidebarOpen((o) => !o)}
          className={cn(
            "p-1.5 rounded-lg transition-colors text-muted-foreground hover:text-foreground",
            sidebarOpen ? "bg-accent/60 text-foreground" : "hover:bg-accent/50"
          )}
          title={sidebarOpen ? "Collapse sidebar" : "Open sidebar"}
        >
          <MessageSquare className="size-4" />
        </button>
        {/* New conversation */}
        <button
          type="button"
          onClick={() => { abortRef.current.aborted = false; newConvo(); }}
          className="p-1.5 rounded-lg hover:bg-accent/50 text-muted-foreground hover:text-foreground transition-colors"
          title="New conversation"
        >
          <Plus className="size-4" />
        </button>

        {/* Center: engine indicator */}
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center gap-1.5 rounded-full border border-border/40 bg-muted/30 px-2.5 py-1">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="text-[10px] font-mono text-muted-foreground/80 leading-none">{_modelLabel(selectedModel)}</span>
          </div>
        </div>

        {/* Right panel toggles */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => toggleRightPanel("investigate")}
            title="INVESTIGATE — Knowledge & Research context"
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-mono font-medium tracking-wide transition-all duration-200 select-none",
              rightPanel === "investigate"
                ? "bg-orange-500/15 text-orange-300 border border-orange-500/30 shadow-[0_0_12px_rgba(249,115,22,0.12)]"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent hover:border-border/40"
            )}
          >
            <Microscope className="size-3.5 shrink-0" />
            <span>INVEST</span>
          </button>
          <button
            type="button"
            onClick={() => toggleRightPanel("observe")}
            title="OBSERVE — Platform health & alerts"
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-mono font-medium tracking-wide transition-all duration-200 select-none",
              rightPanel === "observe"
                ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-[0_0_12px_rgba(6,182,212,0.12)]"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent hover:border-border/40"
            )}
          >
            <Eye className="size-3.5 shrink-0" />
            <span>OBSERVE</span>
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">

        {/* Sidebar: conversation history — collapsible */}
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside
              key="sidebar"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 260, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col border-r bg-card/30 backdrop-blur-sm overflow-hidden shrink-0"
              style={{ minWidth: 0 }}
            >
              <div className="p-3 border-b flex flex-col gap-2">
                <Button
                  onClick={() => { abortRef.current.aborted = false; newConvo(); }}
                  className="w-full justify-start gap-2"
                  variant="ghost"
                  size="sm"
                >
                  <Plus className="size-3.5" />
                  New conversation
                </Button>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search…"
                    className="pl-7 h-7 text-xs bg-background/40"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto min-h-0 py-1.5">
                {filtered.length === 0 ? (
                  <p className="text-[11px] text-center text-muted-foreground py-8 px-3">No conversations yet</p>
                ) : (
                  <ul className="px-2 space-y-0.5">
                    {filtered.map((c) => (
                      <li key={c.id}>
                        <div
                          className={cn(
                            "rounded-lg px-2.5 py-2 group flex items-center gap-2 transition-colors cursor-pointer",
                            activeId === c.id ? "bg-accent text-accent-foreground" : "hover:bg-accent/40"
                          )}
                          role="button"
                          tabIndex={0}
                          onClick={() => setActiveId(c.id)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActiveId(c.id); } }}
                        >
                          <MessageSquare className="size-3 text-muted-foreground shrink-0" />
                          <span className="text-xs truncate flex-1 leading-tight">{c.title}</span>
                          <button
                            type="button"
                            aria-label="Delete"
                            onClick={(e) => { e.stopPropagation(); deleteConvo(c.id); }}
                            className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Neural Knowledge Base — collapsible */}
              <div className="border-t shrink-0">
                <button
                  type="button"
                  onClick={() => setKbPanelOpen(!kbPanelOpen)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-accent/30 transition-colors"
                >
                  <span className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                    <Brain className="size-3 text-primary/60" />
                    Knowledge
                    {kbDocs.length > 0 && (
                      <span className="rounded-full bg-primary/15 text-primary text-[9px] px-1.5 py-0.5 font-mono leading-none">{kbDocs.length}</span>
                    )}
                  </span>
                  <motion.span animate={{ rotate: kbPanelOpen ? 180 : 0 }} transition={{ duration: 0.15 }}>
                    <ChevronDown className="size-3 text-muted-foreground" />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {kbPanelOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <KbSidebarPanel docs={kbDocs} uploading={kbUploading} onUpload={uploadKbFile} onDelete={deleteKbDoc} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Thread + composer */}
        <section className="flex flex-col flex-1 min-w-0 overflow-hidden relative bg-background">

          {/* Model Selector — kept for internal wiring, visually hidden in header strip */}
          <div className="hidden">
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 hover:bg-muted/40">
                    <Sparkles className="size-3.5 text-primary animate-pulse" />
                    <span className="text-xs font-mono font-medium">{_modelLabel(selectedModel)}</span>
                    <ChevronDown className="size-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64 max-h-[380px] overflow-y-auto">
                  <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Orchestrator</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setSelectedModel("auto")} className="gap-2">
                    <Sparkles className="size-3.5 text-primary" />
                    <div>
                      <p className="text-xs font-medium">Dynamic Routing</p>
                      <p className="text-[10px] text-muted-foreground">Selects best-fit engine automatically</p>
                    </div>
                  </DropdownMenuItem>

                  {(vaultEnabled["openai"] || vaultEnabled["anthropic"] || vaultEnabled["google"] || vaultEnabled["groq"] || vaultEnabled["cerebras"] || vaultEnabled["openrouter"]) && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Tier I — Rapid Response</DropdownMenuLabel>
                      {vaultEnabled["openai"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("gpt-4o-mini")} className="gap-2">
                          <Cpu className="size-3.5 text-blue-400" />
                          <span className="text-xs font-mono">{_modelLabel("gpt-4o-mini")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["anthropic"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("claude-3-5-haiku-latest")} className="gap-2">
                          <Cpu className="size-3.5 text-orange-400" />
                          <span className="text-xs font-mono">{_modelLabel("claude-3-5-haiku-latest")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["google"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("gemini-1.5-flash")} className="gap-2">
                          <Cpu className="size-3.5 text-violet-400" />
                          <span className="text-xs font-mono">{_modelLabel("gemini-1.5-flash")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["groq"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("llama3-70b-8192")} className="gap-2">
                          <Cpu className="size-3.5 text-emerald-400" />
                          <span className="text-xs font-mono">{_modelLabel("llama3-70b-8192")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["cerebras"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("llama3.1-8b")} className="gap-2">
                          <Cpu className="size-3.5 text-orange-400" />
                          <span className="text-xs font-mono">{_modelLabel("llama3.1-8b")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["openrouter"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("mistralai/mistral-7b-instruct:free")} className="gap-2">
                          <Cpu className="size-3.5 text-teal-400" />
                          <span className="text-xs font-mono">{_modelLabel("mistralai/mistral-7b-instruct:free")}</span>
                        </DropdownMenuItem>
                      )}
                    </>
                  )}

                  {(vaultEnabled["openai"] || vaultEnabled["anthropic"] || vaultEnabled["google"] || vaultEnabled["groq"] || vaultEnabled["cerebras"] || vaultEnabled["sambanova"] || vaultEnabled["openrouter"]) && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Tier II — Deep Synthesis</DropdownMenuLabel>
                      {vaultEnabled["openai"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("gpt-4o")} className="gap-2">
                          <Cpu className="size-3.5 text-blue-400" />
                          <span className="text-xs font-mono">{_modelLabel("gpt-4o")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["anthropic"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("claude-3-5-sonnet-latest")} className="gap-2">
                          <Cpu className="size-3.5 text-orange-400" />
                          <span className="text-xs font-mono">{_modelLabel("claude-3-5-sonnet-latest")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["google"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("gemini-1.5-pro")} className="gap-2">
                          <Cpu className="size-3.5 text-violet-400" />
                          <span className="text-xs font-mono">{_modelLabel("gemini-1.5-pro")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["groq"] && ["llama-3.3-70b-versatile", "llama-3.1-70b-versatile", "mixtral-8x7b-32768"].map((m) => (
                        <DropdownMenuItem key={m} onClick={() => setSelectedModel(m)} className="gap-2">
                          <Cpu className="size-3.5 text-emerald-400" />
                          <span className="text-xs font-mono">{_modelLabel(m)}</span>
                        </DropdownMenuItem>
                      ))}
                      {vaultEnabled["cerebras"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("llama-3.3-70b")} className="gap-2">
                          <Cpu className="size-3.5 text-orange-400" />
                          <span className="text-xs font-mono">{_modelLabel("llama-3.3-70b")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["sambanova"] && ["Meta-Llama-3.1-70B-Instruct", "Meta-Llama-3.1-8B-Instruct", "Meta-Llama-3.2-3B-Instruct"].map((m) => (
                        <DropdownMenuItem key={m} onClick={() => setSelectedModel(m)} className="gap-2">
                          <Cpu className="size-3.5 text-rose-400" />
                          <span className="text-xs font-mono">{_modelLabel(m)}</span>
                        </DropdownMenuItem>
                      ))}
                      {vaultEnabled["openrouter"] && ["meta-llama/llama-3.3-70b-instruct:free", "google/gemini-2.0-flash-exp:free", "mistralai/mistral-7b-instruct:free"].map((m) => (
                        <DropdownMenuItem key={m} onClick={() => setSelectedModel(m)} className="gap-2">
                          <Cpu className="size-3.5 text-teal-400" />
                          <span className="text-xs font-mono">{_modelLabel(m)}</span>
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}

                  {(vaultEnabled["openai"] || vaultEnabled["anthropic"] || vaultEnabled["google"] || vaultEnabled["sambanova"] || vaultEnabled["openrouter"]) && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Tier III — Supreme Reasoning</DropdownMenuLabel>
                      {vaultEnabled["openai"] && ["o1-preview", "o1-mini"].map((m) => (
                        <DropdownMenuItem key={m} onClick={() => setSelectedModel(m)} className="gap-2">
                          <Cpu className="size-3.5 text-blue-400" />
                          <span className="text-xs font-mono">{_modelLabel(m)}</span>
                        </DropdownMenuItem>
                      ))}
                      {vaultEnabled["anthropic"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("claude-3-opus-20240229")} className="gap-2">
                          <Cpu className="size-3.5 text-orange-400" />
                          <span className="text-xs font-mono">{_modelLabel("claude-3-opus-20240229")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["google"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("gemini-2.0-flash-exp")} className="gap-2">
                          <Cpu className="size-3.5 text-violet-400" />
                          <span className="text-xs font-mono">{_modelLabel("gemini-2.0-flash-exp")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["sambanova"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("Meta-Llama-3.1-405B-Instruct")} className="gap-2">
                          <Cpu className="size-3.5 text-rose-400" />
                          <span className="text-xs font-mono">{_modelLabel("Meta-Llama-3.1-405B-Instruct")}</span>
                        </DropdownMenuItem>
                      )}
                      {vaultEnabled["openrouter"] && (
                        <DropdownMenuItem onClick={() => setSelectedModel("deepseek/deepseek-r1:free")} className="gap-2">
                          <Cpu className="size-3.5 text-teal-400" />
                          <span className="text-xs font-mono">{_modelLabel("deepseek/deepseek-r1:free")}</span>
                        </DropdownMenuItem>
                      )}
                    </>
                  )}

                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Local · On-Device</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setSelectedModel("llama3")} className="gap-2">
                    <Cpu className="size-3.5 text-muted-foreground" />
                    <span className="text-xs font-mono">{_modelLabel("llama3")}</span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Neural Agentic Swarm</DropdownMenuLabel>
                  {[
                    { id: "neural-react",     color: "text-violet-400", phase: "Phase 2", desc: "Autonomous ReAct Agent solver" },
                    { id: "neural-reason",    color: "text-indigo-400", phase: "Phase 3", desc: "Meta-Reasoning strategy solver" },
                    { id: "neural-society",   color: "text-pink-400",   phase: "Phase 4", desc: "Multi-Agent swarm debate" },
                    { id: "neural-self-heal", color: "text-red-400",    phase: "Phase 5", desc: "Autonomous SRE remediation" },
                  ].map((n) => (
                    <DropdownMenuItem key={n.id} onClick={() => setSelectedModel(n.id)} className="gap-2">
                      <Sparkles className={cn("size-3.5 animate-pulse", n.color)} />
                      <div>
                        <p className="text-xs font-mono">{_modelLabel(n.id)} ({n.phase})</p>
                        <p className="text-[10px] text-muted-foreground">{n.desc}</p>
                      </div>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

          </div>

          {/* Messages Stream */}
          <div
            ref={scrollRef}
            onScroll={onScroll}
            className="flex-1 overflow-y-auto min-h-0 relative scroll-smooth"
            style={{ overscrollBehavior: "contain" }}
          >
            {(!active || active.messages.length === 0) ? (
              <div className="flex items-start justify-center h-full overflow-y-auto px-4 pt-4 pb-2">
                <div className="w-full max-w-2xl">
                  <EmptyState onPick={(p) => { abortRef.current.aborted = false; send(p); }} />
                </div>
              </div>
            ) : (
              <div className="px-4 py-6 max-w-3xl mx-auto w-full">
                {/* aria-live: screen readers announce new assistant messages as they arrive */}
                <div
                  className="space-y-6"
                  role="log"
                  aria-live="polite"
                  aria-label="Nārada conversation"
                  aria-atomic="false"
                  aria-relevant="additions"
                >
                  {active.messages.map((m, i) => {
                    const isLastAssistant =
                      m.role === "assistant" &&
                      i === active.messages.length - 1 &&
                      !m.streaming;
                    return (
                      <Message
                        key={m.id}
                        message={m}
                        onRegenerate={isLastAssistant ? regenerateLast : undefined}
                        onSuggestionClick={(s) => { abortRef.current.aborted = false; send(s); }}
                        showSuggestions={isLastAssistant}
                      />
                    );
                  })}
                  <div aria-hidden className="h-4" />
                </div>
              </div>
            )}

            <AnimatePresence>
              {!atBottom && active && active.messages.length > 0 && (
                <motion.button
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  onClick={jumpToBottom}
                  className="sticky bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border bg-card/90 backdrop-blur-md px-3 py-1.5 text-xs shadow-lg hover:bg-card transition-colors z-10 font-medium"
                  style={{ marginInline: "auto", width: "fit-content" }}
                >
                  <ChevronDown className="size-3 animate-bounce" />
                  Jump to latest
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* Composer — Claude-style clean bottom bar */}
          <div className="border-t bg-background/80 backdrop-blur-md px-4 pt-3 pb-4 relative shrink-0">
            {/* Slash command popup — anchored above composer */}
            <AnimatePresence>
              {slashOpen && filteredSlashCommands.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="slash-popup absolute left-4 right-4 bottom-full mb-2 rounded-xl z-50 overflow-hidden shadow-xl border border-border/60 bg-card/95 backdrop-blur-xl"
                >
                  <div className="px-3 py-2 border-b border-border/50 flex items-center gap-1.5">
                    <Zap className="size-3 text-primary" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Slash Commands</span>
                  </div>
                  <div className="p-1.5 max-h-[280px] overflow-y-auto space-y-0.5">
                    {filteredSlashCommands.map((c) => {
                      const Icon = c.icon;
                      return (
                        <button
                          key={c.cmd}
                          type="button"
                          onClick={() => applySlashCommand(c.cmd)}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-accent/60 transition-colors text-left group"
                        >
                          <div
                            className="size-7 rounded-lg flex items-center justify-center shrink-0"
                            style={{ background: `color-mix(in oklch, ${c.accent} 16%, transparent)`, color: c.accent }}
                          >
                            <Icon className="size-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-mono font-medium">{c.cmd}</span>
                              <span className="text-[10px] text-muted-foreground">{c.label}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground/70 truncate">{c.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="max-w-3xl mx-auto">
              {/* Model selector — inside composer bar, minimal */}
              <div className="flex items-center gap-2 mb-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-mono text-muted-foreground hover:text-foreground hover:bg-accent/40 transition-colors border border-transparent hover:border-border/40">
                      <Sparkles className="size-3 text-primary/60" />
                      {_modelLabel(selectedModel)}
                      <ChevronDown className="size-2.5 opacity-50" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" side="top" className="w-64 max-h-[380px] overflow-y-auto">
                    <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Engine</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setSelectedModel("auto")} className="gap-2">
                      <Sparkles className="size-3.5 text-primary" />
                      <div>
                        <p className="text-xs font-medium">Dynamic Routing</p>
                        <p className="text-[10px] text-muted-foreground">Selects best-fit engine automatically</p>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSelectedModel("neural")} className="gap-2">
                      <Brain className="size-3.5 text-violet-400" />
                      <div>
                        <p className="text-xs font-medium">{_modelLabel("neural")}</p>
                        <p className="text-[10px] text-muted-foreground">Sovereign AI — no external models</p>
                      </div>
                    </DropdownMenuItem>
                    {Object.entries(vaultEnabled).filter(([, v]) => v).length > 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Connected Engines</DropdownMenuLabel>
                        {vaultEnabled["openai"] && <DropdownMenuItem onClick={() => setSelectedModel("gpt-4o")} className="gap-2"><Cpu className="size-3.5 text-blue-400" /><span className="text-xs font-mono">{_modelLabel("gpt-4o")}</span></DropdownMenuItem>}
                        {vaultEnabled["openai"] && <DropdownMenuItem onClick={() => setSelectedModel("gpt-4o-mini")} className="gap-2"><Cpu className="size-3.5 text-blue-400" /><span className="text-xs font-mono">{_modelLabel("gpt-4o-mini")}</span></DropdownMenuItem>}
                        {vaultEnabled["anthropic"] && <DropdownMenuItem onClick={() => setSelectedModel("claude-3-5-sonnet-latest")} className="gap-2"><Cpu className="size-3.5 text-orange-400" /><span className="text-xs font-mono">{_modelLabel("claude-3-5-sonnet-latest")}</span></DropdownMenuItem>}
                        {vaultEnabled["anthropic"] && <DropdownMenuItem onClick={() => setSelectedModel("claude-3-5-haiku-latest")} className="gap-2"><Cpu className="size-3.5 text-orange-400" /><span className="text-xs font-mono">{_modelLabel("claude-3-5-haiku-latest")}</span></DropdownMenuItem>}
                        {vaultEnabled["google"] && <DropdownMenuItem onClick={() => setSelectedModel("gemini-1.5-pro")} className="gap-2"><Cpu className="size-3.5 text-violet-400" /><span className="text-xs font-mono">{_modelLabel("gemini-1.5-pro")}</span></DropdownMenuItem>}
                        {vaultEnabled["google"] && <DropdownMenuItem onClick={() => setSelectedModel("gemini-1.5-flash")} className="gap-2"><Cpu className="size-3.5 text-violet-400" /><span className="text-xs font-mono">{_modelLabel("gemini-1.5-flash")}</span></DropdownMenuItem>}
                        {vaultEnabled["groq"] && <DropdownMenuItem onClick={() => setSelectedModel("llama-3.3-70b-versatile")} className="gap-2"><Cpu className="size-3.5 text-emerald-400" /><span className="text-xs font-mono">{_modelLabel("llama-3.3-70b-versatile")}</span></DropdownMenuItem>}
                        {vaultEnabled["cerebras"] && <DropdownMenuItem onClick={() => setSelectedModel("llama3.1-70b")} className="gap-2"><Cpu className="size-3.5 text-orange-400" /><span className="text-xs font-mono">{_modelLabel("llama3.1-70b")}</span></DropdownMenuItem>}
                        {vaultEnabled["sambanova"] && <DropdownMenuItem onClick={() => setSelectedModel("Meta-Llama-3.1-405B-Instruct")} className="gap-2"><Cpu className="size-3.5 text-rose-400" /><span className="text-xs font-mono">{_modelLabel("Meta-Llama-3.1-405B-Instruct")}</span></DropdownMenuItem>}
                        {vaultEnabled["openrouter"] && <DropdownMenuItem onClick={() => setSelectedModel("deepseek/deepseek-r1:free")} className="gap-2"><Cpu className="size-3.5 text-teal-400" /><span className="text-xs font-mono">{_modelLabel("deepseek/deepseek-r1:free")}</span></DropdownMenuItem>}
                      </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">Agentic Modes</DropdownMenuLabel>
                    {[
                      { id: "neural-react", color: "text-violet-400", desc: "ReAct agent" },
                      { id: "neural-reason", color: "text-indigo-400", desc: "Reasoning" },
                      { id: "neural-society", color: "text-pink-400", desc: "Swarm debate" },
                      { id: "neural-self-heal", color: "text-red-400", desc: "SRE mode" },
                      { id: "braincore-agent", color: "text-cyan-400", desc: "Full agentic loop w/ tools" },
                    ].map((n) => (
                      <DropdownMenuItem key={n.id} onClick={() => setSelectedModel(n.id)} className="gap-2">
                        <Sparkles className={cn("size-3.5", n.color)} />
                        <div><p className="text-xs font-mono">{_modelLabel(n.id)}</p><p className="text-[10px] text-muted-foreground">{n.desc}</p></div>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <Composer
                value={input}
                onChange={handleInputChange}
                onSend={() => {
                  abortRef.current.aborted = false;
                  setSlashOpen(false);
                  send(input);
                }}
                onStop={stopGeneration}
                streaming={streaming}
                webSearch={webSearch}
                onToggleWebSearch={() => setWebSearch((v) => !v)}
                attachments={attachments}
                onAttachmentsChange={setAttachments}
                onTeachFile={uploadKbFile}
                kbUploading={kbUploading}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSlashOpen(false);
                }}
              />
              <p className="text-[10px] text-center text-muted-foreground/50 mt-2">
                Nārada may produce inaccurate intelligence. Verify before applying changes to production.
              </p>
            </div>
          </div>
        </section>

        {/* Right context panels — INVESTIGATE & OBSERVE */}
        <AnimatePresence initial={false}>
          {rightPanel !== "none" && (
            <motion.aside
              key={rightPanel}
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 360, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col border-l bg-card/30 backdrop-blur-sm overflow-hidden shrink-0"
              style={{ minWidth: 0 }}
            >
              {rightPanel === "investigate" && (
                <InvestigatePanel
                  knowledgeSources={(knowledgeData as { sources?: Array<{ id: string; name: string; source_type: string; chunk_count: number }> } | undefined)?.sources ?? []}
                  agentSessions={(agentSessionsData as Array<{ session_id: string; objective: string; status: string; created_at: string }> | undefined) ?? []}
                  braincoreOnline={(braincoreAvail as { available?: boolean } | undefined)?.available ?? false}
                  onClose={() => setRightPanel("none")}
                />
              )}
              {rightPanel === "observe" && (
                <ObservePanel
                  health={healthData as { status?: string; version?: string } | undefined}
                  cards={(cardsData as { cards?: Array<{ id: string; title: string; severity: string; status: string; affected_service: string | null }> } | undefined)?.cards ?? []}
                  notifications={(notificationsData as { items?: Array<{ id: string; title: string; body: string; severity: string; created_at: string; read: boolean }> } | undefined)?.items ?? []}
                  onClose={() => setRightPanel("none")}
                />
              )}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ── INVESTIGATE Panel ───────────────────────────────────────────────────────── */
function InvestigatePanel({
  knowledgeSources,
  agentSessions,
  braincoreOnline,
  onClose,
}: {
  knowledgeSources: Array<{ id: string; name: string; source_type: string; chunk_count: number }>;
  agentSessions: Array<{ session_id: string; objective: string; status: string; created_at: string }>;
  braincoreOnline: boolean;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col h-full">
      {/* Panel header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b shrink-0">
        <div className="flex items-center gap-2">
          <div className="size-5 rounded-md bg-orange-500/15 flex items-center justify-center">
            <Microscope className="size-3 text-orange-400" />
          </div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-orange-400 font-medium">Investigate</span>
        </div>
        <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
          <PanelRightClose className="size-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* BrainCore status */}
        <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[10px] font-mono"
          style={{ borderColor: braincoreOnline ? "rgb(34 197 94 / 0.25)" : "rgb(239 68 68 / 0.25)" }}>
          <Wifi className={cn("size-3", braincoreOnline ? "text-emerald-400" : "text-red-400")} />
          <span className={braincoreOnline ? "text-emerald-400" : "text-red-400"}>
            Sovereign Engine {braincoreOnline ? "ONLINE" : "OFFLINE"}
          </span>
        </div>

        {/* Knowledge sources */}
        <div>
          <p className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5 flex items-center gap-1">
            <Database className="size-2.5" /> Knowledge Sources ({knowledgeSources.length})
          </p>
          {knowledgeSources.length === 0 ? (
            <p className="text-[10px] text-muted-foreground/60 italic px-1">No documents in knowledge base</p>
          ) : (
            <ul className="space-y-1">
              {knowledgeSources.slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 bg-background/40 border border-border/40">
                  <FileText className="size-3 text-orange-400/60 shrink-0" />
                  <span className="text-[10px] truncate flex-1 text-foreground/80">{s.name}</span>
                  <span className="text-[9px] font-mono text-muted-foreground shrink-0">{s.chunk_count}c</span>
                </li>
              ))}
              {knowledgeSources.length > 6 && (
                <p className="text-[9px] text-muted-foreground/50 text-center">+{knowledgeSources.length - 6} more</p>
              )}
            </ul>
          )}
        </div>

        {/* Recent agent sessions */}
        <div>
          <p className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5 flex items-center gap-1">
            <Sparkles className="size-2.5" /> Agent Sessions ({agentSessions.length})
          </p>
          {agentSessions.length === 0 ? (
            <p className="text-[10px] text-muted-foreground/60 italic px-1">No active agent sessions</p>
          ) : (
            <ul className="space-y-1">
              {agentSessions.slice(0, 4).map((s) => (
                <li key={s.session_id} className="rounded-lg px-2 py-1.5 bg-background/40 border border-border/40 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono text-foreground/70 truncate">{s.session_id.slice(0, 12)}…</span>
                    <span className={cn(
                      "text-[8px] font-mono px-1 py-0.5 rounded border",
                      s.status === "running" ? "text-amber-400 border-amber-500/30 bg-amber-500/10" :
                      s.status === "completed" ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10" :
                      "text-muted-foreground border-border/40"
                    )}>{s.status}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground line-clamp-1">{s.objective}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Research tips */}
        <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-2.5 space-y-1">
          <p className="text-[9px] font-mono uppercase tracking-widest text-orange-400/70">Research Tips</p>
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            Use <kbd className="font-mono bg-muted/50 rounded px-1">/deep</kbd> for multi-angle research, or switch to <strong className="text-foreground/80">Sovereign Agent</strong> mode for full tool execution.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ── OBSERVE Panel ───────────────────────────────────────────────────────────── */
function ObservePanel({
  health,
  cards,
  notifications,
  onClose,
}: {
  health: { status?: string; version?: string } | undefined;
  cards: Array<{ id: string; title: string; severity: string; status: string; affected_service: string | null }>;
  notifications: Array<{ id: string; title: string; body: string; severity: string; created_at: string; read: boolean }>;
  onClose: () => void;
}) {
  const isLoading = health === undefined;

  const severityColor = (s: string) => ({
    critical: "text-red-400 border-red-500/30 bg-red-500/10",
    high:     "text-orange-400 border-orange-500/30 bg-orange-500/10",
    medium:   "text-yellow-400 border-yellow-500/30 bg-yellow-500/10",
    low:      "text-blue-400 border-blue-500/30 bg-blue-500/10",
    info:     "text-muted-foreground border-border/30",
  }[s] ?? "text-muted-foreground border-border/30");

  const statusOk = health?.status === "ok" || health?.status === "healthy";
  const activeCards = cards.filter((c) => !["closed", "failed", "resolved"].includes(c.status));
  const critCount = activeCards.filter((c) => c.severity === "critical").length;
  const highCount = activeCards.filter((c) => c.severity === "high").length;

  return (
    <div className="flex flex-col h-full">
      {/* Panel header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-cyan-500/10 bg-cyan-500/3 shrink-0">
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-md bg-cyan-500/15 flex items-center justify-center">
            <Eye className="size-3.5 text-cyan-400" />
          </div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-cyan-300 font-semibold">Observe</span>
          {critCount > 0 && (
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/25 animate-pulse">
              {critCount} CRIT
            </span>
          )}
          {highCount > 0 && critCount === 0 && (
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-orange-500/12 text-orange-400 border border-orange-500/25">
              {highCount} HIGH
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors"
          title="Close panel"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {/* Platform status tile */}
        <div className={cn(
          "rounded-xl border px-3 py-2.5 flex items-center justify-between transition-colors",
          isLoading ? "border-border/40 bg-muted/20" :
          statusOk  ? "border-emerald-500/20 bg-emerald-500/5" :
                      "border-amber-500/20 bg-amber-500/5"
        )}>
          <div className="flex items-center gap-2">
            <Server className={cn("size-3.5 shrink-0", isLoading ? "text-muted-foreground/40" : statusOk ? "text-emerald-400/80" : "text-amber-400/80")} />
            <span className="text-[11px] font-medium text-foreground/80">Platform Status</span>
          </div>
          <div className="flex items-center gap-1.5">
            {isLoading ? (
              <Loader2 className="size-3 animate-spin text-muted-foreground/40" />
            ) : (
              <>
                <span className={cn(
                  "size-2 rounded-full",
                  statusOk ? "bg-emerald-500 animate-pulse" : "bg-amber-500 animate-pulse"
                )} />
                <span className={cn("text-[10px] font-mono", statusOk ? "text-emerald-400" : "text-amber-400")}>
                  {statusOk ? "Operational" : health?.status ?? "Checking…"}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Incident summary chips */}
        {!isLoading && (
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: "Critical", count: activeCards.filter(c => c.severity === "critical").length, color: "text-red-400 bg-red-500/8 border-red-500/20" },
              { label: "High",     count: activeCards.filter(c => c.severity === "high").length,     color: "text-orange-400 bg-orange-500/8 border-orange-500/20" },
              { label: "Medium",   count: activeCards.filter(c => c.severity === "medium").length,   color: "text-yellow-400 bg-yellow-500/8 border-yellow-500/20" },
            ].map((chip) => (
              <div key={chip.label} className={cn("rounded-lg border px-2 py-1.5 text-center", chip.color)}>
                <p className="text-base font-bold font-mono leading-none">{chip.count}</p>
                <p className="text-[9px] mt-0.5 opacity-70 font-mono">{chip.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Skeleton when loading */}
        {isLoading && (
          <div className="space-y-1.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-lg border border-border/30 bg-muted/20 h-10 animate-pulse" />
            ))}
          </div>
        )}

        {/* Active incident cards */}
        {!isLoading && (
          <div>
            <p className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground/60 mb-1.5 flex items-center gap-1">
              <AlertCircle className="size-2.5" /> Active Incidents ({activeCards.length})
            </p>
            {activeCards.length === 0 ? (
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-center">
                <CheckCircle2 className="size-4 text-emerald-400 mx-auto mb-1" />
                <p className="text-[10px] text-emerald-400/80 font-mono">All clear — no active incidents</p>
              </div>
            ) : (
              <ul className="space-y-1">
                {activeCards.slice(0, 6).map((c) => (
                  <li key={c.id} className="rounded-lg border border-border/30 bg-background/40 px-2.5 py-2 space-y-0.5 hover:border-border/60 transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("text-[8px] font-mono px-1.5 py-0.5 rounded border shrink-0", severityColor(c.severity))}>
                        {c.severity.toUpperCase()}
                      </span>
                      <p className="text-[10px] text-foreground/80 line-clamp-1 flex-1 font-medium">{c.title}</p>
                    </div>
                    {c.affected_service && (
                      <p className="text-[9px] text-muted-foreground/60 font-mono truncate pl-0.5 flex items-center gap-1">
                        <Server className="size-2 shrink-0" />{c.affected_service}
                      </p>
                    )}
                  </li>
                ))}
                {activeCards.length > 6 && (
                  <p className="text-[9px] text-muted-foreground/40 text-center py-1">+{activeCards.length - 6} more incidents</p>
                )}
              </ul>
            )}
          </div>
        )}

        {/* Recent platform events */}
        {!isLoading && (
          <div>
            <p className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground/60 mb-1.5 flex items-center gap-1">
              <Clock className="size-2.5" /> Recent Events
            </p>
            {notifications.length === 0 ? (
              <p className="text-[10px] text-muted-foreground/50 italic px-1">No recent platform events</p>
            ) : (
              <ul className="space-y-1">
                {notifications.slice(0, 5).map((n) => (
                  <li key={n.id} className={cn(
                    "rounded-lg px-2.5 py-2 border border-border/30 space-y-0.5 transition-colors",
                    n.read ? "bg-background/15" : "bg-background/50 border-primary/15"
                  )}>
                    <div className="flex items-center gap-1.5">
                      {!n.read && <span className="size-1.5 rounded-full bg-primary shrink-0 animate-pulse" />}
                      <p className="text-[10px] text-foreground/85 line-clamp-1 flex-1 font-medium">{n.title}</p>
                    </div>
                    <p className="text-[10px] text-muted-foreground/60 line-clamp-1">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Tip */}
        <div className="rounded-lg border border-cyan-500/15 bg-cyan-500/4 p-2.5">
          <p className="text-[9px] font-mono uppercase tracking-widest text-cyan-400/60 mb-1">Quick action</p>
          <p className="text-[10px] text-muted-foreground/70 leading-relaxed">
            Ask Nārada to <strong className="text-foreground/70">draft a remediation plan</strong> for any incident, or use <kbd className="font-mono bg-muted/50 rounded px-1">/deep</kbd> to investigate root cause.
          </p>
        </div>
      </div>
    </div>
  );
}

/* KB Sidebar Panel */
function KbSidebarPanel({
  docs,
  uploading,
  onUpload,
  onDelete,
}: {
  docs: KbDoc[];
  uploading: boolean;
  onUpload: (file: File) => void;
  onDelete: (id: string, name: string) => void;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <div className="px-2 pb-2 space-y-1.5">
      {docs.length === 0 ? (
        <p className="text-[10px] text-muted-foreground text-center py-2 px-1 leading-relaxed">
          No documents learned yet.<br />
          <span className="text-primary/70">Tap the brain icon in the composer</span> to teach Nārada.
        </p>
      ) : (
        <ul className="space-y-0.5 max-h-[160px] overflow-y-auto">
          {docs.map((doc) => (
            <li key={doc.id} className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-accent/30 group transition-colors">
              <FileText className="size-3 text-primary/50 shrink-0" />
              <span className="text-[10px] truncate flex-1 text-foreground/80 font-mono">{doc.name}</span>
              <span className="text-[9px] text-muted-foreground font-mono shrink-0 opacity-60">{doc.chunk_count}c</span>
              <button
                type="button"
                onClick={() => onDelete(doc.id, doc.name)}
                className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all shrink-0"
                aria-label="Remove document"
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={ref}
        type="file"
        multiple
        hidden
        accept=".txt,.md,.markdown,.pdf,.json,.csv,.yaml,.yml,.ts,.tsx,.js,.jsx,.py,.rs,.go,.java,.c,.cpp,.h"
        onChange={(e) => {
          if (e.target.files) Array.from(e.target.files).forEach((f) => onUpload(f));
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={uploading}
        className={cn(
          "w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/30 py-1.5 text-[10px] text-primary/70 hover:bg-primary/5 hover:text-primary transition-colors",
          uploading && "opacity-50 cursor-wait"
        )}
      >
        {uploading ? (
          <><Loader2 className="size-3 animate-spin" /> Learning…</>
        ) : (
          <><Upload className="size-3" /> Add document</>
        )}
      </button>
    </div>
  );
}

/* Empty state with suggestion grid */
// Typewriter hook — cycles through each character of `text` at `speed` ms/char
function useTypewriter(text: string, speed = 60, startDelay = 200) {
  const [displayed, setDisplayed] = React.useState("");
  React.useEffect(() => {
    setDisplayed("");
    let idx = 0;
    const t0 = setTimeout(() => {
      const iv = setInterval(() => {
        idx++;
        setDisplayed(text.slice(0, idx));
        if (idx >= text.length) clearInterval(iv);
      }, speed);
      return () => clearInterval(iv);
    }, startDelay);
    return () => clearTimeout(t0);
  }, [text, speed, startDelay]);
  return displayed;
}

// Bento card sizes: wide (col-span-2) or normal
const BENTO_STARTERS = [
  {
    icon: Activity,
    label: "Summarize today's incidents",
    desc: "Triage by severity and affected service",
    prompt: "Summarize the incidents opened in the last 24 hours by severity and affected service.",
    accent: "var(--chart-1)",
    wide: true,
    tag: "TRIAGE",
  },
  {
    icon: ShieldCheck,
    label: "Security threat analysis",
    desc: "Scan for active threats and vulnerabilities",
    prompt: "Run a security analysis and show me any active threats or vulnerabilities in the platform.",
    accent: "var(--destructive)",
    wide: false,
    tag: "SECURITY",
  },
  {
    icon: Brain,
    label: "Explain the Neural Engine",
    desc: "Understand sovereign AI reasoning",
    prompt: "/neural Explain what you are, how you reason, and what makes you different from a typical AI.",
    accent: "var(--chart-5)",
    wide: false,
    tag: "NEURAL",
  },
  {
    icon: Wand2,
    label: "Draft a remediation plan",
    desc: "Step-by-step fix with rollback strategy",
    prompt: "Draft a step-by-step remediation plan for the top critical incident, including rollback.",
    accent: "var(--chart-3)",
    wide: false,
    tag: "PLAN",
  },
  {
    icon: BarChart2,
    label: "Show platform health",
    desc: "Components status and healing actions",
    prompt: "Show the current health status of all platform components and recent healing actions.",
    accent: "var(--chart-2)",
    wide: false,
    tag: "HEALTH",
  },
  {
    icon: Code2,
    label: "Generate an automation script",
    desc: "Kubernetes health-check for CrashLoopBackOff",
    prompt: "/code Write a Kubernetes health-check script that alerts on CrashLoopBackOff pods.",
    accent: "var(--chart-4)",
    wide: true,
    tag: "CODE",
  },
] as const;

function EmptyState({ onPick }: { onPick: (prompt: string) => void }) {
  const title = useTypewriter("NĀRADA", 85, 120);
  const typing = title.length < "NĀRADA".length;

  // Time-based greeting — computed once on mount
  const greeting = React.useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center py-6 px-2"
    >
      {/* Neural orb */}
      <div className="relative mb-5 mt-1">
        <div className="size-14 rounded-full bg-gradient-to-br from-primary/25 via-violet-500/15 to-cyan-500/10 border border-primary/20 flex items-center justify-center shadow-[0_0_32px_rgba(14,165,233,0.18)]">
          <Brain className="size-6 text-primary/80" />
        </div>
        <div
          className="absolute inset-0 rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(14,165,233,0.08) 0%, transparent 70%)",
            animation: "ping 3s cubic-bezier(0,0,0.2,1) infinite",
          }}
        />
      </div>

      {/* Typewriter title */}
      <h1
        className="font-mono font-bold tracking-[0.28em] text-foreground select-none text-center leading-none"
        style={{ fontSize: "clamp(1.8rem, 5vw, 3rem)" }}
      >
        {title}
        {typing && (
          <span className="inline-block w-[3px] h-[0.8em] ml-1.5 bg-primary align-middle animate-pulse rounded-sm" />
        )}
      </h1>

      {/* Greeting — always visible after short delay, independent of typewriter */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.55 }}
        className="mt-3 text-center space-y-0.5"
      >
        <p className="text-[15px] font-light text-foreground/85 tracking-wide">{greeting}.</p>
        <p className="text-sm text-muted-foreground/70 font-light tracking-wide">
          Sovereign intelligence. How may I assist you?
        </p>
      </motion.div>

      {/* Bento suggestion grid — 2 columns */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.65 }}
        className="w-full max-w-2xl mt-6 grid grid-cols-2 gap-2"
      >
        {BENTO_STARTERS.map((s, i) => {
          const Icon = s.icon;
          return (
            <motion.button
              key={s.label}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.7 + i * 0.045, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => onPick(s.prompt)}
              className={cn(
                "group text-left rounded-xl border border-border/50 bg-card/50 hover:bg-card hover:border-primary/20 p-4 transition-all duration-200 hover:shadow-[0_4px_20px_rgba(0,0,0,0.12)] backdrop-blur-sm relative overflow-hidden",
                s.wide ? "col-span-2" : "col-span-1",
              )}
            >
              {/* Hover glow */}
              <div
                className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none rounded-xl"
                style={{ background: `radial-gradient(ellipse at top left, color-mix(in oklch, ${s.accent} 6%, transparent), transparent 65%)` }}
              />
              <div className="relative">
                <div className="flex items-start justify-between gap-2 mb-2.5">
                  <div
                    className="size-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
                    style={{ background: `color-mix(in oklch, ${s.accent} 14%, transparent)`, color: s.accent }}
                  >
                    <Icon className="size-4" />
                  </div>
                  <span
                    className="text-[9px] font-mono tracking-widest px-1.5 py-0.5 rounded border shrink-0 opacity-50 group-hover:opacity-90 transition-opacity"
                    style={{ color: s.accent, borderColor: `color-mix(in oklch, ${s.accent} 28%, transparent)` }}
                  >
                    {s.tag}
                  </span>
                </div>
                <p className="text-[13px] font-semibold text-foreground/90 group-hover:text-foreground transition-colors leading-snug">
                  {s.label}
                </p>
                <p className="text-[11px] text-muted-foreground/60 mt-0.5 leading-relaxed line-clamp-1">
                  {s.desc}
                </p>
                <div className="flex items-center gap-1 mt-2.5">
                  <ArrowRight className="size-3 text-muted-foreground/30 group-hover:text-primary/50 group-hover:translate-x-0.5 transition-all duration-200" />
                </div>
              </div>
            </motion.button>
          );
        })}
      </motion.div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.1 }}
        className="text-[10px] text-muted-foreground/35 mt-5 text-center"
      >
        Type <kbd className="font-mono bg-muted/60 rounded px-1 text-muted-foreground/60">/</kbd> for commands &middot; Shift+Enter for new line
      </motion.p>
    </motion.div>
  );
}

/* Message component — memoised */
// ── Neural Thinking Panel ─────────────────────────────────────────────────────

const NEURAL_STEP_ICONS: Record<string, React.ReactNode> = {
  start:      <Zap        className="size-3 text-violet-400" />,
  perception: <Brain      className="size-3 text-violet-400" />,
  memory:     <BookOpen   className="size-3 text-blue-400" />,
  reasoning:  <Lightbulb  className="size-3 text-yellow-400" />,
  plan:       <ListChecks className="size-3 text-cyan-400" />,
  task:       <Loader2    className="size-3 text-orange-400 animate-spin" />,
  task_done:  <CheckCircle2 className="size-3 text-emerald-400" />,
  task_fail:  <XCircle    className="size-3 text-red-400" />,
  synthesis:  <Sparkles   className="size-3 text-pink-400" />,
  done:       <CheckCircle2 className="size-3 text-emerald-400" />,
};

function NeuralThinkingPanel({ steps, streaming }: { steps: NeuralStep[]; streaming: boolean }) {
  const [open, setOpen] = React.useState(streaming);

  React.useEffect(() => { if (streaming) setOpen(true); }, [streaming]);

  const done  = steps.filter((s) => s.done).length;
  const total = steps.length;
  const finalStep = steps.find((s) => s.type === "done");
  const avgConf = finalStep?.confidence ?? (steps.filter((s) => s.confidence).reduce((a, s) => a + (s.confidence ?? 0), 0) / Math.max(1, steps.filter((s) => s.confidence).length));

  return (
    <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-violet-500/10 transition-colors"
      >
        <Brain className="size-3.5 text-violet-400 shrink-0" />
        <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400/80 flex-1 text-left">
          Neural Cognition Engine · {done}/{total} steps
        </span>
        {avgConf > 0 && (
          <span className="text-[10px] bg-violet-500/20 text-violet-300 px-1.5 rounded-full font-mono">
            {Math.round(avgConf * 100)}% conf
          </span>
        )}
        {streaming && <Loader2 className="size-3 text-violet-400 animate-spin shrink-0" />}
        {!streaming && (open ? <ChevronDown className="size-3 text-violet-400/60 shrink-0" /> : <ChevronDown className="size-3 text-violet-400/60 shrink-0 -rotate-90" />)}
      </button>

      {/* Steps */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 space-y-1 max-h-56 overflow-y-auto">
              {steps.map((step, i) => (
                <div key={i} className={`flex items-start gap-2 text-[11px] py-0.5 ${step.type === "task_fail" ? "text-red-400/80" : step.done ? "text-foreground/70" : "text-violet-300"}`}>
                  <span className="shrink-0 mt-0.5">{NEURAL_STEP_ICONS[step.type] ?? <Activity className="size-3 text-muted-foreground" />}</span>
                  <div className="flex-1 min-w-0">
                    <span className="line-clamp-2">{step.label}</span>
                    {step.detail && <span className="block text-[10px] text-muted-foreground line-clamp-1">{step.detail}</span>}
                  </div>
                  {step.confidence !== undefined && step.confidence > 0 && (
                    <span className="shrink-0 text-[9px] text-muted-foreground font-mono">{Math.round(step.confidence * 100)}%</span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const Message = React.memo(function Message({
  message,
  onRegenerate,
  onSuggestionClick,
  showSuggestions,
}: {
  message: ChatMessage;
  onRegenerate?: () => void;
  onSuggestionClick?: (s: string) => void;
  showSuggestions?: boolean;
}) {
  const [reasoningOpen, setReasoningOpen] = React.useState(true);
  const [copied, setCopied] = React.useState(false);
  const wasStreaming = React.useRef(message.streaming);

  React.useEffect(() => {
    if (wasStreaming.current && !message.streaming) {
      setReasoningOpen(false);
    }
    wasStreaming.current = message.streaming;
  }, [message.streaming]);

  const isUser = message.role === "user";
  const reasoningSecs = message.reasoning
    ? Math.max(1, Math.round(message.reasoning.length / 80))
    : 0;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex justify-end group"
      >
        <div className="max-w-[80%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-primary text-primary-foreground shadow-sm relative group">
          <p className="text-sm whitespace-pre-wrap leading-relaxed optical">{message.content}</p>
          <button
            type="button"
            onClick={() => { navigator.clipboard.writeText(message.content); toast.success("Copied"); }}
            className="absolute -bottom-5 right-0 opacity-0 group-hover:opacity-100 transition-opacity text-[10px] text-muted-foreground flex items-center gap-1 hover:text-foreground"
          >
            <Copy className="size-2.5" /> copy
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex gap-3 group"
    >
      <div className="size-7 rounded-full bg-gradient-to-br from-primary/15 to-violet-500/15 border border-primary/25 flex items-center justify-center overflow-hidden shrink-0 shadow-[0_0_10px_rgba(14,165,233,0.18)] neon-active">
        <Brain className="size-3.5 text-primary" />
      </div>
      <div className="flex-1 min-w-0 space-y-2">

        {/* Deep research mode badge */}
        {message.isDeepResearch && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/8 px-2.5 py-1 text-[10px] font-mono text-primary">
            <Microscope className="size-3" />
            Deep Research Mode
            {message.streaming && (
              <span className="research-scanning w-8 h-1.5 rounded-full ml-1" />
            )}
          </div>
        )}

        {/* Reasoning block */}
        {message.reasoning && (
          <div className="space-y-1.5">
            <button
              onClick={() => setReasoningOpen(!reasoningOpen)}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/30 hover:bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors group/think"
            >
              {!message.streaming && (
                <motion.span
                  animate={{ rotate: reasoningOpen ? 90 : 0 }}
                  transition={{ duration: 0.15 }}
                  className="inline-block"
                >
                  ▸
                </motion.span>
              )}
              {message.streaming ? (
                <>
                  <Brain className="size-3 text-primary animate-pulse" />
                  <span className="inline-flex items-center gap-0.5">
                    Thinking
                    <motion.span
                      animate={{ opacity: [0, 1, 0] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                    >…</motion.span>
                  </span>
                </>
              ) : (
                <>
                  <Brain className="size-3" />
                  <span>Thought for {reasoningSecs}s</span>
                </>
              )}
            </button>
            <AnimatePresence initial={false}>
              {reasoningOpen && message.reasoning && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="rounded-xl border-l-2 border-primary/40 bg-muted/20 px-3.5 py-3 text-xs italic text-muted-foreground whitespace-pre-wrap leading-relaxed font-mono">
                    {message.reasoning}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Web search citations */}
        {message.toolCalls?.some((tc) => tc.name === "web_search") && (() => {
          const webTc = message.toolCalls!.find((tc) => tc.name === "web_search");
          let sources: Array<{ title: string; url: string }> = [];
          try { sources = webTc?.result ? JSON.parse(webTc.result) : []; } catch { /* raw string */ }
          return (
            <div className="flex flex-col gap-1.5">
              {sources.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {sources.slice(0, 5).map((s, i) => (
                    <a
                      key={i}
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border bg-muted/30 hover:bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors max-w-[200px] suggestion-chip"
                    >
                      <Globe className="size-2.5 shrink-0" />
                      <span className="truncate">{s.title || s.url}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <Badge variant="outline" className="h-5 gap-1 font-mono w-fit">
                  <Globe className="size-3" />
                  {message.streaming ? "Searching…" : "Web grounded"}
                </Badge>
              )}
            </div>
          );
        })()}

        {/* KB recall citations */}
        {(message.kbSources ?? []).length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground flex items-center gap-1 font-mono shrink-0">
              <Brain className="size-2.5 text-primary/60" />
              Recalled from:
            </span>
            {(message.kbSources ?? []).map((src, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/8 px-2 py-0.5 text-[10px] text-primary font-mono"
              >
                <FileText className="size-2.5 shrink-0" />
                <span className="truncate max-w-[140px]">{src}</span>
              </span>
            ))}
          </div>
        )}

        {/* Neural Thinking Panel */}
        {message.isNeural && (message.neuralSteps ?? []).length > 0 && (
          <NeuralThinkingPanel steps={message.neuralSteps ?? []} streaming={message.streaming ?? false} />
        )}

        {/* Tool calls (non web_search) — rich renderers per tool type */}
        {message.toolCalls
          ?.filter((tc) => tc.name !== "web_search")
          .map((tc, i) => {
            // Math result card
            if (tc.name === "math_eval") {
              let parsed: { expression?: string; answer?: number | string } = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              return (
                <div key={i} className="rounded-xl border border-primary/20 bg-gradient-to-br from-primary/5 to-primary/10 backdrop-blur-sm overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-primary/15">
                    <Calculator className="size-3.5 text-primary" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-primary/70">Calculator</span>
                  </div>
                  <div className="px-4 py-3">
                    <p className="text-xs font-mono text-muted-foreground mb-1">{parsed.expression ?? tc.args}</p>
                    {parsed.answer !== undefined && (
                      <div className="flex items-baseline gap-2">
                        <Hash className="size-3 text-primary/60 shrink-0" />
                        <span className="text-2xl font-bold font-mono text-primary">{String(parsed.answer)}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            // Web fetch result card
            if (tc.name === "web_fetch") {
              let parsed: { url?: string; snippets?: Array<{ title: string; snippet: string; url?: string }> } = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const targetUrl = parsed.url ?? tc.args;
              let hostname = targetUrl;
              try { hostname = new URL(targetUrl).hostname; } catch { /* keep raw */ }
              return (
                <div key={i} className="rounded-xl border border-border/60 bg-card/50 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b bg-muted/20">
                    <ExternalLink className="size-3.5 text-muted-foreground" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Web Fetch</span>
                    <a href={targetUrl} target="_blank" rel="noreferrer" className="text-[10px] text-primary font-mono truncate flex-1 hover:underline">{hostname}</a>
                  </div>
                  {(parsed.snippets ?? []).slice(0, 3).map((s, si) => (
                    <div key={si} className="px-3 py-2 border-b last:border-0 border-border/30">
                      <p className="text-[11px] font-medium text-foreground/80 truncate">{s.title}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">{s.snippet}</p>
                    </div>
                  ))}
                </div>
              );
            }

            // Image generate card
            if (tc.name === "image_generate") {
              let parsed: { url?: string; prompt?: string } = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              return (
                <div key={i} className="rounded-xl border border-purple-500/20 bg-purple-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-purple-500/15">
                    <Image className="size-3.5 text-purple-400" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-purple-400/70">Image Generated</span>
                  </div>
                  {parsed.prompt && <p className="px-3 py-2 text-[11px] text-muted-foreground italic">"{parsed.prompt}"</p>}
                </div>
              );
            }

            // Notion tool cards
            if (tc.name.startsWith("notion_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("notion_", "").replace(/_/g, " ");
              const results = (parsed.results as unknown[] | undefined) ?? (parsed.nodes as unknown[] | undefined) ?? [];
              return (
                <div key={i} className="rounded-xl border border-orange-500/20 bg-orange-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-orange-500/15">
                    <span className="text-sm">📝</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-orange-400/70">Notion · {action}</span>
                    {results.length > 0 && <span className="ml-auto text-[10px] bg-orange-500/20 text-orange-300 px-1.5 rounded-full">{results.length}</span>}
                  </div>
                  {results.slice(0, 3).map((r, ri) => {
                    const item = r as Record<string, unknown>;
                    const title = (item.title as string | undefined) ?? (item.url as string | undefined) ?? String(ri + 1);
                    return (
                      <div key={ri} className="px-3 py-2 border-b last:border-0 border-orange-500/10 flex items-center gap-2">
                        <ArrowRight className="size-2.5 text-orange-400/50 shrink-0" />
                        <span className="text-[11px] text-foreground/80 truncate">{title}</span>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // GitHub tool cards
            if (tc.name.startsWith("github_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("github_", "").replace(/_/g, " ");
              const items = (parsed.repos as unknown[] | undefined) ?? [];
              return (
                <div key={i} className="rounded-xl border border-slate-500/20 bg-slate-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-500/15">
                    <GitBranch className="size-3.5 text-slate-400" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400/70">GitHub · {action}</span>
                    {Array.isArray(items) && items.length > 0 && <span className="ml-auto text-[10px] bg-slate-500/20 text-slate-300 px-1.5 rounded-full">{items.length}</span>}
                  </div>
                  {Array.isArray(items) && items.slice(0, 3).map((r, ri) => {
                    const item = r as Record<string, unknown>;
                    const title = (item.full_name as string | undefined) ?? (item.title as string | undefined) ?? String(ri + 1);
                    return (
                      <div key={ri} className="px-3 py-2 border-b last:border-0 border-slate-500/10 flex items-center gap-2">
                        <ArrowRight className="size-2.5 text-slate-400/50 shrink-0" />
                        <span className="text-[11px] text-foreground/80 truncate">{title}</span>
                      </div>
                    );
                  })}
                  {parsed.content != null && (
                    <div className="px-3 py-2">
                      <code className="text-[10px] text-muted-foreground line-clamp-4 whitespace-pre-wrap">{String(parsed.content).slice(0, 300)}</code>
                    </div>
                  )}
                </div>
              );
            }

            // Slack tool cards
            if (tc.name.startsWith("slack_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("slack_", "").replace(/_/g, " ");
              const channels = (parsed.channels as unknown[] | undefined) ?? [];
              const ok = (parsed.ok as boolean | undefined) ?? false;
              return (
                <div key={i} className="rounded-xl border border-green-500/20 bg-green-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-green-500/15">
                    <MessageCircle className="size-3.5 text-green-400" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-green-400/70">Slack · {action}</span>
                    {ok && <span className="ml-auto text-[10px] bg-green-500/20 text-green-300 px-1.5 rounded-full">✓ sent</span>}
                  </div>
                  {channels.slice(0, 4).map((c, ci) => {
                    const ch = c as Record<string, unknown>;
                    return (
                      <div key={ci} className="px-3 py-2 border-b last:border-0 border-green-500/10 flex items-center gap-2">
                        <span className="text-[10px] text-green-400/60">#</span>
                        <span className="text-[11px] text-foreground/80 truncate">{String(ch.name ?? ch.id ?? ci)}</span>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // Linear tool cards
            if (tc.name.startsWith("linear_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("linear_", "").replace(/_/g, " ");
              const data = (parsed.data as Record<string, unknown> | undefined) ?? {};
              const issuesData = (data.issues as Record<string, unknown> | undefined) ?? (data.projects as Record<string, unknown> | undefined);
              const nodes = issuesData ? ((issuesData.nodes as unknown[]) ?? []) : [];
              const created = (data.issueCreate as Record<string, unknown> | undefined);
              return (
                <div key={i} className="rounded-xl border border-violet-500/20 bg-violet-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-violet-500/15">
                    <span className="text-sm">🔷</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400/70">Linear · {action}</span>
                    {nodes.length > 0 && <span className="ml-auto text-[10px] bg-violet-500/20 text-violet-300 px-1.5 rounded-full">{nodes.length}</span>}
                  </div>
                  {created?.issue != null && (
                    <div className="px-3 py-2 flex items-center gap-2">
                      <span className="text-[10px] bg-violet-500/20 text-violet-300 px-1.5 rounded font-mono">{String((created.issue as Record<string, unknown>).identifier ?? "")}</span>
                      <span className="text-[11px] text-foreground/80 truncate">{String((created.issue as Record<string, unknown>).title ?? "")}</span>
                    </div>
                  )}
                  {nodes.slice(0, 3).map((n, ni) => {
                    const node = n as Record<string, unknown>;
                    return (
                      <div key={ni} className="px-3 py-2 border-b last:border-0 border-violet-500/10 flex items-center gap-2">
                        <span className="text-[10px] bg-violet-500/15 text-violet-300 px-1 rounded font-mono shrink-0">{String(node.identifier ?? "")}</span>
                        <span className="text-[11px] text-foreground/80 truncate">{String(node.title ?? "")}</span>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // Airtable / Database tool cards
            if (tc.name.startsWith("airtable_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("airtable_", "").replace(/_/g, " ");
              const records = (parsed.records as unknown[]) ?? (parsed.bases as unknown[]) ?? (parsed.tables as unknown[]) ?? [];
              return (
                <div key={i} className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-yellow-500/15">
                    <Database className="size-3.5 text-yellow-400" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-yellow-400/70">Airtable · {action}</span>
                    {records.length > 0 && <span className="ml-auto text-[10px] bg-yellow-500/20 text-yellow-300 px-1.5 rounded-full">{records.length} rows</span>}
                  </div>
                  {records.slice(0, 3).map((r, ri) => {
                    const row = r as Record<string, unknown>;
                    const label = (row.name as string | undefined) ?? (row.id as string | undefined) ?? `Row ${ri + 1}`;
                    return (
                      <div key={ri} className="px-3 py-2 border-b last:border-0 border-yellow-500/10 flex items-center gap-2">
                        <ArrowRight className="size-2.5 text-yellow-400/50 shrink-0" />
                        <span className="text-[11px] text-foreground/80 truncate">{label}</span>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // Jira tool cards
            if (tc.name.startsWith("jira_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("jira_", "").replace(/_/g, " ");
              const issues = (parsed.issues as unknown[]) ?? (parsed.values as unknown[]) ?? [];
              return (
                <div key={i} className="rounded-xl border border-blue-500/20 bg-blue-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-blue-500/15">
                    <span className="text-sm">🎯</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-blue-400/70">Jira · {action}</span>
                    {issues.length > 0 && <span className="ml-auto text-[10px] bg-blue-500/20 text-blue-300 px-1.5 rounded-full">{issues.length}</span>}
                  </div>
                  {issues.slice(0, 3).map((iss, ii) => {
                    const issue = iss as Record<string, unknown>;
                    const fields = (issue.fields as Record<string, unknown> | undefined) ?? {};
                    const key = issue.key as string | undefined;
                    const summary = (fields.summary as string | undefined) ?? (issue.name as string | undefined) ?? String(ii + 1);
                    return (
                      <div key={ii} className="px-3 py-2 border-b last:border-0 border-blue-500/10 flex items-center gap-2">
                        {key && <span className="text-[10px] bg-blue-500/15 text-blue-300 px-1 rounded font-mono shrink-0">{key}</span>}
                        <span className="text-[11px] text-foreground/80 truncate">{summary}</span>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // Figma tool cards
            if (tc.name.startsWith("figma_")) {
              let parsed: Record<string, unknown> = {};
              try { parsed = tc.result ? JSON.parse(tc.result) : {}; } catch { /* raw */ }
              const action = tc.name.replace("figma_", "").replace(/_/g, " ");
              const files = (parsed.files as unknown[]) ?? (parsed.images ? Object.entries(parsed.images as Record<string, string>) : []);
              const docName = (parsed.name as string | undefined);
              return (
                <div key={i} className="rounded-xl border border-pink-500/20 bg-pink-500/5 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-pink-500/15">
                    <span className="text-sm">🎨</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-pink-400/70">Figma · {action}</span>
                    {files.length > 0 && <span className="ml-auto text-[10px] bg-pink-500/20 text-pink-300 px-1.5 rounded-full">{files.length}</span>}
                  </div>
                  {docName && <p className="px-3 py-2 text-[11px] text-foreground/80 font-medium">{docName}</p>}
                  {files.slice(0, 3).map((f, fi) => {
                    const file = f as Record<string, unknown>;
                    const name = (file.name as string | undefined) ?? `File ${fi + 1}`;
                    return (
                      <div key={fi} className="px-3 py-2 border-b last:border-0 border-pink-500/10 flex items-center gap-2">
                        <ArrowRight className="size-2.5 text-pink-400/50 shrink-0" />
                        <span className="text-[11px] text-foreground/80 truncate">{name}</span>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // Confluence / Discord tool cards — generic but branded
            if (tc.name.startsWith("confluence_") || tc.name.startsWith("discord_")) {
              const isConfluence = tc.name.startsWith("confluence_");
              const action = tc.name.replace(isConfluence ? "confluence_" : "discord_", "").replace(/_/g, " ");
              return (
                <div key={i} className={`rounded-xl border overflow-hidden ${isConfluence ? "border-cyan-500/20 bg-cyan-500/5" : "border-indigo-500/20 bg-indigo-500/5"}`}>
                  <div className={`flex items-center gap-2 px-3 py-2 border-b ${isConfluence ? "border-cyan-500/15" : "border-indigo-500/15"}`}>
                    <span className="text-sm">{isConfluence ? "📚" : "💬"}</span>
                    <span className={`text-[10px] font-mono uppercase tracking-wider ${isConfluence ? "text-cyan-400/70" : "text-indigo-400/70"}`}>
                      {isConfluence ? "Confluence" : "Discord"} · {action}
                    </span>
                  </div>
                  {tc.args && <p className="px-3 py-2 text-[11px] text-muted-foreground truncate">{tc.args}</p>}
                </div>
              );
            }

            // Generic tool call card (fallback)
            return (
              <div key={i} className="rounded-lg border bg-card/50 px-3 py-2 text-xs space-y-1">
                <div className="flex items-center gap-1.5 text-muted-foreground font-mono uppercase tracking-wider text-[10px]">
                  <Cpu className="size-3" />
                  {tc.name.replace(/_/g, " ")}
                </div>
                {tc.args && <code className="block text-[11px] text-foreground/80 truncate">{tc.args}</code>}
              </div>
            );
          })}

        {/* Assistant content — full markdown rendering */}
        {message.content ? (
          <div className="relative">
            <MarkdownRenderer content={message.content} />
            {message.streaming && (
              <motion.span
                className="inline-block w-1.5 h-3.5 bg-primary ml-0.5 align-middle"
                animate={{ opacity: [1, 0.2, 1] }}
                transition={{ duration: 0.8, repeat: Infinity }}
              />
            )}
          </div>
        ) : message.streaming ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary animate-pulse" />
            <span>Composing reply…</span>
          </div>
        ) : null}

        {/* Generated images */}
        {(message.imageUrls ?? []).length > 0 && (
          <div className="space-y-3 mt-1">
            {(message.imageUrls ?? []).map((url, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl overflow-hidden border border-primary/25 bg-card/60 backdrop-blur-sm max-w-lg shadow-lg"
              >
                <div className="relative group/img">
                  <img
                    src={url}
                    alt="AI-generated image"
                    className="w-full object-cover block"
                    loading="lazy"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover/img:opacity-100 transition-opacity flex items-end justify-end p-3">
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/30 px-3 py-1.5 text-[11px] text-white font-medium hover:bg-white/30 transition-colors"
                    >
                      <Wand2 className="size-3" />
                      View full
                    </a>
                  </div>
                </div>
                <div className="flex items-center gap-2 px-3 py-2 border-t border-primary/10">
                  <Wand2 className="size-3 text-primary/50" />
                  <span className="text-[10px] text-muted-foreground font-mono flex-1">AI generated image</span>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        {/* Agentic action proposals */}
        {(message.actionProposals ?? []).length > 0 && (
          <div className="space-y-2 mt-1">
            {(message.actionProposals ?? []).map((p) => (
              <AgentActionCard key={p.id} proposal={p} />
            ))}
          </div>
        )}

        {/* Smart follow-up suggestion chips */}
        {showSuggestions && !message.streaming && (message.suggestions ?? []).length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="pt-1"
          >
            <p className="text-[10px] text-muted-foreground font-mono mb-2 flex items-center gap-1">
              <Zap className="size-2.5 text-primary/60" />
              Follow-up suggestions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(message.suggestions ?? []).map((chip, i) => (
                <motion.button
                  key={chip}
                  type="button"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35 + i * 0.06 }}
                  onClick={() => onSuggestionClick?.(chip)}
                  className="chip-enter suggestion-chip inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/6 hover:bg-primary/12 px-3 py-1.5 text-[11px] text-foreground/80 hover:text-foreground font-medium transition-colors"
                >
                  <Sparkles className="size-2.5 text-primary/70" />
                  {chip}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}

        {/* Message action bar */}
        {!message.streaming && message.content && (
          <div className="flex items-center justify-end gap-2 pt-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={copyToClipboard}
                title="Copy response"
              >
                {copied ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
              </Button>
              {onRegenerate && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={onRegenerate}
                  title="Regenerate"
                >
                  <RefreshCw className="size-3" />
                </Button>
              )}
              <Button variant="ghost" size="icon" className="size-7" title="Good response">
                <ThumbsUp className="size-3" />
              </Button>
              <Button variant="ghost" size="icon" className="size-7" title="Bad response">
                <ThumbsDown className="size-3" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}, (prev, next) =>
  prev.message.id === next.message.id &&
  prev.message.content === next.message.content &&
  prev.message.streaming === next.message.streaming &&
  prev.message.reasoning === next.message.reasoning &&
  prev.message.kbSources === next.message.kbSources &&
  prev.message.suggestions === next.message.suggestions &&
  prev.message.imageUrls === next.message.imageUrls &&
  prev.message.toolCalls === next.message.toolCalls &&
  prev.message.neuralSteps === next.message.neuralSteps &&
  prev.message.isNeural === next.message.isNeural &&
  prev.showSuggestions === next.showSuggestions &&
  prev.onRegenerate === next.onRegenerate
);

/* Inline agentic action card */
function AgentActionCard({ proposal }: { proposal: ActionProposal }) {
  const [status, setStatus] = React.useState<ActionProposal["status"]>(proposal.status);
  const [output, setOutput] = React.useState("");
  const [dismissed, setDismissed] = React.useState(false);

  if (dismissed) return null;

  const RISK_CONFIG = {
    safe:     { color: "var(--success, #22c55e)",      label: "SAFE",      Icon: CheckCircle2 },
    moderate: { color: "var(--warning, #f59e0b)",      label: "MODERATE",  Icon: AlertTriangle },
    high:     { color: "var(--destructive, #ef4444)",  label: "HIGH RISK", Icon: ShieldAlert  },
  } as const;
  const rc = RISK_CONFIG[proposal.risk];
  const Icon = rc.Icon;

  const callBff = async (path: string, method = "POST") => {
    const tok = typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
    return fetch(path, { method, headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
  };

  const approve = async () => {
    try {
      const r = await callBff(`/api/v1/ai/actions/${proposal.id}/approve`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setStatus("approved");
      toast.success("Action approved — click Execute to run");
    } catch (e) {
      toast.error(`Approve failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const execute = async () => {
    setStatus("running");
    setOutput("");
    try {
      const r = await callBff(`/api/v1/ai/actions/${proposal.id}/execute`);
      if (!r.body) throw new Error("No stream body");
      const reader = r.body.getReader();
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
            if (d.type === "output") setOutput((p) => p + d.line + "\n");
            else if (d.type === "done") setStatus((d.status ?? (d.exit_code === 0 ? "completed" : "failed")) as ActionProposal["status"]);
          } catch { /* skip malformed lines */ }
        }
      }
    } catch (e) {
      toast.error(`Execute failed: ${e instanceof Error ? e.message : String(e)}`);
      setStatus("failed");
    }
  };

  const isTerminal = status === "completed" || status === "failed";

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border bg-card/80 overflow-hidden text-xs premium-panel"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b bg-muted/20">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="size-3.5 text-muted-foreground shrink-0" />
          <span className="font-mono uppercase tracking-wider text-[10px] text-muted-foreground">Command Proposal</span>
          <span
            className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px]"
            style={{ borderColor: rc.color, color: rc.color }}
          >
            <Icon className="size-2.5" />
            {rc.label}
          </span>
          {status === "running" && <Loader2 className="size-3 animate-spin text-primary ml-1" />}
          {status === "completed" && <CheckCircle2 className="size-3 text-success ml-1" />}
          {status === "failed" && <XCircle className="size-3 text-destructive ml-1" />}
        </div>
        {!isTerminal && (
          <button type="button" onClick={() => setDismissed(true)} className="text-muted-foreground hover:text-foreground shrink-0" aria-label="Dismiss">
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <pre className="px-3 py-2.5 font-mono text-[11px] text-foreground/90 bg-background/30 overflow-x-auto whitespace-pre-wrap break-words">
        {proposal.command}
      </pre>

      {proposal.context && (
        <p className="px-3 pb-1 text-[10px] text-muted-foreground font-mono truncate border-t border-dashed">
          {proposal.context}
        </p>
      )}

      {output && (
        <div className="border-t bg-black/60 max-h-[200px] overflow-y-auto">
          <pre className="px-3 py-2.5 text-[11px] font-mono text-emerald-400 whitespace-pre-wrap leading-relaxed">
            {output}
          </pre>
        </div>
      )}

      <div className="flex items-center gap-2 px-3 py-2 border-t">
        {isTerminal ? (
          status === "completed" ? (
            <span className="flex items-center gap-1 text-[11px] text-success font-mono"><CheckCircle2 className="size-3" /> Completed successfully</span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] text-destructive font-mono"><XCircle className="size-3" /> Execution failed</span>
          )
        ) : status === "pending_approval" ? (
          <>
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={approve}>
              <CheckCircle2 className="size-3" /> Approve
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1.5 text-destructive hover:text-destructive" onClick={() => setDismissed(true)}>
              <XCircle className="size-3" /> Reject
            </Button>
          </>
        ) : (
          <Button size="sm" variant="default" className="h-7 text-xs gap-1.5" onClick={execute} disabled={status === "running"}>
            {status === "running" ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
            {status === "running" ? "Running…" : "Execute"}
          </Button>
        )}
      </div>
    </motion.div>
  );
}

/* Composer */
interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
}

function Composer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  webSearch,
  onToggleWebSearch,
  attachments,
  onAttachmentsChange,
  onTeachFile,
  kbUploading,
  onKeyDown,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  webSearch: boolean;
  onToggleWebSearch: () => void;
  attachments: Attachment[];
  onAttachmentsChange: (next: Attachment[]) => void;
  onTeachFile: (file: File) => void;
  kbUploading: boolean;
  onKeyDown?: (e: React.KeyboardEvent) => void;
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const teachRef = React.useRef<HTMLInputElement>(null);
  const [recording, setRecording] = React.useState(false);

  React.useEffect(() => {
    if (!ref.current) return;
    ref.current.style.height = "auto";
    ref.current.style.height = `${Math.min(220, ref.current.scrollHeight)}px`;
  }, [value]);

  const onFilesPicked = (files: FileList | null) => {
    if (!files) return;
    const next = [...attachments];
    for (const f of Array.from(files).slice(0, 5)) {
      next.push({ id: crypto.randomUUID(), name: f.name, size: f.size, type: f.type });
    }
    onAttachmentsChange(next);
  };

  // Detect if current input is a slash command for visual indicator
  const isDeepResearch = /^\/deep\s+/i.test(value.trimStart());
  const isSlashCmd = /^\/\w/.test(value.trimStart());

  return (
    <div className="space-y-2">
      {attachments.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {attachments.map((a) => (
            <div key={a.id} className="flex items-center gap-2 rounded-lg border bg-muted/30 px-2 py-1 text-xs max-w-[220px]">
              <FileText className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate flex-1">{a.name}</span>
              <span className="text-[10px] text-muted-foreground font-mono">{(a.size / 1024).toFixed(0)}KB</span>
              <button onClick={() => onAttachmentsChange(attachments.filter((x) => x.id !== a.id))} className="text-muted-foreground hover:text-destructive">
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={cn(
        "relative rounded-2xl border bg-background shadow-sm transition-all",
        "focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary/50",
        isDeepResearch && "border-primary/40 ring-2 ring-primary/20",
        isSlashCmd && !isDeepResearch && "border-primary/25"
      )}>
        {/* Slash command mode indicator */}
        {isSlashCmd && (
          <div className={cn(
            "absolute top-2.5 right-3 z-10 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono",
            isDeepResearch
              ? "bg-primary/15 text-primary border border-primary/30"
              : "bg-muted/60 text-muted-foreground"
          )}>
            {isDeepResearch ? (
              <><Microscope className="size-2.5" /> Deep Research</>
            ) : (
              <><Zap className="size-2.5" /> Command</>
            )}
          </div>
        )}

        <Textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            onKeyDown?.(e);
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!streaming) onSend();
            }
          }}
          placeholder={webSearch ? "Ask Nārada — web search on… or type / for commands" : "Message Nārada… or type / for slash commands"}
          rows={1}
          className="border-0 resize-none min-h-[52px] py-3.5 px-4 pb-12 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none text-sm"
        />

        {/* Bottom action rail */}
        <div className="absolute left-2 right-2 bottom-1.5 flex items-center justify-between">
          <div className="flex items-center gap-0.5">
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => { onFilesPicked(e.target.files); e.target.value = ""; }} />
            <input
              ref={teachRef}
              type="file"
              multiple
              hidden
              accept=".txt,.md,.markdown,.pdf,.json,.csv,.yaml,.yml,.ts,.tsx,.js,.jsx,.py,.rs,.go,.java,.c,.cpp,.h"
              onChange={(e) => {
                if (e.target.files) Array.from(e.target.files).forEach((f) => onTeachFile(f));
                e.target.value = "";
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              onClick={() => fileRef.current?.click()}
              title="Attach file"
            >
              <Paperclip className="size-3.5" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className={cn("size-8 transition-colors", kbUploading ? "text-primary animate-pulse" : "text-muted-foreground hover:text-primary")}
              onClick={() => teachRef.current?.click()}
              disabled={kbUploading}
              title="Teach Nārada — add to neural knowledge base"
            >
              {kbUploading ? <Loader2 className="size-3.5 animate-spin" /> : <Brain className="size-3.5" />}
            </Button>

            <Button
              variant={webSearch ? "default" : "ghost"}
              size="sm"
              onClick={onToggleWebSearch}
              className={cn(
                "h-8 px-2.5 gap-1.5 rounded-full transition-all",
                webSearch ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
              title={webSearch ? "Web search ON" : "Enable web search"}
            >
              <Globe className="size-3.5" />
              <span className="text-xs font-medium">Web search</span>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className={cn("size-8", recording ? "text-destructive" : "text-muted-foreground hover:text-foreground")}
              onClick={() => { setRecording(!recording); toast.message(recording ? "Recording stopped" : "Listening…"); }}
              title="Voice input"
            >
              <Mic className="size-3.5" />
            </Button>
          </div>

          {streaming ? (
            <Button size="icon" variant="outline" className="size-8 rounded-full" onClick={onStop} title="Stop generating">
              <Square className="size-3 fill-current" />
            </Button>
          ) : (
            <Button
              size="icon"
              className={cn("size-8 rounded-full disabled:opacity-30", isDeepResearch && "bg-primary/90 ring-2 ring-primary/30")}
              disabled={!value.trim()}
              onClick={onSend}
              title="Send"
            >
              {isDeepResearch ? <Microscope className="size-3.5" /> : <Send className="size-3.5" />}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
