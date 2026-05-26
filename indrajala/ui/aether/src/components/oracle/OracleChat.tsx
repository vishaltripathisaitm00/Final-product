import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api, getApiBase } from "@/lib/api";
import { useModeStore } from "@/stores/mode";
import { authToken } from "@/lib/authStore";
import { smartSpeak, stopSpeech } from "@/lib/tts";
import { useUI } from "@/lib/store";
import type { OracleAttachment } from "@/lib/types";
import { OracleSidebar } from "@/components/OracleSidebar";
import { AssistantMessage } from "@/components/AssistantMessage";
import { PermissionModeSelector } from "@/components/PermissionModeSelector";
import { useToasts } from "@/lib/store";
import { useConversations, type ConversationMessage, type ReasoningPhase } from "@/lib/conversations";
import { I } from "@/lib/icons";
import { Workbench } from "@/components/Workbench";
import { OracleWorkflowPanel } from "./OracleWorkflowPanel";
import { setAgentActive } from "@/stores/systemHealth";

const PROVIDERS = ["auto", "braincore", "groq", "cerebras", "sambanova", "openrouter"] as const;
const SUGGESTIONS = [
  "How many nodes are visible in my cluster right now?",
  "Summarize active alerts and notifications.",
  "Generate a healing plan for a StatefulSet restart loop.",
  "Review the attached context and tell me the operational risk.",
];
const MAX_ATTACHMENTS = 8;
const MAX_ATTACHMENT_CHARS = 80_000;

const THOUGHTS = [
  "Simplicity is the ultimate sophistication. In complex systems, seek the cleanest, most resilient paths first.",
  "Quality is not an act, it is a habit. Every container spec, security rule, and liveness probe is a block in the wall of reliability.",
  "The best way to predict the future is to invent it. Build systems that are not just self-healing, but self-improving.",
  "Strive not to be a success, but rather to be of value. In operations, a silent, perfectly running system is the ultimate value.",
  "Resilience is not the absence of failure, but the ability to recover elegantly. Design for grace under pressure.",
  "Continuous improvement is better than delayed perfection. Iterate rapidly, verify rigorously, and deploy confidently.",
  "Focus on the root cause, not the symptoms. A true healer seeks to understand the origin of the drift, not just silence the alert."
];

function getThoughtForTheDay() {
  const day = new Date().getDate();
  return THOUGHTS[day % THOUGHTS.length];
}

interface ChatMsg {
  id: string;
  role: "user" | "narada";
  text: string;
  provider?: string;
  confidence?: number;
  wisdom?: string;
  command?: string;
  attachments?: OracleAttachment[];
  tool_calls?: Array<{ name: string; arguments: unknown; result_preview: string }>;
  ts: number;
  phase?: ReasoningPhase;
  active_tool?: string | null;
  iterations?: number;
}

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  isFinal?: boolean;
  0?: SpeechAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: {
    length: number;
    [index: number]: SpeechResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & typeof globalThis & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentKind(file: File): OracleAttachment["kind"] {
  if (file.type.startsWith("image/")) return "image";
  if (
    file.type.startsWith("text/") ||
    /(\.txt|\.md|\.json|\.ya?ml|\.csv|\.log|\.rs|\.ts|\.tsx|\.js|\.jsx|\.py|\.go|\.java|\.toml|\.ini|\.env)$/i.test(file.name)
  ) {
    return "text";
  }
  return "binary";
}

async function toOracleAttachment(file: File): Promise<OracleAttachment> {
  const kind = attachmentKind(file);
  let content: string | undefined;
  let truncated = false;
  if (kind === "text") {
    const raw = await file.text();
    content = raw.slice(0, MAX_ATTACHMENT_CHARS);
    truncated = raw.length > MAX_ATTACHMENT_CHARS;
  }
  return {
    id: `att_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    name: file.name,
    type: file.type || "application/octet-stream",
    size: file.size,
    kind,
    content,
    truncated,
  };
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

export function OracleChat() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const draftRef = useRef(params.get("q") ?? "");
  const [hasInput, setHasInput] = useState(Boolean(params.get("q")));
  const syncHasInput = useCallback(() => setHasInput(Boolean(draftRef.current.trim())), []);
  const conversations = useConversations((s) => s.conversations);
  const activeConvId  = useConversations((s) => s.activeId);
  const createConv    = useConversations((s) => s.create);
  const appendMessage = useConversations((s) => s.appendMessage);
  const activeArtifact = useConversations((s) => s.activeArtifact);
  const setActiveArtifact = useConversations((s) => s.setActiveArtifact);
  const { voicePreset, voicePitch, voiceRate, permissionMode, setPermissionMode } = useUI();
  const [provider, setProvider] = useState<string>("auto");
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [showWorkflow, setShowWorkflow] = useState(false);

  const setMode = useModeStore((s) => s.setMode);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;
  const chat: ChatMsg[] = activeConv?.messages ?? [];

  const lastAssistantMsg = [...chat].reverse().find((m) => m.role === "narada");
  const activePhase = lastAssistantMsg?.phase ?? "routing";
  const activeTool = lastAssistantMsg?.active_tool ?? null;
  const toolCalls = lastAssistantMsg?.tool_calls ?? [];
  const iterations = lastAssistantMsg?.iterations ?? 0;
  const clearChat = () => {
    createConv();
  };

  const [attachments, setAttachments] = useState<OracleAttachment[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(() => localStorage.getItem("aether.oracle.autoSpeak") === "true");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const push = useToasts((s) => s.push);
  const qc = useQueryClient();

  const aiStatus = useQuery({ queryKey: ["oracle", "status"], queryFn: api.oracleStatus, refetchInterval: 5_000 });

  const [panelWidth, setPanelWidth] = useState(560);
  const [isWide, setIsWide] = useState(typeof window !== "undefined" && window.innerWidth >= 1180);
  const isResizing = useRef(false);

  useEffect(() => {
    const handleResize = () => {
      setIsWide(window.innerWidth >= 1180);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const startResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const newWidth = window.innerWidth - e.clientX - 24;
      if (newWidth > 320 && newWidth < window.innerWidth * 0.75) {
        setPanelWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      if (isResizing.current) {
        isResizing.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveArtifact(null);
        setShowWorkflow(false);
        setShowKeyConfig(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setActiveArtifact]);

  const speakText = async (id: string, text: string) => {
    stopSpeech();
    setSpeakingId(id);
    try {
      await smartSpeak(text, {
        voicePreset: voicePreset,
        speakingRate: voiceRate,
        pitch: voicePitch,
        onEnd: () => setSpeakingId(null),
      });
    } catch (error) {
      console.error("Voice playback failed:", error);
      push({ title: "Voice playback failed", tone: "warn" });
      setSpeakingId(null);
    }
  };

  const stopSpeaking = () => {
    stopSpeech();
    setSpeakingId(null);
  };

  const [isPending, setIsPending] = useState(false);

  const handleAsk = useCallback(async (question: string, currentProvider: string, currentAttachments: OracleAttachment[], currentPermissionMode: "plan" | "auto" | "full_access") => {
    setIsPending(true);
    setMode("INVESTIGATE");
    draftRef.current = "";
    if (inputRef.current) inputRef.current.value = "";
    setHasInput(false);
    setAttachments([]);

    const userMsg: ChatMsg = {
      id: `u_${Date.now()}`,
      role: "user",
      text: question,
      attachments: currentAttachments,
      ts: Date.now(),
    };
    
    let activeId = activeConvId;
    if (!activeId) {
      activeId = createConv(question);
    }
    
    appendMessage(activeId, userMsg as ConversationMessage);

    const assistantMsgId = `n_${Date.now()}`;
    const assistantMsg: ConversationMessage = {
      id: assistantMsgId,
      role: "narada",
      text: "",
      provider: currentProvider === "auto" ? "Nārada" : currentProvider,
      is_thinking: true,
      phase: "routing",
      reasoning: [],
      tool_calls: [],
      ts: Date.now(),
    };

    appendMessage(activeId, assistantMsg);

    const updateAssistantMessage = (updater: (msg: ConversationMessage) => void) => {
      const state = useConversations.getState();
      const currentConv = state.conversations.find((c) => c.id === activeId);
      if (!currentConv) return;
      const updatedMessages = currentConv.messages.map((m) => {
        if (m.id !== assistantMsgId) return m;
        const copy = { ...m };
        updater(copy);
        return copy;
      });
      state.hydrate(activeId, updatedMessages);
    };

    const token = authToken() ?? "";
    const baseUrl = getApiBase() || window.location.origin;
    const url = `${baseUrl}/api/v1/oracle/ask-stream?question=${encodeURIComponent(question)}&provider=${encodeURIComponent(currentProvider)}&permission_mode=${encodeURIComponent(currentPermissionMode)}&attachments=${encodeURIComponent(JSON.stringify(currentAttachments))}&token=${encodeURIComponent(token)}`;

    const es = new EventSource(url);
    setAgentActive(true);

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (!data || typeof data !== "object") return;

        switch (data.type) {
          case "agent_selected": {
            updateAssistantMessage((msg) => {
              msg.agent = data.agent;
              msg.phase = "reading";
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "agent",
                  label: `Routed to agent: ${data.agent}`,
                  agent: data.agent,
                },
              ];
            });
            if (typeof data.agent === "string" && /(heal|infra|recovery|remediat)/i.test(data.agent)) {
              useModeStore.getState().setMode("HEAL");
            }
            break;
          }
          case "memory_recall": {
            updateAssistantMessage((msg) => {
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "memory",
                  label: `Memory Recalled (${data.source}): ${data.note.replace(/\n/g, ' · ')}`,
                },
              ];
            });
            break;
          }
          case "iteration_start": {
            updateAssistantMessage((msg) => {
              msg.phase = "calling";
              msg.iterations = data.iteration;
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "iteration",
                  label: `Iteration ${data.iteration} started`,
                  iteration: data.iteration,
                },
              ];
            });
            break;
          }
          case "tool_call_start": {
            updateAssistantMessage((msg) => {
              msg.active_tool = data.name;
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "tool_start",
                  label: `Calling tool ${data.name}...`,
                  tool_name: data.name,
                  tool_args: data.arguments,
                },
              ];
            });
            break;
          }
          case "tool_call_end": {
            updateAssistantMessage((msg) => {
              msg.active_tool = null;
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "tool_end",
                  label: `Tool ${data.name} returned`,
                  tool_name: data.name,
                  tool_args: data.arguments,
                  tool_result_preview: data.result_preview,
                  ok: data.ok,
                  duration_ms: data.duration_ms,
                },
              ];
              msg.tool_calls = [
                ...(msg.tool_calls ?? []),
                {
                  name: data.name,
                  arguments: data.arguments,
                  result_preview: data.result_preview,
                },
              ];
            });
            break;
          }
          case "model_text": {
            updateAssistantMessage((msg) => {
              msg.phase = "synthesizing";
              msg.text = (msg.text ?? "") + data.text;
            });
            break;
          }
          case "approval_blocked": {
            updateAssistantMessage((msg) => {
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "approval",
                  label: `Approval blocked: ${data.reason}`,
                },
              ];
            });
            useModeStore.getState().setMode("HEAL");
            break;
          }
          case "healing_plan": {
            useModeStore.getState().setMode("HEAL");
            break;
          }
          case "final": {
            es.close();
            setIsPending(false);
            setAgentActive(false);
            updateAssistantMessage((msg) => {
              msg.is_thinking = false;
              msg.phase = "done";
              msg.text = data.answer;
              msg.wisdom = `Streaming tool-use · ${data.iterations} iteration(s) · ${msg.tool_calls?.length ?? 0} tool call(s) · ${data.latency_ms}ms`;
              msg.iterations = data.iterations;
              msg.latency_ms = data.latency_ms;
            });
            qc.invalidateQueries({ queryKey: ["oracle"] });
            if (autoSpeak) {
              speakText(assistantMsgId, data.answer);
            }
            break;
          }
          case "error": {
            es.close();
            setIsPending(false);
            setAgentActive(false);
            updateAssistantMessage((msg) => {
              msg.is_thinking = false;
              msg.phase = "done";
              msg.text = `Error: ${data.detail}`;
              msg.reasoning = [
                ...(msg.reasoning ?? []),
                {
                  ts: Date.now(),
                  kind: "error",
                  label: `Stream error: ${data.detail}`,
                },
              ];
            });
            break;
          }
        }
      } catch (e) {
        console.error("Error parsing stream data:", e);
      }
    };

    es.onerror = (err) => {
      console.error("EventSource failed:", err);
      es.close();
      setIsPending(false);
      setAgentActive(false);
      updateAssistantMessage((msg) => {
        msg.is_thinking = false;
        msg.phase = "done";
        if (!msg.text) {
          msg.text = "Connection failed. Please verify that the backend is running.";
        }
        msg.reasoning = [
          ...(msg.reasoning ?? []),
          {
            ts: Date.now(),
            kind: "error",
            label: "EventSource connection closed unexpectedly.",
          },
        ];
      });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appendMessage, createConv, push, qc]);

  useEffect(() => {
    setVoiceSupported(Boolean(getSpeechRecognitionCtor()));
    const onSpeechStop = () => setSpeakingId(null);
    window.addEventListener("aether:speech-stop", onSpeechStop);
    return () => {
      recognitionRef.current?.abort();
      window.removeEventListener("aether:speech-stop", onSpeechStop);
      stopSpeech();
    };
  }, []);
  useEffect(() => { localStorage.setItem("aether.oracle.autoSpeak", String(autoSpeak)); }, [autoSpeak]);
  const lastMsgId = chat[chat.length - 1]?.id ?? "";
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
  }, [chat.length, lastMsgId, isPending, activeConvId]);
  useEffect(() => { if (params.get("q") && chat.length === 0) handleSubmit(); }, []);

  useEffect(() => {
    const state = location.state as { autoAsk?: string } | null;
    if (!state?.autoAsk) return;
    handleAsk(state.autoAsk, provider, [], permissionMode);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const clearConversation = async () => {
    stopSpeaking();
    clearChat();
    try { await api.oracleReset(); } catch { /* best-effort */ }
    push({ title: "New thread started", body: "Started a fresh conversation. Older threads remain in the sidebar.", tone: "info" });
  };
  const closeAiConfig = () => setShowKeyConfig(false);
  const handleSubmit = useCallback((e?: FormEvent) => {
    e?.preventDefault();
    const raw = draftRef.current.trim();
    const question = raw || (attachments.length ? "Review the attached context and summarize the important operational findings." : "");
    if ((!question && attachments.length === 0) || isPending) return;
    handleAsk(question, provider, attachments, permissionMode);
  }, [attachments, isPending, provider, permissionMode, handleAsk]);

  const addAttachments = async (files: FileList | null) => {
    const incoming = Array.from(files ?? []);
    if (incoming.length === 0) return;
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      push({ title: "Attachment limit reached", body: `${MAX_ATTACHMENTS} files maximum.`, tone: "warn" });
      return;
    }
    const selected = incoming.slice(0, room);
    const loaded = await Promise.allSettled(selected.map(toOracleAttachment));
    const next = loaded.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    setAttachments((prev) => [...prev, ...next]);
    if (incoming.length > room || loaded.some((result) => result.status === "rejected")) {
      push({ title: "Some attachments were skipped", tone: "warn" });
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const removeAttachment = (id?: string) => {
    setAttachments((prev) => prev.filter((attachment) => attachment.id !== id));
  };

  const toggleListening = async () => {
    if (listening) {
      try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      push({ title: "Voice input unavailable", body: "This browser does not expose speech recognition. Use Chrome or Edge on http(s)://localhost.", tone: "warn" });
      return;
    }
    try {
      if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function") {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch (permErr) {
      push({
        title: "Microphone blocked",
        body: permErr instanceof Error ? permErr.message : "Allow microphone access in the browser address bar, then try again.",
        tone: "err",
      });
      return;
    }
    const recognition = new Ctor();
    const base = draftRef.current.trim();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";
    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      const transcript = Array.from({ length: event.results.length }, (_, i) => event.results[i]?.[0]?.transcript ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const merged = [base, transcript].filter(Boolean).join(" ");
      draftRef.current = merged;
      if (inputRef.current) inputRef.current.value = merged;
      setHasInput(Boolean(merged));

      const isFinal = event.results[event.results.length - 1]?.isFinal;
      if (isFinal && merged.trim()) {
        try { recognition.stop(); } catch { /* ignore */ }
        handleSubmit();
      }
    };
    recognition.onerror = (event) => {
      const err = event.error ?? "unknown_error";
      const help =
        err === "not-allowed" ? "Microphone permission denied. Click the mic icon in the URL bar to allow."
        : err === "no-speech" ? "I didn't hear anything. Tap the mic and try again."
        : err === "network" ? "Speech recognition needs internet (Chrome forwards audio to Google). Check connectivity."
        : err === "audio-capture" ? "No microphone detected. Plug one in or pick a different input device."
        : err;
      push({ title: "Voice input stopped", body: help, tone: "warn" });
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (startErr) {
      push({ title: "Could not start microphone", body: startErr instanceof Error ? startErr.message : String(startErr), tone: "err" });
      setListening(false);
    }
  };

  const personaName = /Puck|Journey-D|Neural2-B|Neural2-C|Male/i.test(voicePreset) ? "Narad" : "Tilottama";
  const showRightPanel = Boolean(activeArtifact || showWorkflow);
  const gridStyle = (showRightPanel && isWide) ? {
    gridTemplateColumns: `288px minmax(0, 1fr) 6px ${panelWidth}px`
  } : undefined;

  return (
    <div
      className="oracle-shell animate-view-in"
      data-workbench-open={showRightPanel}
      style={gridStyle}
    >
      <OracleSidebar />

      <main className="oracle-thread">
        <header className="oracle-thread-head">
          <div className="min-w-0">
            <div className="text-eyebrow">{activeConv ? "Conversation" : "Nārada · oracle"}</div>
            <h1 className="oracle-thread-title">
              {activeConv?.title ?? <span className="text-gradient-pop">Speak to Nārada</span>}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PermissionModeSelector value={permissionMode} onChange={setPermissionMode} />
            <button
              className={`btn btn-sm ${autoSpeak ? "btn-primary" : ""}`}
              onClick={() => setAutoSpeak((value) => {
                const next = !value;
                if (!next) stopSpeaking();
                return next;
              })}
              title="Toggle auto-speak"
            >
              {autoSpeak ? <I.volume width={13} height={13} /> : <I.volumeOff width={13} height={13} />}
            </button>
            <button
              className={`btn btn-sm ${showWorkflow ? "btn-primary" : "btn-ghost"}`}
              onClick={() => {
                setShowWorkflow(!showWorkflow);
                if (activeArtifact) setActiveArtifact(null);
              }}
              title="Toggle Agentic Flow Canvas"
            >
              <I.workflow width={13} height={13} />
              <span>Flow</span>
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => setShowKeyConfig(!showKeyConfig)} title="AI provider routing">
              <I.keys width={13} height={13} />
            </button>
            <button className="btn btn-sm" onClick={clearConversation} title="Start a new thread">
              <I.plus width={13} height={13} /> New
            </button>
          </div>
        </header>

        <AnimatePresence>
          {showKeyConfig && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="oracle-ai-config">
                <div className="text-eyebrow">AI provider configuration</div>
                <div>
                  <label className="text-eyebrow block mb-1">Provider</label>
                  <div className="tabs">
                    {PROVIDERS.map((p) => <button key={p} className="tab" aria-selected={provider === p} onClick={() => setProvider(p)}>{p}</button>)}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(aiStatus.data?.hosted_providers ?? []).map((item) => (
                    <div key={item.provider} className="rounded-lg border p-2 text-xs" style={{ borderColor: "var(--border-default)" }}>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{item.label}</span>
                        <span className={`chip ${item.enabled && item.api_key_set ? "ok" : "warn"}`}>{item.enabled && item.api_key_set ? "ready" : "setup"}</span>
                      </div>
                      <div style={{ color: "var(--text-secondary)" }}>{item.predict_model}</div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-sm btn-primary" onClick={closeAiConfig}><I.bolt width={12} height={12} /> Confirm</button>
                  <button className="btn btn-sm btn-ghost" onClick={closeAiConfig}>Close</button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={scrollRef} className="oracle-thread-body">
          {chat.length === 0 ? (
            <div className="oracle-empty">
              <motion.div
                className="oracle-empty-mark"
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
              >
                <I.oracle width={36} height={36} />
              </motion.div>
              <h2 className="text-display-3 text-gradient-pop">How can Nārada help today?</h2>
              <p className="oracle-empty-sub">Ask with text, attach files, or speak. Execution renders inline — no separate terminal.</p>
              
              <motion.div
                className="oracle-thought-card"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15, duration: 0.5 }}
              >
                <div className="oracle-thought-header">
                  <I.bolt width={10} height={10} className="oracle-thought-icon animate-pulse" />
                  <span>THOUGHT FOR THE DAY</span>
                </div>
                <p className="oracle-thought-text">
                  "{getThoughtForTheDay()}"
                </p>
              </motion.div>

              <div className="oracle-suggestions">
                {SUGGESTIONS.map((s) => (
                  <motion.button
                    key={s}
                    whileHover={{ y: -2, scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    className="oracle-suggestion"
                    onClick={() => { draftRef.current = s; if (inputRef.current) { inputRef.current.value = s; inputRef.current.focus(); } setHasInput(Boolean(s)); }}
                  >
                    <I.bolt width={12} height={12} />
                    <span>{s}</span>
                  </motion.button>
                ))}
              </div>
            </div>
          ) : (
            <div className="message-list">
              {chat.map((msg) =>
                msg.role === "user" ? (
                  <UserMessage key={msg.id} msg={msg} />
                ) : (
                  <AssistantMessage
                     key={msg.id}
                     msg={msg}
                     speaking={speakingId === msg.id}
                     onSpeak={speakText}
                     onStop={stopSpeaking}
                     personaName={personaName}
                   />
                ),
              )}
            </div>
          )}
          {isPending && <ThinkingIndicator />}
        </div>

        <form className="oracle-composer" onSubmit={handleSubmit}>
          <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { void addAttachments(e.target.files); }} />
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((attachment) => (
                <span key={attachment.id} className="chip info gap-2 max-w-full">
                  <I.attach width={12} height={12} />
                  <span className="truncate max-w-[220px]">{attachment.name}</span>
                  <span style={{ color: "var(--text-tertiary)" }}>{formatBytes(attachment.size)}</span>
                  <button type="button" aria-label={`Remove ${attachment.name}`} onClick={() => removeAttachment(attachment.id)} className="ml-1" style={{ color: "var(--text-secondary)" }}>
                    <I.close width={12} height={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="oracle-composer-row">
            <textarea
              ref={inputRef}
              className="oracle-composer-input"
              placeholder={listening ? "Listening…" : "Message Nārada"}
              rows={1}
              defaultValue={draftRef.current}
              onChange={(e) => { draftRef.current = e.target.value; syncHasInput(); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(); } }}
            />
            <div className="oracle-composer-actions">
              <button type="button" className="oracle-composer-icon" onClick={() => fileRef.current?.click()} disabled={attachments.length >= MAX_ATTACHMENTS} title="Attach files">
                <I.attach width={15} height={15} />
              </button>
              <button type="button" className={`oracle-composer-icon ${listening ? "active" : ""}`} onClick={toggleListening} disabled={!voiceSupported} title="Voice input">
                <I.mic width={15} height={15} />
              </button>
              <motion.button
                type="submit"
                className="oracle-composer-send"
                disabled={(!hasInput && attachments.length === 0) || isPending}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                title="Send"
              >
                {isPending ? <span className="dots-loading" /> : <I.arrowRight width={15} height={15} />}
              </motion.button>
            </div>
          </div>
        </form>
      </main>

      {showRightPanel && isWide && (
        <div className="oracle-resizer" onMouseDown={startResize} />
      )}

      <AnimatePresence>
        {activeArtifact ? (
          <div className="oracle-workbench">
            <Workbench artifact={activeArtifact} onClose={() => setActiveArtifact(null)} />
          </div>
        ) : showWorkflow ? (
          <div className="oracle-workbench">
            <OracleWorkflowPanel
              phase={activePhase}
              activeTool={activeTool}
              toolCalls={toolCalls}
              iterations={iterations}
              onClose={() => setShowWorkflow(false)}
            />
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ─── User message bubble ──────────────────────────────────────────────

function UserMessage({ msg }: { msg: ChatMsg }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 28, mass: 1.0 }}
      className="msg msg-user"
    >
      <div
        className="msg-body"
        style={{
          background: "var(--sov-d2)",
          borderLeft: "2px solid var(--sov-cyan-500)",
          borderRadius: "var(--sov-radius)",
          padding: "10px 14px",
          boxShadow: "none",
        }}
      >
        <div className="msg-text" style={{ whiteSpace: "pre-wrap", fontSize: 13, color: "var(--sov-text-primary)", fontFamily: "var(--font-sovereign-body)" }}>{msg.text}</div>
        {Boolean(msg.attachments?.length) && (
          <div className="msg-attachments">
            {msg.attachments?.map((attachment) => (
              <span
                key={attachment.id ?? attachment.name}
                className="msg-attachment-pill"
                style={{
                  background: "rgba(6,182,212,0.1)",
                  color: "var(--sov-cyan-400)",
                  borderRadius: "var(--sov-radius)",
                }}
              >
                <I.attach width={10} height={10} /> {attachment.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ─── Live "thinking" indicator ────────────────────────────────────────

function ThinkingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="msg msg-assistant"
    >
      <div className="msg-avatar" aria-hidden>
        <motion.span
          className="msg-avatar-glow"
          animate={{ scale: [1, 1.18, 1], opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
        />
        <I.oracle width={16} height={16} />
      </div>
      <div className="msg-body">
        <div className="gemini-thinking-container">
          <div className="gemini-thinking-wave">
            <span className="gemini-wave-bar" style={{ animationDelay: "0s" }} />
            <span className="gemini-wave-bar" style={{ animationDelay: "0.15s" }} />
            <span className="gemini-wave-bar" style={{ animationDelay: "0.3s" }} />
            <span className="gemini-wave-bar" style={{ animationDelay: "0.45s" }} />
          </div>
          <span className="gemini-thinking-label">Nārada is thinking process…</span>
        </div>
      </div>
    </motion.div>
  );
}
