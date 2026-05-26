// ui/aether/src/components/terminal/AgenticTerminal.tsx — INDRAJĀLA
//! Enterprise xterm.js wrapper.
//!
//! Beyond the basic stdio bridge, this panel ships:
//!   • Search-in-scrollback (xterm-addon-search)         — Ctrl+F
//!   • Clickable URLs       (xterm-addon-web-links)
//!   • Paste guard          — multi-line clipboard pastes prompt for review
//!   • Latency ping/pong    — sub-second health probe over the WebSocket
//!   • Reconnect banner     — when WS drops, banner offers one-click resume

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import html2canvas from "html2canvas";
import "@xterm/xterm/css/xterm.css";

import PasteGuardDialog from "./PasteGuardDialog";
import { useTerminalStore } from "@/lib/terminal-store";

type WsMessage =
  | { type: "input";  data: string }
  | { type: "output"; data: string }
  | { type: "resize"; cols: number; rows: number }
  | { type: "capture_screenshot"; label: string }
  | { type: "screenshot_data";    png_b64: string; label: string }
  | { type: "narada_suggestion";  commands: string[] }
  | { type: "danger_warning";     level: string; reason: string; approval_id: string }
  | { type: "notice"; source: string; message: string }
  | { type: "pong";   t: number }
  | { type: "ping";   t: number }
  | { type: "close" };

interface Props {
  sessionId: string;
  wsUrl?: string;
  onSuggestion?: (cmds: string[]) => void;
  onDanger?:     (level: string, reason: string, approvalId: string) => void;
}

export interface AgenticTerminalHandle {
  openSearch: () => void;
  copySelection: () => string;
}

const PASTE_GUARD_THRESHOLD = 1; // newlines

export const AgenticTerminal = forwardRef<AgenticTerminalHandle, Props>(function AgenticTerminal(
  { sessionId, wsUrl, onSuggestion, onDanger }, ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef      = useRef<Terminal | null>(null);
  const fitRef       = useRef<FitAddon | null>(null);
  const searchRef    = useRef<SearchAddon | null>(null);
  const wsRef        = useRef<WebSocket | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [paste, setPaste] = useState<string | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  const pasteGuardEnabled = useTerminalStore((s) => s.pasteGuardEnabled);
  const patchTab          = useTerminalStore((s) => s.patchTab);

  useImperativeHandle(ref, () => ({
    openSearch: () => setSearchOpen(true),
    copySelection: () => termRef.current?.getSelection() ?? "",
  }), []);

  // ── xterm setup + WS lifecycle ─────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: "'Atkinson Hyperlegible Mono', 'Geist Mono', 'JetBrains Mono', Menlo, Consolas, monospace",
      scrollback: 10_000,
      theme: {
        background: "#06090f",
        foreground: "#a8c4d4",
        cursor: "#f59e0b",
        cursorAccent: "#06090f",
        selectionBackground: "rgba(6,182,212,0.25)",
        black: "#06090f",
        brightBlack: "#1a2332",
        red: "#ef4444",
        brightRed: "#f87171",
        green: "#22d3a0",
        brightGreen: "#34d399",
        yellow: "#f59e0b",
        brightYellow: "#fbbf24",
        blue: "#06b6d4",
        brightBlue: "#22d3ee",
        magenta: "#c2773e",
        brightMagenta: "#d4653f",
        cyan: "#06b6d4",
        brightCyan: "#22d3ee",
        white: "#c8d8e8",
        brightWhite: "#e2ecf4",
      },
    });
    const fit  = new FitAddon();
    const search = new SearchAddon();
    const links  = new WebLinksAddon();
    term.loadAddon(fit);
    term.loadAddon(search);
    term.loadAddon(links);
    term.open(containerRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current  = fit;
    searchRef.current = search;

    const ws = openSocket(sessionId, wsUrl);
    wsRef.current = ws;
    wireSocket(ws, term, fit, { onSuggestion, onDanger, setDisconnected, patchTab, sessionId, containerRef });

    term.onData((data: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "input", data }));
      }
    });

    // Paste guard — intercept BEFORE xterm sees the data.
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text") ?? "";
      const newlines = (text.match(/\n/g) ?? []).length;
      if (pasteGuardEnabled && newlines >= PASTE_GUARD_THRESHOLD) {
        e.preventDefault();
        e.stopPropagation();
        setPaste(text);
      }
    };
    containerRef.current.addEventListener("paste", onPaste, true);

    const onResize = () => {
      if (!fitRef.current || !termRef.current) return;
      fitRef.current.fit();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "resize", cols: termRef.current.cols, rows: termRef.current.rows }));
      }
    };
    window.addEventListener("resize", onResize);

    // Latency ping every 5s — updates the status bar live.
    const pingTimer = window.setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const t = performance.now();
      ws.send(JSON.stringify({ type: "ping", t }));
    }, 5000);

    return () => {
      window.removeEventListener("resize", onResize);
      window.clearInterval(pingTimer);
      containerRef.current?.removeEventListener("paste", onPaste, true);
      try { ws.send(JSON.stringify({ type: "close" })); } catch { /* ok */ }
      ws.close();
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, wsUrl]);

  // ── Search overlay ────────────────────────────────────────────────────
  function runSearch(dir: "next" | "prev") {
    if (!searchRef.current || !searchTerm) return;
    if (dir === "next") searchRef.current.findNext(searchTerm);
    else                searchRef.current.findPrevious(searchTerm);
  }

  // ── Reconnect ─────────────────────────────────────────────────────────
  async function reconnect() {
    setReconnecting(true);
    setDisconnected(false);
    const next = openSocket(sessionId, wsUrl);
    wsRef.current = next;
    if (termRef.current && fitRef.current) {
      wireSocket(next, termRef.current, fitRef.current, {
        onSuggestion, onDanger, setDisconnected, patchTab, sessionId, containerRef,
      });
    }
    // Best-effort replay so the operator sees recent context.
    try {
      const r = await fetch(`/api/v1/terminal/sessions/${sessionId}/replay`);
      if (r.ok) {
        const recording = await r.json() as { frames?: Array<{ direction: string; bytes: number[] }> };
        const frames = recording.frames ?? [];
        for (const f of frames.slice(-200)) {
          if (f.direction === "output" || f.direction === "error") {
            termRef.current?.write(new Uint8Array(f.bytes));
          }
        }
      }
    } catch { /* replay is best-effort */ }
    setReconnecting(false);
  }

  function applyPaste() {
    if (!paste) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "input", data: paste }));
    }
    setPaste(null);
  }

  return (
    <div className="relative h-full w-full bg-[#0a0e14] rounded-md overflow-hidden">
      <div ref={containerRef} className="h-full w-full p-2" />

      {/* Search overlay */}
      {searchOpen && (
        <div className="absolute top-2 right-2 flex items-center gap-1 bg-slate-900/95 border border-slate-700 rounded-sm shadow-lg px-2 py-1 z-10">
          <input
            autoFocus
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runSearch(e.shiftKey ? "prev" : "next");
              if (e.key === "Escape") setSearchOpen(false);
            }}
            placeholder="Find in scrollback"
            className="bg-transparent text-slate-100 text-xs w-48 outline-hidden px-1"
          />
          <button onClick={() => runSearch("prev")} className="text-xs text-slate-300 hover:text-white px-1">↑</button>
          <button onClick={() => runSearch("next")} className="text-xs text-slate-300 hover:text-white px-1">↓</button>
          <button onClick={() => setSearchOpen(false)} className="text-xs text-slate-400 hover:text-rose-300 px-1">✕</button>
        </div>
      )}

      {/* Reconnect banner */}
      {disconnected && (
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 bg-rose-950/80 border-b border-rose-500/60 px-3 py-1.5 text-xs text-rose-100 z-10">
          <span>Disconnected from session. Output is buffered server-side.</span>
          <button
            onClick={reconnect}
            disabled={reconnecting}
            className="px-3 py-1 rounded-sm bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
          >
            {reconnecting ? "Reconnecting…" : "Reconnect & replay"}
          </button>
        </div>
      )}

      <PasteGuardDialog
        open={paste !== null}
        preview={paste ?? ""}
        onConfirm={applyPaste}
        onCancel={() => setPaste(null)}
      />
    </div>
  );
});

// ── helpers ─────────────────────────────────────────────────────────────────

function openSocket(sessionId: string, wsUrl?: string): WebSocket {
  const url = wsUrl ?? `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/v1/terminal/ws/${sessionId}`;
  return new WebSocket(url);
}

interface WireCtx {
  onSuggestion?: (cmds: string[]) => void;
  onDanger?:     (level: string, reason: string, approvalId: string) => void;
  setDisconnected: (v: boolean) => void;
  patchTab: (id: string, patch: Partial<{ status: "open" | "disconnected" | "error"; latencyMs: number | null }>) => void;
  sessionId: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

function wireSocket(ws: WebSocket, term: Terminal, _fit: FitAddon, ctx: WireCtx) {
  ws.onopen = () => {
    ctx.setDisconnected(false);
    ctx.patchTab(ctx.sessionId, { status: "open" });
  };
  ws.onclose = () => {
    ctx.setDisconnected(true);
    ctx.patchTab(ctx.sessionId, { status: "disconnected", latencyMs: null });
  };
  ws.onerror = () => {
    ctx.patchTab(ctx.sessionId, { status: "error" });
  };
  ws.onmessage = (ev) => {
    let msg: WsMessage;
    try { msg = JSON.parse(ev.data) as WsMessage; } catch { return; }
    if (msg.type === "output") term.write(msg.data);
    else if (msg.type === "narada_suggestion") ctx.onSuggestion?.(msg.commands);
    else if (msg.type === "danger_warning")    ctx.onDanger?.(msg.level, msg.reason, msg.approval_id);
    else if (msg.type === "notice")            term.write(`\r\n\x1b[33m[${msg.source}] ${msg.message}\x1b[0m\r\n`);
    else if (msg.type === "pong") {
      const latency = Math.round(performance.now() - msg.t);
      ctx.patchTab(ctx.sessionId, { latencyMs: latency });
    } else if (msg.type === "capture_screenshot" && ctx.containerRef.current) {
      html2canvas(ctx.containerRef.current).then((canvas: HTMLCanvasElement) => {
        const b64 = canvas.toDataURL("image/png").split(",")[1];
        ws.send(JSON.stringify({ type: "screenshot_data", png_b64: b64, label: msg.label }));
      });
    }
  };
}
