// Client-side conversation store for Oracle (Claude-style chat history).
//
// Persisted in localStorage as `aether.oracle.conversations`. Each
// conversation is a self-contained thread: id, title (auto-derived from
// the first user message), messages, timestamps. The active conversation
// id is stored separately so re-opens land back on the last thread.

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OracleAttachment } from "./types";

/**
 * Structured event emitted by the agentic SSE stream. Each entry
 * describes one observable step the engine took — model routing,
 * agent selection, iteration boundaries, tool calls (start + end),
 * approval gating, plain reasoning thoughts, and errors. The Oracle
 * view consumes these to render a Claude-style live plan trail.
 */
export type ReasoningKind =
  | "routing"
  | "agent"
  | "iteration"
  | "tool_start"
  | "tool_end"
  | "model_text"
  | "approval"
  | "decision"
  | "error"
  | "memory";

export interface ReasoningEvent {
  ts: number;
  kind: ReasoningKind;
  label: string;
  agent?: string;
  iteration?: number;
  tool_name?: string;
  tool_args?: unknown;
  tool_result_preview?: string;
  ok?: boolean;
  duration_ms?: number;
}

/** High-level phase reflected in the LivePlanTrail status strip. */
export type ReasoningPhase = "routing" | "reading" | "calling" | "synthesizing" | "done";

export interface InlineArtifact {
  id: string;
  kind: "yaml" | "json" | "shell" | "markdown" | "text";
  title: string;
  body: string;
  language: string;
  source: string;
}

export interface ConversationMessage {
  id: string;
  role: "user" | "narada";
  text: string;
  provider?: string;
  confidence?: number;
  wisdom?: string;
  command?: string;
  attachments?: OracleAttachment[];
  tool_calls?: Array<{ name: string; arguments: unknown; result_preview: string }>;
  /** Legacy free-text thought stream (kept for older persisted threads). */
  thoughts?: string[];
  /** Structured reasoning events emitted during the SSE stream. */
  reasoning?: ReasoningEvent[];
  /** Current high-level phase while streaming. */
  phase?: ReasoningPhase;
  /** Live agent label (e.g. "infra", "security") once routed. */
  agent?: string;
  /** Permission mode the turn ran under. */
  permission_mode?: "plan" | "auto" | "full_access";
  /** Currently executing tool name (UI ticker). */
  active_tool?: string | null;
  is_thinking?: boolean;
  iterations?: number;
  /** Total wall-clock latency reported by the final event, in ms. */
  latency_ms?: number;
  ts: number;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  messages: ConversationMessage[];
  /** Pinned to top of history list. */
  pinned?: boolean;
}

interface ConversationsState {
  conversations: Conversation[];
  activeId: string | null;
  activeArtifact: InlineArtifact | null;

  active: () => Conversation | null;
  create: (firstMessage?: string) => string;
  setActive: (id: string) => void;
  setActiveArtifact: (art: InlineArtifact | null) => void;
  appendMessage: (id: string, msg: ConversationMessage) => void;
  rename: (id: string, title: string) => void;
  remove: (id: string) => void;
  togglePin: (id: string) => void;
  clearAll: () => void;
  /** Set the entire message list of a conversation (used when reloading
   *  from server history snapshots). */
  hydrate: (id: string, messages: ConversationMessage[]) => void;
}

const NEW_CHAT_TITLE = "New chat";

function freshId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function deriveTitle(msg: string): string {
  const clean = msg.trim().replace(/\s+/g, " ");
  if (!clean) return NEW_CHAT_TITLE;
  return clean.length <= 56 ? clean : `${clean.slice(0, 55)}…`;
}

export const useConversations = create<ConversationsState>()(
  persist(
    (set, get) => ({
      conversations: [],
      activeId: null,
      activeArtifact: null,

      active: () => {
        const id = get().activeId;
        if (!id) return null;
        return get().conversations.find((c) => c.id === id) ?? null;
      },

      create: (firstMessage) => {
        const now = Date.now();
        const id = freshId();
        const conv: Conversation = {
          id,
          title: firstMessage ? deriveTitle(firstMessage) : NEW_CHAT_TITLE,
          created_at: now,
          updated_at: now,
          messages: [],
        };
        set((state) => ({
          conversations: [conv, ...state.conversations],
          activeId: id,
          activeArtifact: null, // Reset splitscreen!
        }));
        return id;
      },

      setActive: (id) => set({ activeId: id, activeArtifact: null }), // Reset splitscreen on thread change!

      setActiveArtifact: (art) => set({ activeArtifact: art }),

      appendMessage: (id, msg) => set((state) => {
        const conversations = state.conversations.map((c) => {
          if (c.id !== id) return c;
          const updated_at = msg.ts;
          // Bump title from the FIRST user message if it's still the default.
          const title =
            c.title === NEW_CHAT_TITLE && msg.role === "user" && msg.text.trim()
              ? deriveTitle(msg.text)
              : c.title;
          return { ...c, title, messages: [...c.messages, msg], updated_at };
        });
        return { conversations: sortByActivity(conversations) };
      }),

      rename: (id, title) => set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === id ? { ...c, title: title.trim() || c.title } : c,
        ),
      })),

      remove: (id) => set((state) => {
        const remaining = state.conversations.filter((c) => c.id !== id);
        return {
          conversations: remaining,
          activeId: state.activeId === id ? (remaining[0]?.id ?? null) : state.activeId,
        };
      }),

      togglePin: (id) => set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === id ? { ...c, pinned: !c.pinned } : c,
        ),
      })),

      clearAll: () => set({ conversations: [], activeId: null }),

      hydrate: (id, messages) => set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === id ? { ...c, messages } : c,
        ),
      })),
    }),
    {
      name: "aether.oracle.conversations",
      version: 1,
    },
  ),
);

function sortByActivity(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return b.updated_at - a.updated_at;
  });
}

// ─── Grouping helpers ──────────────────────────────────────────────────

export interface ConversationGroup {
  label: string;
  items: Conversation[];
}

const DAY_MS  = 24 * 60 * 60 * 1000;
const WEEK_MS = 7  * DAY_MS;
const MONTH_MS= 30 * DAY_MS;

export function groupConversationsByRecency(list: Conversation[]): ConversationGroup[] {
  const now = Date.now();
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = startOfToday.getTime() - DAY_MS;

  const pinned: Conversation[]  = [];
  const today: Conversation[]   = [];
  const yday: Conversation[]    = [];
  const last7: Conversation[]   = [];
  const last30: Conversation[]  = [];
  const older: Conversation[]   = [];

  for (const c of list) {
    if (c.pinned) { pinned.push(c); continue; }
    const t = c.updated_at;
    if (t >= startOfToday.getTime())     today.push(c);
    else if (t >= startOfYesterday)      yday.push(c);
    else if (t >= now - WEEK_MS)         last7.push(c);
    else if (t >= now - MONTH_MS)        last30.push(c);
    else                                 older.push(c);
  }

  const groups: ConversationGroup[] = [];
  if (pinned.length) groups.push({ label: "Pinned",        items: pinned });
  if (today.length)  groups.push({ label: "Today",         items: today });
  if (yday.length)   groups.push({ label: "Yesterday",     items: yday });
  if (last7.length)  groups.push({ label: "Last 7 days",   items: last7 });
  if (last30.length) groups.push({ label: "Last 30 days",  items: last30 });
  if (older.length)  groups.push({ label: "Older",         items: older });
  return groups;
}
