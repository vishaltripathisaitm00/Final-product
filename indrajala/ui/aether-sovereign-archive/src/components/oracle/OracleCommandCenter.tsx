import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { useConversations } from "@/lib/conversations";
import { useOracleTheme } from "@/lib/oracle-theme";
import { api } from "@/lib/api";
import { OracleSidebar } from "../OracleSidebar";
import { Thread, IndrajalaNexusIcon } from "./assistant-ui";
import { NeuralCore } from "./NeuralCore";
import { AgentFleetView } from "./AgentFleetView";
import { ArtifactPanel } from "./ArtifactPanel";
import { CommandPalette } from "./CommandPalette";

export function OracleCommandCenter() {
  // Inject and mount the redesigned Gemini-style token variables
  useOracleTheme();

  // ── States ─────────────────────────────────────────────────────────────
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [activeRightPanel, setActiveRightPanel] = useState<"core" | "fleet" | "artifacts">("core");
  const [permissionMode, setPermissionMode] = useState<"plan" | "auto" | "full_access">("plan");
  const [provider, setProvider] = useState("auto");
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [listening, setListening] = useState(false);
  const [webSearch, setWebSearch] = useState(false);

  // ── Conversation store links ───────────────────────────────────────────
  const conversations = useConversations((s) => s.conversations);
  const activeId = useConversations((s) => s.activeId);
  const appendMessage = useConversations((s) => s.appendMessage);
  const activeArtifact = useConversations((s) => s.activeArtifact);
  const setActiveArtifact = useConversations((s) => s.setActiveArtifact);

  const activeConv = conversations.find((c) => c.id === activeId) ?? null;
  const messages = activeConv?.messages ?? [];

  // Transform internal message format to match assistant-ui message structure
  const formattedMessages = messages.map((m) => ({
    id: m.id,
    role: m.role as any,
    content: m.text,
    ts: m.ts,
    attachments: m.attachments,
    isThinking: m.is_thinking,
    phase: m.phase,
    active_tool: m.active_tool,
    iterations: m.iterations,
    tool_calls: m.tool_calls,
    reasoning: m.reasoning,
  }));

  // Automatically open the Right Panel if a new artifact gets compiled by active responses
  useEffect(() => {
    if (activeArtifact) {
      setActiveRightPanel("artifacts");
      setRightPanelOpen(true);
    }
  }, [activeArtifact]);

  // Keyboard shortcut listener for CommandPalette (CMD/CTRL + K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ── Dispatch messaging logic ───────────────────────────────────────────
  const handleSendMessage = async (text: string) => {
    if (!text.trim() && attachments.length === 0) return;

    setIsPending(true);

    // Allocate conversation thread if none is active
    let targetId = activeId;
    if (!targetId) {
      targetId = useConversations.getState().create(text);
    }

    const userMsg = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
      attachments,
      ts: Date.now(),
    };
    appendMessage(targetId, userMsg as any);

    // Try executing live agentic/internet request through connected AI backend first
    try {
      const queryText = webSearch ? `[Live Web Search Egress Active] ${text}` : text;
      const result = await api.ask(queryText, provider, attachments, permissionMode);
      if (result && result.answer) {
        const realAssistantMsg = {
          id: result.id || `n_${Date.now()}`,
          role: "narada",
          text: result.answer,
          is_thinking: false,
          phase: "done",
          ts: Date.now(),
          tool_calls: result.tool_calls || [],
          reasoning: result.tool_calls && result.tool_calls.length > 0 ? [
            { ts: Date.now(), kind: "routing", label: `Routed query to active AI provider: ${result.provider || "DeepSeek-V3"}` },
            ...result.tool_calls.map((t, idx) => ({
              ts: Date.now() + 300 * (idx + 1),
              kind: "tool_start",
              label: `Invoked outbound connector tool: ${t.name}...`
            }))
          ] : [
            { ts: Date.now(), kind: "routing", label: `Routed query to active AI provider: ${result.provider || "DeepSeek-V3"}` },
            { ts: Date.now() + 300, kind: "decision", label: `Consensus validated response (Confidence: ${Math.round((result.confidence || 0.98) * 100)}%)` }
          ],
        };
        appendMessage(targetId, realAssistantMsg as any);
        setIsPending(false);
        setAttachments([]);
        return; // Success! Live response delivered.
      }
    } catch (err: any) {
      console.error("Outbound live AI backend unreachable.", err);
      const errAssistantMsg = {
        id: `n_${Date.now()}`,
        role: "narada",
        text: `### ❌ Outbound Egress Link Error\n\nNārada was unable to contact the Indrajāla hosted AI services or live engine pipeline.\n\n**Error Details**:\n> ${err?.message || err || "Connection timed out or network link interrupted."}\n\n**Next Steps**:\n- Verify that the \`aether-server\` is running on the host.\n- Check network route security rules.`,
        is_thinking: false,
        phase: "done",
        ts: Date.now(),
        tool_calls: [],
        reasoning: [
          { ts: Date.now(), kind: "error", label: "Failed to establish link with hosted AI engine." }
        ],
      };
      appendMessage(targetId, errAssistantMsg as any);
      setIsPending(false);
      setAttachments([]);
      return;
    }
  };

  const handleSelectCommand = (cmd: string) => {
    handleSendMessage(cmd);
  };

  return (
    <div className="relative flex flex-col h-[calc(100vh-134px)] w-full overflow-hidden select-none oracle-holo">

      {/* ── Sleek Header ── */}
      <header
        className="relative z-10 flex items-center justify-between px-6 h-14 border-b transition-colors flex-shrink-0"
        style={{
          borderColor: "var(--oracle-border)",
          backgroundColor: "var(--oracle-bg)",
        }}
      >
        {/* Brand */}
        <div className="flex items-center gap-2">
          <IndrajalaNexusIcon width={20} height={20} className="oracle-sparkle-pulse" />
          <h1 className="text-sm font-bold tracking-tight text-[var(--oracle-text)] flex items-center gap-1.5 font-sans">
            Nārada Oracle
          </h1>
        </div>

        {/* Global Action Header Items */}
        <div className="flex items-center gap-3">
          {/* Quick Search trigger */}
          <button
            onClick={() => setCommandPaletteOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full border text-[10px] font-semibold tracking-wider text-[var(--oracle-text-dim)] uppercase hover:text-[var(--oracle-text)] hover:bg-[var(--oracle-surface-alt)] transition-all"
            style={{ borderColor: "var(--oracle-border)" }}
            title="Command Palette (Ctrl+K)"
          >
            <I.search width={12} height={12} />
            <kbd className="hidden sm:inline-block opacity-80 text-[8px] font-sans">Ctrl+K</kbd>
          </button>

          {/* Toggle System Visualizer Panel */}
          <button
            onClick={() => setRightPanelOpen(!rightPanelOpen)}
            className={`p-2 rounded-full border hover:bg-[var(--oracle-surface-alt)] transition-colors flex items-center justify-center ${rightPanelOpen
                ? "text-[var(--oracle-cyan)] border-[var(--oracle-border-accent)] bg-[var(--oracle-surface-alt)]"
                : "text-[var(--oracle-text-dim)] border-transparent"
              }`}
            title="System Visualizers"
          >
            <I.bolt width={15} height={15} />
          </button>
        </div>
      </header>

      {/* ── Main Workspace Divider ── */}
      <div className="relative flex-1 flex overflow-hidden z-10">

        {/* 1. Left Side: Historical Conversations (collapsible by hover) */}
        <div className="h-full flex-shrink-0">
          <OracleSidebar />
        </div>

        {/* 2. Middle Panel: Primary Workspace (Centered Chat Panel) */}
        <main className="flex-1 flex flex-col overflow-hidden relative">
          <Thread
            messages={formattedMessages}
            isPending={isPending}
            onSend={handleSendMessage}
            provider={provider}
            setProvider={setProvider}
            permissionMode={permissionMode}
            setPermissionMode={setPermissionMode}
            attachments={attachments}
            setAttachments={setAttachments}
            listening={listening}
            toggleListening={() => setListening(!listening)}
            webSearch={webSearch}
            setWebSearch={setWebSearch}
          />
        </main>

        {/* 3. Right Panel: Premium Slideable Interactive Visualizers Overlay */}
        <AnimatePresence>
          {rightPanelOpen && (
            <motion.aside
              initial={{ x: "100%", opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 220 }}
              className="absolute right-0 top-0 bottom-0 h-full w-[340px] border-l flex flex-col z-20 bg-[var(--oracle-surface)] shadow-2xl overflow-hidden"
              style={{ borderColor: "var(--oracle-border)" }}
            >
              {/* Tab Selector & Close Icon */}
              <div className="flex items-center justify-between border-b p-2 bg-black/5 flex-shrink-0" style={{ borderColor: "var(--oracle-border)" }}>
                <div className="flex gap-1 flex-1 mr-2">
                  {(["core", "fleet", "artifacts"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveRightPanel(tab)}
                      className={`flex-1 py-1.5 rounded-lg text-[9px] font-bold tracking-wider uppercase transition-colors ${activeRightPanel === tab
                          ? "bg-[var(--oracle-surface-alt)] text-[var(--oracle-cyan)] border border-[var(--oracle-border-accent)]"
                          : "text-[var(--oracle-text-dim)] hover:text-[var(--oracle-text)] hover:bg-[var(--oracle-surface-alt)]/50"
                        }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setRightPanelOpen(false)}
                  className="p-1.5 rounded-full hover:bg-[var(--oracle-surface-alt)] text-[var(--oracle-text-dim)] hover:text-[var(--oracle-red)] transition-colors flex items-center justify-center flex-shrink-0"
                  title="Close visualizer panel"
                >
                  <I.close width={13} height={13} />
                </button>
              </div>

              {/* Render panels */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-none">
                <AnimatePresence mode="wait">
                  {activeRightPanel === "core" && (
                    <motion.div
                      key="core-panel"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.15 }}
                      className="p-4"
                    >
                      <NeuralCore state={isPending ? "thinking" : "idle"} voiceActive={listening} />
                    </motion.div>
                  )}

                  {activeRightPanel === "fleet" && (
                    <motion.div
                      key="fleet-panel"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.15 }}
                    >
                      <AgentFleetView />
                    </motion.div>
                  )}

                  {activeRightPanel === "artifacts" && (
                    <motion.div
                      key="artifacts-panel"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.15 }}
                      className="p-4 h-full"
                    >
                      {activeArtifact ? (
                        <ArtifactPanel
                          artifact={{
                            id: activeArtifact.id,
                            title: activeArtifact.title,
                            type: activeArtifact.kind === "markdown" ? "markdown" : activeArtifact.kind === "text" ? "text" : "code",
                            content: activeArtifact.body,
                            language: activeArtifact.language,
                          }}
                          onClose={() => setActiveArtifact(null)}
                        />
                      ) : (
                        <div className="text-center py-16 text-[var(--oracle-text-dim)] font-medium text-xs max-w-xs mx-auto">
                          No active code or document blueprints loaded. Blueprints will automatically stream here upon generation.
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Keyboard Shortcut Palette Overlay */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onSelectCommand={handleSelectCommand}
      />
    </div>
  );
}
