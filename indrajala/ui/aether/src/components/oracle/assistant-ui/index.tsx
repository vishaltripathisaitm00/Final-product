import { createContext, useContext, useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { useAuth } from "@/lib/authStore";
import { ReasoningVisualizer } from "../ReasoningVisualizer";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

// ── Custom SVGs for INDRAJĀLA Network branding ────────────────────────

// Futuristic multi-gradient overlapping geometric node-link constellation (Indra's Net)
export function IndrajalaNexusIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path
        d="M12 2L5 9m7-7l7 7M12 2v20M5 9l7 13m7-13l-7 13M5 9h14M5 15h14m-7-6a3 3 0 110-6 3 3 0 010 6zm0 12a3 3 0 110-6 3 3 0 010 6z"
        stroke="url(#indrajalaGradient)"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3.5" fill="url(#indrajalaGradient)" opacity={0.9} />
      <circle cx="12" cy="2" r="2.2" fill="#9b72f3" className="animate-pulse" />
      <circle cx="5" cy="9" r="2.2" fill="#3b82f6" />
      <circle cx="19" cy="9" r="2.2" fill="#3b82f6" />
      <circle cx="5" cy="15" r="2.2" fill="#10b981" />
      <circle cx="19" cy="15" r="2.2" fill="#10b981" />
      <circle cx="12" cy="22" r="2.2" fill="#10b981" className="animate-pulse" />
      <defs>
        <linearGradient id="indrajalaGradient" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9b72f3" />
          <stop offset="50%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// Sleek paper airplane send icon aligned with Google Gemini
function SendIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" width={13} height={13} {...props}>
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}

// Thin line chat history bubble icon
function ChatBubbleIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} {...props}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

// ── Types ──────────────────────────────────────────────────────────────

export interface MessageType {
  id: string;
  role: "user" | "assistant" | "narada" | "system";
  content: string;
  attachments?: any[];
  ts?: number;
  isThinking?: boolean;
  phase?: string;
  active_tool?: string | null;
  iterations?: number;
  tool_calls?: any[];
  reasoning?: any[];
}

export interface ThreadType {
  id: string;
  title: string;
  messages: MessageType[];
}

interface AssistantRuntimeContextType {
  thread: ThreadType | null;
  streaming: boolean;
  activeProvider: string;
  setActiveProvider: (p: string) => void;
  permissionMode: "plan" | "auto" | "full_access";
  setPermissionMode: (m: "plan" | "auto" | "full_access") => void;
  appendMessage: (text: string, attachments?: any[]) => void;
}

const AssistantRuntimeContext = createContext<AssistantRuntimeContextType | null>(null);

export function useAssistantRuntime() {
  const ctx = useContext(AssistantRuntimeContext);
  if (!ctx) throw new Error("useAssistantRuntime must be used within AssistantRuntimeProvider");
  return ctx;
}

// ── Components ─────────────────────────────────────────────────────────

/**
 * Thread component representing a chat session.
 * Redesigned to support a beautiful centered Gemini layout.
 */
export function Thread({
  messages,
  isPending,
  onSend,
  provider,
  setProvider,
  permissionMode,
  setPermissionMode,
  attachments,
  setAttachments,
  listening,
  toggleListening,
  webSearch,
  setWebSearch,
}: {
  messages: MessageType[];
  isPending: boolean;
  onSend: (text: string) => void;
  provider: string;
  setProvider: (p: string) => void;
  permissionMode: "plan" | "auto" | "full_access";
  setPermissionMode: (m: "plan" | "auto" | "full_access") => void;
  attachments: any[];
  setAttachments: React.Dispatch<React.SetStateAction<any[]>>;
  listening: boolean;
  toggleListening: () => void;
  webSearch: boolean;
  setWebSearch: (v: boolean) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Dynamic time-based greeting string
  const getGreeting = () => {
    const hr = new Date().getHours();
    if (hr >= 5 && hr < 12) return "Good morning";
    if (hr >= 12 && hr < 17) return "Good afternoon";
    if (hr >= 17 && hr < 21) return "Good evening";
    return "Good night";
  };

  // Fetch logged-in operator metadata from the store
  const user = useAuth((s) => s.user);
  const displayName = user?.display_name || user?.username || "Operator";
  const greeting = getGreeting();

  useEffect(() => {
    // Scroll instantly to bottom when message list or pending state updates
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }

    // Auto-scroll loop while answer is generating (isPending)
    if (isPending) {
      const interval = setInterval(() => {
        if (bottomRef.current) {
          bottomRef.current.scrollIntoView({ behavior: "smooth" });
        }
      }, 250);
      return () => clearInterval(interval);
    }
  }, [messages, isPending]);

  return (
    <div className="flex flex-col h-full bg-transparent overflow-hidden">
      {/* Centered Scrollable Workspace */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto w-full scrollbar-none"
        style={{ scrollBehavior: "smooth" }}
      >
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-8 space-y-8">
          <AnimatePresence initial={false}>
            {messages.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center justify-center py-20 text-center gap-4"
              >
                <div className="relative">
                  <div className="absolute inset-0 bg-blue-500/10 rounded-full blur-xl opacity-20 animate-pulse" />
                  <IndrajalaNexusIcon width={48} height={48} className="relative animate-pulse" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-3xl font-extrabold tracking-tight font-sans">
                    <span className="bg-gradient-to-r from-blue-500 via-purple-500 to-emerald-500 bg-clip-text text-transparent">
                      {greeting}, {displayName}
                    </span>
                  </h2>
                  <p className="text-xs text-[var(--oracle-text-dim)] max-w-sm mt-2 font-medium">
                    How can Nārada orchestrate, analyze, or heal your Indrajāla topologies today?
                  </p>
                </div>
              </motion.div>
            ) : (
              messages.map((msg, i) => (
                <Message key={msg.id || i} message={msg} />
              ))
            )}

            {isPending && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex gap-4 items-start w-full py-4"
              >
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-[var(--oracle-surface)] border border-[var(--oracle-border)] flex items-center justify-center shadow-sm select-none">
                  <IndrajalaNexusIcon width={16} height={16} />
                </div>
                <div className="flex-1 space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold tracking-widest uppercase text-[var(--oracle-text-dim)]">
                      Nārada Thinking
                    </span>
                  </div>
                  {/* Bouncing three-dot typing indicator */}
                  <div className="flex items-center gap-1 py-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--oracle-cyan)] animate-[bounce_1.4s_infinite_0ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--oracle-cyan)] animate-[bounce_1.4s_infinite_200ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--oracle-cyan)] animate-[bounce_1.4s_infinite_400ms]" />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={bottomRef} className="h-2 w-full" />
        </div>
      </div>

      {/* Floating Centered Composer Wrapper */}
      <div className="w-full bg-gradient-to-t from-[var(--oracle-bg)] via-[var(--oracle-bg)] to-transparent pt-4 pb-6 px-4 md:px-6 flex-shrink-0">
        <div className="max-w-3xl mx-auto">
          <Composer
            isPending={isPending}
            onSend={onSend}
            provider={provider}
            setProvider={setProvider}
            permissionMode={permissionMode}
            setPermissionMode={setPermissionMode}
            attachments={attachments}
            setAttachments={setAttachments}
            listening={listening}
            toggleListening={toggleListening}
            webSearch={webSearch}
            setWebSearch={setWebSearch}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Individual chat message styled strictly in the bubble-free Gemini design.
 */
export function Message({ message }: { message: MessageType }) {
  const isUser = message.role === "user";
  let text = message.content || "";
  if (!isUser) {
    text = text.replace(/\[EMOTION:\s*(warm|cheerful|empathetic|serious|urgent)\]/i, "").trim();
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
      className={`flex w-full gap-4 ${isUser ? "justify-end" : "justify-start"}`}
    >
      {/* Left Avatar for AI Response */}
      {!isUser && (
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-[var(--oracle-surface)] border border-[var(--oracle-border)] flex items-center justify-center shadow-sm select-none">
          <IndrajalaNexusIcon width={16} height={16} />
        </div>
      )}

      {/* Content wrapper */}
      <div className={`${isUser ? "max-w-[75%]" : "flex-1 min-w-0 overflow-x-hidden"} space-y-2`}>
        {/* User Bubble Design */}
        {isUser ? (
          <div className="rounded-2xl px-4 py-2.5 bg-[var(--oracle-surface)] border border-[var(--oracle-border)] shadow-[var(--oracle-shadow)] text-[var(--oracle-text)] text-sm leading-relaxed whitespace-pre-wrap select-text select-selection">
            {text}
          </div>
        ) : (
          /* Bubble-Free AI Markdown layout */
          <div className="pt-1 space-y-3">
            <div className="text-sm leading-relaxed text-[var(--oracle-text)] select-text select-selection">
              <MarkdownRenderer content={text} />
            </div>

            {/* Chain-of-thought Reasoning visualizer - only render when thinking is active */}
            {(message.isThinking || (message as any).is_thinking) && (message.reasoning || message.content) && (
              <div className="mt-2">
                <ReasoningVisualizer
                  content="Thinking..."
                  events={message.reasoning}
                  isStreaming={true}
                  phase={message.phase as any}
                  agent={message.role}
                />
              </div>
            )}
          </div>
        )}

        {/* Attachments rendering */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {message.attachments.map((att: any, idx: number) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--oracle-surface)] border border-[var(--oracle-border)] text-[10px] text-[var(--oracle-text-dim)] font-mono"
              >
                <I.docs width={10} height={10} className="text-zinc-500" />
                <span className="truncate max-w-[120px]">{att.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right User Avatar Indicator */}
      {isUser && (
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-[var(--oracle-surface-alt)] border border-[var(--oracle-border)] flex items-center justify-center shadow-sm select-none">
          <I.check width={14} height={14} className="text-[var(--oracle-cyan)]" />
        </div>
      )}
    </motion.div>
  );
}

/**
 * Capsule Prompt Composer panel styled cleanly in a pill layout.
 */
function GlobeIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} {...props}>
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

export function Composer({
  isPending,
  onSend,
  provider,
  setProvider,
  permissionMode,
  setPermissionMode,
  attachments,
  setAttachments,
  listening,
  toggleListening,
  webSearch,
  setWebSearch,
}: {
  isPending: boolean;
  onSend: (text: string) => void;
  provider: string;
  setProvider: (p: string) => void;
  permissionMode: "plan" | "auto" | "full_access";
  setPermissionMode: (m: "plan" | "auto" | "full_access") => void;
  attachments: any[];
  setAttachments: React.Dispatch<React.SetStateAction<any[]>>;
  listening: boolean;
  toggleListening: () => void;
  webSearch: boolean;
  setWebSearch: (v: boolean) => void;
}) {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);

  // Dynamic auto-growing height based on text content scrollHeight
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [text]);

  // Integrated Web Speech Recognition API listener
  useEffect(() => {
    if (listening) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const rec = new SpeechRecognition();
        rec.continuous = false;
        rec.interimResults = false;
        rec.lang = "en-US";
        rec.onresult = (event: any) => {
          const result = event.results[0]?.[0]?.transcript;
          if (result) {
            const finalQuery = text ? `${text} ${result}` : result;
            setText("");
            try { rec.stop(); } catch { /* ignore */ }
            onSend(finalQuery);
          }
        };
        rec.onerror = (err: any) => {
          console.error("Speech recognition error:", err);
          toggleListening();
        };
        rec.onend = () => {
          toggleListening();
        };
        recognitionRef.current = rec;
        try {
          rec.start();
        } catch (e) {
          console.error(e);
        }
      } else {
        alert("Web Speech API is not supported in this browser. Please use Chrome or Safari.");
        toggleListening();
      }
    } else {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {
          console.error(e);
        }
        recognitionRef.current = null;
      }
    }
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {
          console.error(e);
        }
      }
    };
  }, [listening]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!text.trim() && attachments.length === 0) || isPending) return;
    onSend(text);
    setText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      {/* Attachments preview */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3">
          {attachments.map((att, idx) => (
            <div
              key={att.id || idx}
              className="flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-[var(--oracle-surface)] border border-[var(--oracle-border-accent)] text-[10px] text-[var(--oracle-cyan)]"
            >
              <I.docs width={10} height={10} />
              <span className="truncate max-w-[150px]">{att.name}</span>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                className="p-0.5 rounded-full hover:bg-[var(--oracle-surface-alt)]"
              >
                <I.close width={10} height={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Pill capsule input wrapper */}
      <div className="flex items-center gap-3 bg-[var(--oracle-surface)] border border-[var(--oracle-border)] rounded-[28px] px-5 py-2.5 shadow-[var(--oracle-shadow)] focus-within:border-[var(--oracle-cyan)] focus-within:ring-2 focus-within:ring-[rgba(124,172,248,0.15)] transition-all">
        {/* Attachment button */}
        <input
          type="file"
          ref={fileRef}
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            setAttachments((prev) => [
              ...prev,
              ...files.map((f) => ({ id: `att_${Date.now()}_${f.name}`, name: f.name, size: f.size })),
            ]);
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="p-1.5 rounded-full text-zinc-400 hover:text-[var(--oracle-cyan)] hover:bg-[var(--oracle-surface-alt)] transition-colors flex-shrink-0"
          title="Attach files"
        >
          <I.attach width={17} height={17} />
        </button>

        {/* Text Input Area */}
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Nārada to discover, deploy, or fix settings..."
          disabled={isPending}
          rows={1}
          className="flex-1 max-h-32 bg-transparent outline-none border-none text-sm text-[var(--oracle-text)] placeholder-zinc-500 resize-none py-1 scrollbar-none font-sans"
          style={{ height: "auto" }}
        />

        {/* Web Search Toggle Button */}
        <button
          type="button"
          onClick={() => setWebSearch(!webSearch)}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full border transition-all flex-shrink-0 text-[10px] font-bold tracking-wider uppercase ${
            webSearch
              ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30 shadow-[0_0_8px_rgba(16,185,129,0.15)] animate-[pulse_2s_infinite]"
              : "bg-black/[0.04] dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:text-[var(--oracle-cyan)] hover:border-[var(--oracle-cyan)]/50"
          }`}
          title="Web Search & Live Scraper Mode"
        >
          <GlobeIcon width={13} height={13} className={webSearch ? "animate-[spin_4s_linear_infinite]" : ""} />
          <span>{webSearch ? "Search Live" : "Web Search"}</span>
        </button>

        {/* Audio Mic Button */}
        <button
          type="button"
          onClick={toggleListening}
          className={`p-1.5 rounded-full transition-all flex-shrink-0 ${listening
              ? "bg-rose-500/10 text-rose-500 animate-pulse scale-110"
              : "text-zinc-400 hover:text-[var(--oracle-cyan)] hover:bg-[var(--oracle-surface-alt)]"
            }`}
          title="Voice mode"
        >
          <I.mic width={17} height={17} />
        </button>

        {/* Gradient Send Button */}
        <button
          type="submit"
          disabled={(!text.trim() && attachments.length === 0) || isPending}
          className="w-8 h-8 rounded-full bg-[var(--oracle-accent-gradient)] text-white hover:opacity-90 disabled:bg-zinc-200 disabled:text-zinc-400 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600 disabled:opacity-100 transition-all flex items-center justify-center flex-shrink-0 shadow-sm"
        >
          <SendIcon className="text-white animate-fade-in" />
        </button>
      </div>

      {/* Discrete model select / Claim status inline badges */}
      <div className="flex flex-wrap items-center justify-center gap-6 text-[10px] font-bold tracking-widest text-[var(--oracle-text-dim)] uppercase select-none px-4">
        <div className="flex items-center gap-2">
          <span>MODEL:</span>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="bg-transparent text-[var(--oracle-text)] outline-none cursor-pointer hover:text-[var(--oracle-cyan)] transition-colors border-none p-0 font-bold uppercase tracking-wider text-[10px]"
          >
            <option value="auto">Auto Router</option>
            <option value="braincore">Braincore Sovereign</option>
            <option value="groq">Groq Llama 3</option>
            <option value="cerebras">Cerebras Instant</option>
            <option value="sambanova">SambaNova Sovereign</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span>ACCESS:</span>
          <div className="flex items-center gap-2">
            {(["plan", "auto", "full_access"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPermissionMode(mode)}
                className={`transition-colors border-none p-0 font-bold uppercase tracking-wider text-[9px] ${permissionMode === mode
                    ? "text-[var(--oracle-cyan)]"
                    : "text-zinc-600 hover:text-[var(--oracle-text-dim)]"
                  }`}
              >
                {mode === "full_access" ? "root" : mode}
              </button>
            ))}
          </div>
        </div>
      </div>
    </form>
  );
}

/**
 * ThreadList component representing conversation tabs.
 */
export function ThreadList({
  conversations,
  activeId,
  onSelect,
  onCreate,
  onDelete,
}: {
  conversations: any[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="flex flex-col h-full bg-transparent p-2 space-y-2">
      <button
        onClick={onCreate}
        className="w-full flex items-center justify-center gap-2 py-2 border border-dashed border-[var(--oracle-border)] bg-[var(--oracle-surface)] text-[var(--oracle-cyan)] hover:bg-[var(--oracle-surface-alt)] rounded-lg text-xs font-mono transition-all"
      >
        <I.check width={12} height={12} />
        New Thread
      </button>

      <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 scrollbar-none">
        {conversations.map((c) => {
          const isActive = c.id === activeId;
          return (
            <div
              key={c.id}
              className={`group flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-all ${isActive
                  ? "bg-[var(--oracle-surface-alt)] border-[var(--oracle-border-accent)] shadow-[var(--oracle-shadow)]"
                  : "bg-transparent border-transparent hover:bg-[var(--oracle-surface)]"
                }`}
              onClick={() => onSelect(c.id)}
            >
              <div className="flex items-center gap-2 min-w-0">
                <ChatBubbleIcon
                  width={14}
                  height={14}
                  className={isActive ? "text-[var(--oracle-cyan)]" : "text-zinc-500"}
                />
                <span
                  className={`text-xs truncate max-w-[130px] ${isActive ? "text-[var(--oracle-text)] font-semibold" : "text-[var(--oracle-text-dim)] group-hover:text-[var(--oracle-text)]"
                    }`}
                >
                  {c.title || "New chat"}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(c.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--oracle-surface-alt)] text-[var(--oracle-text-dim)] hover:text-[var(--oracle-red)] transition-all"
              >
                <I.close width={12} height={12} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
