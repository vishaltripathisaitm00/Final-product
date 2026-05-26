import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { useToasts } from "@/lib/store";
import { api } from "@/lib/api";
import {
  useBrainCoreStatus,
  useConnectivityStatus,
  useFineTuneStatus,
  useGenerateResponse,
  useImportOllamaModel,
  usePlanAgenticWorkflow,
  useSubmitFeedback,
  useTriggerFineTune,
  useTriggerModelUpdate,
  useStartAgent,
  useRespondAgent,
  useAgentSessions,
  useAgentSessionDetail,
} from "@/hooks/useBrainCore";
import type { AgenticWorkflowResponse } from "@/hooks/useBrainCore";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  thinking?: string;
}

interface SimulatedDebateStep {
  agent: string;
  role: string;
  avatar: string;
  message: string;
  status: "thinking" | "speaking" | "completed";
  tone: "info" | "warn" | "ok" | "err";
}

const RENDER_DEBATES_EXAMPLES: Record<string, SimulatedDebateStep[]> = {
  default: [
    {
      agent: "Supervisor Agent",
      role: "Swarm Coordinator",
      avatar: "👑",
      message: "Received platform alert: billing spike & redundant pod allocation on cluster-prod-01. Supervisor activating Swarm Consensus protocol.",
      status: "completed",
      tone: "info",
    },
    {
      agent: "Evidence Agent",
      role: "Telemetry Ingestion",
      avatar: "🔍",
      message: "Scraping Prometheus metric 'container_cpu_usage_seconds_total'. Detected 12 duplicated replicasets in namespace payments. Blast radius limited to single domain.",
      status: "completed",
      tone: "info",
    },
    {
      agent: "Reviewer Agent",
      role: "Policy Validation",
      avatar: "⚖️",
      message: "WARNING: Attempting auto-scaling correction without auditing active HPA invariants will violate policy SOC2-CC7. We must verify HPA rules first.",
      status: "completed",
      tone: "warn",
    },
    {
      agent: "Root Cause Agent",
      role: "Diagnostic Cortex",
      avatar: "💡",
      message: "Hypothesis: Duplicate deployment manifests were pushed via concurrent CI jobs during cluster-sync. HPA was bypassed due to missing labels.",
      status: "completed",
      tone: "info",
    },
    {
      agent: "Code Agent",
      role: "Patch Generation",
      avatar: "💻",
      message: "Generating remediation patch: applying standard selector labels and consolidating replicas to 3. Running dry-run validation in Gov sandbox.",
      status: "completed",
      tone: "ok",
    },
    {
      agent: "Rollback Guardian",
      role: "Blast Shield",
      avatar: "🛡️",
      message: "Rollback package formulated: standard deployment config backup stored securely. Reversion checkpoint 'sha256:fb4928' armed.",
      status: "completed",
      tone: "ok",
    },
  ],
};

export function AIControlPanel() {
  const status = useBrainCoreStatus();
  const connectivity = useConnectivityStatus();
  const fineTune = useFineTuneStatus();
  const generate = useGenerateResponse();
  const feedback = useSubmitFeedback();
  const importOllama = useImportOllamaModel();
  const planAgentic = usePlanAgenticWorkflow();
  const triggerFineTune = useTriggerFineTune();
  const triggerModelUpdate = useTriggerModelUpdate();
  const push = useToasts((s) => s.push);

  // Background Agent Hooks and State
  const startAgent = useStartAgent();
  const respondAgent = useRespondAgent();
  const agentSessions = useAgentSessions();
  const [activeAgentSessionId, setActiveAgentSessionId] = useState<string | null>(null);
  const activeAgentDetail = useAgentSessionDetail(activeAgentSessionId);
  const [hitlResponse, setHitlResponse] = useState("");
  const [agentObjective, setAgentObjective] = useState("Optimize payment workloads and purge redundant pod allocations");
  const [agentProvider, setAgentProvider] = useState("auto");
  const [agentModelOverride, setAgentModelOverride] = useState("");
  const [allowLiveExecution, setAllowLiveExecution] = useState(true);

  // Classic Chat console history
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Greetings, Operator. I am Nārada, your governed neural assistant. Ask me anything about Kubernetes topologies, self-healing events, or governance rules.",
    },
  ]);

  // Tab state
  const [activeTab, setActiveTab] = useState<"chat" | "debate" | "planner" | "engine">("chat");

  // Simulated Debate Arena State
  const [simulatedDebate, setSimulatedDebate] = useState<SimulatedDebateStep[]>([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const debateEndRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Slider state
  const [temperature, setTemperature] = useState(0.7);
  const [topP, setTopP] = useState(0.95);
  const [maxTokens, setMaxTokens] = useState(512);
  const [ollamaModel, setOllamaModel] = useState("gemma2:2b");
  const [prompt, setPrompt] = useState("");
  const [agentArtifact, setAgentArtifact] = useState("auto");
  const [agentEnvironment, setAgentEnvironment] = useState("production");
  const [agentContext, setAgentContext] = useState("");
  const [agentPlan, setAgentPlan] = useState<AgenticWorkflowResponse | null>(null);
  const [creatingApproval, setCreatingApproval] = useState(false);
  const [convertingPlan, setConvertingPlan] = useState(false);
  const [agentExecution, setAgentExecution] = useState<Record<string, unknown> | null>(null);

  // Auto-scroll utility
  useEffect(() => {
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    } else if (activeTab === "debate") {
      debateEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, simulatedDebate, activeTab]);

  const send = () => {
    const question = prompt.trim();
    if (!question || generate.isPending) return;

    // Append User Message
    const userMsgId = `user-${Date.now()}`;
    const userMessage: Message = { id: userMsgId, role: "user", text: question };
    setMessages((prev) => [...prev, userMessage]);
    setPrompt("");

    // Setup Thinking Placeholder
    const assistantMsgId = `assistant-${Date.now()}`;
    generate.mutate({
      prompt: question,
      temperature,
      top_p: topP,
      max_tokens: maxTokens,
      use_rag: true,
      conversation_history: messages.map((m) => ({ role: m.role, content: m.text })),
    }, {
      onSuccess: (response) => {
        // Strip details to extract thought
        const detailsRegex = /<details>([\s\S]*?)<\/details>/i;
        const match = response.text.match(detailsRegex);
        let thinkingText = "";
        let finalResponseText = response.text;

        if (match && match[1]) {
          const rawDetailsContent = match[1];
          finalResponseText = response.text.replace(detailsRegex, "").trim();
          const summaryRegex = /<summary>([\s\S]*?)<\/summary>/i;
          thinkingText = rawDetailsContent.replace(summaryRegex, "").trim();
        }

        const newMsg: Message = {
          id: assistantMsgId,
          role: "assistant",
          text: finalResponseText,
          thinking: thinkingText || undefined,
        };
        setMessages((prev) => [...prev, newMsg]);
      },
      onError: (error) => {
        push({
          title: "BrainCore generation failed",
          body: error instanceof Error ? error.message : "Could not generate a response.",
          tone: "err"
        });
        const errMsg: Message = {
          id: assistantMsgId,
          role: "assistant",
          text: "System offline. Failed to establish connection with local BrainCore neural router.",
        };
        setMessages((prev) => [...prev, errMsg]);
      },
    });
  };

  const startSimulatedDebate = () => {
    if (isSimulating) return;
    setIsSimulating(true);
    setSimulatedDebate([]);
    
    let stepIndex = 0;
    const steps = RENDER_DEBATES_EXAMPLES.default || [];
    
    const interval = setInterval(() => {
      if (stepIndex < steps.length) {
        const nextStep = steps[stepIndex];
        if (nextStep) {
          setSimulatedDebate((prev) => [...prev, { ...nextStep, status: "speaking" as const }]);
        }
        stepIndex++;
      } else {
        clearInterval(interval);
        setIsSimulating(false);
      }
    }, 2000);
  };

  const runFineTune = () => {
    triggerFineTune.mutate(undefined, {
      onSuccess: () => push({ title: "Fine-tune started", tone: "ok" }),
      onError: (error) => push({ title: "Fine-tune failed", body: error instanceof Error ? error.message : "Could not start fine-tune.", tone: "err" }),
    });
  };

  const runModelUpdate = () => {
    if (connectivity.data?.connected === false) {
      push({ title: "Manual update only", body: "No internet connection is available for model update checks.", tone: "warn" });
      return;
    }
    triggerModelUpdate.mutate(undefined, {
      onSuccess: () => push({ title: "Model update check complete", tone: "ok" }),
      onError: (error) => push({ title: "Model update failed", body: error instanceof Error ? error.message : "Could not check model manifest.", tone: "err" }),
    });
  };

  const importFromOllama = () => {
    importOllama.mutate({ model: ollamaModel.trim() || "gemma2:2b" }, {
      onSuccess: () => push({ title: "Ollama model imported", body: ollamaModel.trim() || "gemma2:2b", tone: "ok" }),
      onError: (error) => push({ title: "Ollama import failed", body: error instanceof Error ? error.message : "Mount the Ollama model store into BrainCore first.", tone: "err" }),
    });
  };

  const buildAgenticPlan = () => {
    const objective = agentObjective.trim();
    if (!objective || planAgentic.isPending) return;
    planAgentic.mutate({
      objective,
      artifact_type: agentArtifact,
      environment: agentEnvironment,
      target_platform: "kubernetes",
      context: agentContext,
      allow_live_execution: allowLiveExecution,
      max_steps: 6,
    }, {
      onSuccess: (result) => {
        setAgentPlan(result);
        push({ title: "Agentic workflow planned", body: result.hitl_required ? "Approval gate required before execution." : "Dry-run workflow ready.", tone: "ok" });
      },
      onError: (error) => push({ title: "Agentic planning failed", body: error instanceof Error ? error.message : "Could not build workflow.", tone: "err" }),
    });
  };

  const createApprovalFromPlan = async () => {
    if (!agentPlan || creatingApproval) return;
    setCreatingApproval(true);
    try {
      const result = await api.createAgenticApproval({
        objective: String(agentPlan.planner_output.objective ?? agentObjective),
        workflow_id: agentPlan.workflow_id,
        target_platform: String(agentPlan.planner_output.target_platform ?? "kubernetes"),
        environment: String(agentPlan.planner_output.environment ?? agentEnvironment),
        planner_output: agentPlan.planner_output,
        critic_report: agentPlan.critic_report,
      });
      push({ title: "Approval ticket created", body: String(result.approval.id ?? "pending approval"), tone: "ok" });
    } catch (error) {
      push({ title: "Approval creation failed", body: error instanceof Error ? error.message : "Could not create approval.", tone: "err" });
    } finally {
      setCreatingApproval(false);
    }
  };

  const convertPlanToExecution = async () => {
    if (!agentPlan || convertingPlan) return;
    setConvertingPlan(true);
    try {
      const result = await api.convertAgenticPlan({
        objective: String(agentPlan.planner_output.objective ?? agentObjective),
        workflow_id: agentPlan.workflow_id,
        target_platform: String(agentPlan.planner_output.target_platform ?? "kubernetes"),
        environment: String(agentPlan.planner_output.environment ?? agentEnvironment),
        artifact_type: String(agentPlan.planner_output.artifact_type ?? agentArtifact),
        planner_output: agentPlan.planner_output,
        critic_report: agentPlan.critic_report,
      });
      setAgentExecution(result.execution);
      push({ title: "Execution package prepared", body: String(result.execution.execution_target ?? "sandbox runner"), tone: "ok" });
    } catch (error) {
      push({ title: "Conversion failed", body: error instanceof Error ? error.message : "Could not prepare execution package.", tone: "err" });
    } finally {
      setConvertingPlan(false);
    }
  };

  const rate = (positive: boolean) => {
    if (messages.length < 2) return;
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastAssistant || !lastUser) return;

    if (positive) {
      push({ title: "Feedback recorded", tone: "ok" });
      return;
    }
    feedback.mutate({
      original_query: lastUser.text,
      ai_response: lastAssistant.text,
      correct_response: "Operator marked this response as unhelpful.",
    }, {
      onSuccess: () => push({ title: "Correction queued for fine-tuning", tone: "ok" }),
      onError: (error) => push({ title: "Feedback failed", body: error instanceof Error ? error.message : "Could not record feedback.", tone: "warn" }),
    });
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      {/* Premium Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-sky opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-sky"></span>
            </span>
            BrainCore Platform Engine · govern
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Swarm Command Center</h1>
          <p className="mt-1 text-ink-muted">Government-isolated multi-agent consensus, interactive tool tracing, and deep cognitive reasoning loops.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => status.refetch()}>
            <I.refresh width={14} height={14} /> Sync Status
          </button>
          <button className="btn btn-sm btn-primary" onClick={runFineTune} disabled={triggerFineTune.isPending || fineTune.data?.running}>
            <I.bolt width={14} height={14} /> {fineTune.data?.running ? "Fine-tuning..." : "Fine-Tune Core"}
          </button>
        </div>
      </header>

      {/* Dynamic Tabs Navigation */}
      <nav className="flex border-b border-line gap-2" role="tablist">
        {[
          { id: "chat", label: "💬 Swarm Chat Console", hint: "ChatGPT-like Deep-Thinking Stream" },
          { id: "debate", label: "⚔️ Swarm Debate Arena", hint: "Multi-Agent Hypothesis & Consensus" },
          { id: "planner", label: "📋 Agentic Planner", hint: "Structured Policy & Approval Gates" },
          { id: "engine", label: "⚙️ Model Engine Controls", hint: "Generation Bounds & Local Imports" },
        ].map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            title={tab.hint}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 text-xs font-mono tracking-wider uppercase border-b-2 transition-all duration-300 ${
              activeTab === tab.id
                ? "border-accent-sky text-ink-hi font-bold bg-bg-glass/10"
                : "border-transparent text-ink-muted hover:text-ink-hi hover:border-border"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Main Tab Area */}
      <div className="min-h-[500px]">
        <AnimatePresence mode="wait">
          {/* TAB 1: Conversational ChatGPT interface */}
          {activeTab === "chat" && (
            <motion.div
              key="chat"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4"
            >
              {/* Chat Thread */}
              <div className="panel panel-fx panel-fx-aurora flex flex-col h-[580px]">
                <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4 scrollbar-thin">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col gap-1 max-w-[85%] ${
                        msg.role === "user" ? "self-end items-end" : "self-start items-start"
                      }`}
                    >
                      <span className="text-[9px] font-mono uppercase tracking-wider text-ink-muted px-1">
                        {msg.role === "user" ? "Operator" : "Nārada Swarm"}
                      </span>

                      <div
                        className={`rounded-2xl px-4 py-3.5 text-sm leading-relaxed border shadow-md transition-all duration-300 ${
                          msg.role === "user"
                            ? "bg-gradient-to-br from-accent-violet/10 to-accent-sky/20 border-accent-sky/30 text-ink-hi"
                            : "bg-bg-card/90 border-line text-ink-hi"
                        }`}
                      >
                        {/* Render Collapsible Deep-Thought Chain (o1 style) */}
                        {msg.thinking && (
                          <div className="mb-3.5 rounded-xl border border-line bg-bg-card/45 p-3.5 hover:border-accent-sky/35 transition-all">
                            <details className="group">
                              <summary className="flex items-center justify-between cursor-pointer list-none font-semibold text-xs tracking-wider uppercase text-accent-sky font-mono select-none">
                                <span className="flex items-center gap-2">
                                  <span className="relative flex h-2 w-2">
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-sky"></span>
                                  </span>
                                  Thought for 12 seconds
                                </span>
                                <span className="transition-transform duration-300 group-open:rotate-180 text-ink-muted">▼</span>
                              </summary>
                              <div className="mt-2.5 border-t pt-2.5 border-border/40 text-xs font-mono leading-relaxed text-ink-muted whitespace-pre-wrap max-h-[160px] overflow-auto scrollbar-thin">
                                {msg.thinking.replace(/###/g, "").replace(/\*\*/g, "")}
                              </div>
                            </details>
                          </div>
                        )}

                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      </div>

                      {msg.role === "assistant" && msg.id !== "welcome" && (
                        <div className="flex items-center gap-2 mt-1 px-1">
                          <button
                            onClick={() => rate(true)}
                            className="text-[10px] text-ink-muted hover:text-accent-mint flex items-center gap-1 transition-colors"
                            title="Helpful Response"
                          >
                            👍 Helpful
                          </button>
                          <span className="text-ink-muted/30">·</span>
                          <button
                            onClick={() => rate(false)}
                            className="text-[10px] text-ink-muted hover:text-accent-amber flex items-center gap-1 transition-colors"
                            title="Needs correction"
                          >
                            👎 Needs correction
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {generate.isPending && (
                    <div className="flex flex-col gap-2 max-w-[80%] self-start">
                      <span className="text-[9px] font-mono uppercase tracking-wider text-ink-muted px-1">Nārada Swarm</span>
                      <div className="rounded-2xl px-4 py-3.5 border border-line bg-bg-card/90 text-sm flex flex-col gap-3 shadow-md">
                        {/* Thinking Spinner */}
                        <div className="flex items-center gap-2 text-accent-sky font-mono font-semibold text-xs animate-pulse">
                          <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-accent-sky" />
                          Thinking...
                        </div>
                        <div className="w-48 h-2 bg-border rounded-full overflow-hidden relative">
                          <div className="absolute top-0 left-0 h-full bg-accent-sky animate-shimmer w-[40%]" />
                        </div>
                      </div>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Quick Input Bar */}
                <div className="p-3 border-t border-line bg-bg-card/50 flex flex-col gap-2 rounded-b-2xl">
                  {/* Suggestions */}
                  <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                    {[
                      "Check deployment replica limits",
                      "Analyze standard HPA exceptions",
                      "Draft self-healing workflow",
                    ].map((s) => (
                      <button
                        key={s}
                        onClick={() => setPrompt(s)}
                        className="text-[10px] font-mono px-2.5 py-1 rounded-pill border border-line bg-bg-glass text-ink-muted hover:text-ink-hi hover:border-accent-sky transition-all whitespace-nowrap"
                      >
                        {s}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      className="input flex-1 bg-bg-glass/30 border-line text-sm"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") send();
                      }}
                      placeholder="Ask Nārada Swarm to diagnose, patch, or analyze policies..."
                    />
                    {prompt && (
                      <button className="btn btn-sm bg-accent-sky text-black hover:bg-accent-sky/80" onClick={() => { setPrompt(""); }}>
                        Clear
                      </button>
                    )}
                    <button
                      className="btn btn-primary"
                      disabled={!prompt.trim() || generate.isPending}
                      onClick={send}
                    >
                      <I.arrowRight width={16} height={16} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Chat Sidebar stats & Session lists */}
              <div className="flex flex-col gap-3">
                <div className="panel panel-b">
                  <div className="panel-kicker">Model Status</div>
                  <div className="mt-2 text-xs font-mono flex flex-col gap-2">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Engine:</span>
                      <span className="text-accent-mint font-semibold">Active</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Accelerator:</span>
                      <span className="text-ink-hi uppercase">{status.data?.accelerator ?? "CPU"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Memory:</span>
                      <span className="text-ink-hi">{status.data ? `${Math.round(status.data.process_memory_mb)} MB` : "-"}</span>
                    </div>
                  </div>
                </div>

                {/* Real-time agent background workspace controls */}
                <div className="panel panel-b">
                  <div className="panel-kicker">Launch Autonomous Swarm</div>
                  <div className="mt-2 flex flex-col gap-2">
                    <input
                      className="input text-xs"
                      value={agentObjective}
                      onChange={(e) => setAgentObjective(e.target.value)}
                      placeholder="Enter objective..."
                    />
                    <button
                      className="btn btn-xs btn-primary w-full flex items-center justify-center gap-1.5"
                      disabled={!agentObjective.trim() || startAgent.isPending}
                      onClick={() => {
                        startAgent.mutate({
                          objective: agentObjective.trim(),
                          provider: agentProvider,
                          model: agentModelOverride || undefined,
                          allow_live_execution: allowLiveExecution,
                          context: agentContext,
                        }, {
                          onSuccess: (res) => {
                            setActiveAgentSessionId(res.session_id);
                            setActiveTab("debate");
                            push({ title: "Swarm Session Launched", body: `Session ID: ${res.session_id}`, tone: "ok" });
                          },
                          onError: (err) => {
                            push({ title: "Failed to launch swarm", body: err instanceof Error ? err.message : "Error", tone: "err" });
                          }
                        });
                      }}
                    >
                      <I.bolt width={12} height={12} /> {startAgent.isPending ? "Spawning Swarm..." : "Spawn Swarm"}
                    </button>
                  </div>
                </div>

                {/* Agent sessions history list */}
                {agentSessions.data && agentSessions.data.length > 0 && (
                  <div className="panel panel-b max-h-[220px] overflow-auto scrollbar-thin">
                    <div className="panel-kicker">Active Swarm Sessions</div>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {agentSessions.data.slice(-5).reverse().map((sess) => (
                        <button
                          key={sess.session_id}
                          type="button"
                          onClick={() => {
                            setActiveAgentSessionId(sess.session_id);
                            setActiveTab("debate");
                          }}
                          className={`w-full text-left text-xs px-2.5 py-1.5 rounded-lg border flex flex-col gap-0.5 transition-colors ${
                            sess.session_id === activeAgentSessionId
                              ? "border-accent-sky bg-accent-sky/10 text-accent-sky font-semibold"
                              : "border-border bg-bg-glass text-ink-muted hover:text-ink-hi"
                          }`}
                        >
                          <span className="font-mono text-[9px] uppercase tracking-wider text-ink-hi truncate">{sess.session_id}</span>
                          <span className="truncate block font-sans">Obj: {sess.objective}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* TAB 2: Swarm Debate Arena */}
          {activeTab === "debate" && (
            <motion.div
              key="debate"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col gap-4"
            >
              {/* Agent Grid */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { name: "Supervisor", avatar: "👑", role: "Consensus Driver", bg: "rgba(139, 92, 246, 0.12)", border: "rgba(139, 92, 246, 0.3)" },
                  { name: "Evidence", avatar: "🔍", role: "Telemetry Collector", bg: "rgba(56, 189, 248, 0.12)", border: "rgba(56, 189, 248, 0.3)" },
                  { name: "Reviewer", avatar: "⚖️", role: "Invariants Guard", bg: "rgba(245, 158, 11, 0.12)", border: "rgba(245, 158, 11, 0.3)" },
                  { name: "Root Cause", avatar: "💡", role: "Hypothesis Planner", bg: "rgba(239, 68, 68, 0.12)", border: "rgba(239, 68, 68, 0.3)" },
                  { name: "Code Patch", avatar: "💻", role: "YAML Architect", bg: "rgba(16, 185, 129, 0.12)", border: "rgba(16, 185, 129, 0.3)" },
                  { name: "Rollback", avatar: "🛡️", role: "Blast Shield", bg: "rgba(244, 63, 94, 0.12)", border: "rgba(244, 63, 94, 0.3)" },
                ].map((ag) => (
                  <div
                    key={ag.name}
                    className="p-3 border rounded-2xl flex flex-col items-center text-center transition-all duration-300 hover:scale-105"
                    style={{ backgroundColor: ag.bg, borderColor: ag.border }}
                  >
                    <div className="text-2xl mb-1.5 animate-bounce-soft">{ag.avatar}</div>
                    <div className="text-xs font-semibold text-ink-hi">{ag.name}</div>
                    <div className="text-[9px] font-mono text-ink-muted uppercase tracking-wider mt-0.5">{ag.role}</div>
                  </div>
                ))}
              </div>

              {/* Debate Board controls */}
              <div className="panel panel-b">
                <div className="flex justify-between items-center flex-wrap gap-2">
                  <div>
                    <div className="panel-kicker">Live Consensus Timeline</div>
                    <div className="text-xs text-ink-muted">View agent debate over active remediation targets, or simulate a platform consensus flow.</div>
                  </div>
                  <div className="flex gap-2">
                    {activeAgentSessionId && (
                      <button
                        className="btn btn-sm"
                        onClick={() => setActiveAgentSessionId(null)}
                      >
                        Reset to Simulation
                      </button>
                    )}
                    <button
                      className="btn btn-sm btn-primary flex items-center gap-1.5"
                      onClick={startSimulatedDebate}
                      disabled={isSimulating || !!activeAgentSessionId}
                    >
                      <I.bolt width={12} height={12} /> {isSimulating ? "Swarm Debating..." : "Simulate Swarm Debate"}
                    </button>
                  </div>
                </div>

                {/* Timeline Stream */}
                <div className="mt-4 border rounded-2xl p-4 bg-black/40 h-[380px] overflow-y-auto flex flex-col gap-4 scrollbar-thin">
                  {simulatedDebate.length === 0 && !activeAgentSessionId && (
                    <div className="flex flex-col items-center justify-center h-full text-ink-muted opacity-50">
                      <I.oracle width={36} height={36} className="animate-pulse" />
                      <span className="mt-2 text-xs font-mono">Arena Idle. Click 'Simulate Swarm Debate' to verbalize reasoning.</span>
                    </div>
                  )}

                  {/* Simulated Debate message render */}
                  {simulatedDebate.map((step, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className={`p-3.5 border rounded-2xl flex gap-3 text-xs leading-relaxed max-w-[85%] ${
                        step.agent === "Supervisor Agent" ? "bg-accent-violet/5 border-accent-violet/30" :
                        step.agent === "Reviewer Agent" ? "bg-accent-amber/5 border-accent-amber/30" :
                        step.agent === "Code Agent" ? "bg-accent-mint/5 border-accent-mint/30" : "bg-bg-glass border-line"
                      }`}
                    >
                      <span className="text-2xl self-start">{step.avatar}</span>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-ink-hi">{step.agent}</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-black/30 text-ink-muted uppercase">
                            {step.role}
                          </span>
                        </div>
                        <p className="font-mono text-ink-muted leading-relaxed">"{step.message}"</p>
                      </div>
                    </motion.div>
                  ))}

                  {/* Real session details timeline stream */}
                  {activeAgentSessionId && activeAgentDetail.data?.events.map((ev, i) => {
                    const avatar =
                      ev.type === "plan" ? "📋" :
                      ev.type === "thought" ? "💭" :
                      ev.type === "tool_call" ? "⚙️" :
                      ev.type === "tool_result" ? "📥" :
                      ev.type === "reflection" ? "✅" : "⚠️";

                    return (
                      <div key={`real-${i}`} className="p-3 border border-line bg-bg-glass rounded-2xl flex gap-3 text-xs max-w-[85%]">
                        <span className="text-2xl">{avatar}</span>
                        <div className="flex-1">
                          <span className="font-bold text-ink-hi capitalize">{ev.type}</span>
                          <pre className="mt-1 bg-black/30 p-2 rounded-sm text-[0.7rem] overflow-auto font-mono text-zinc-300">
                            {typeof ev.content === "string" ? ev.content : JSON.stringify(ev.content, null, 2)}
                          </pre>
                        </div>
                      </div>
                    );
                  })}

                  <div ref={debateEndRef} />
                </div>

                {/* Human-In-The-Loop Pause box */}
                {activeAgentSessionId && activeAgentDetail.data?.status === "paused_for_hitl" && (
                  <div className="mt-4 bg-accent-amber/10 border border-accent-amber/30 rounded-2xl p-4 flex flex-col gap-2">
                    <span className="text-xs font-semibold text-accent-amber block">
                      ⚠️ SRE Validation Required: Provide context to resume autonomous run
                    </span>
                    <p className="text-sm font-medium text-ink-hi">"{activeAgentDetail.data.hitl_question}"</p>
                    <div className="flex gap-2">
                      <input
                        className="input text-xs"
                        value={hitlResponse}
                        onChange={(e) => setHitlResponse(e.target.value)}
                        placeholder="Enter your instruction or answer to confirm..."
                      />
                      <button
                        className="btn btn-xs btn-primary bg-accent-amber hover:bg-accent-amber/80 text-black font-semibold"
                        disabled={!hitlResponse.trim() || respondAgent.isPending}
                        onClick={() => {
                          respondAgent.mutate({
                            sessionId: activeAgentSessionId,
                            response: hitlResponse.trim(),
                          }, {
                            onSuccess: () => {
                              setHitlResponse("");
                              push({ title: "Response Submitted", body: "Resuming agent flow...", tone: "ok" });
                              activeAgentDetail.refetch();
                            }
                          });
                        }}
                      >
                        Confirm & Resume
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* TAB 3: Agentic Planner */}
          {activeTab === "planner" && (
            <motion.div
              key="planner"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col gap-4"
            >
              <div className="panel panel-fx panel-fx-particles panel-b">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="panel-kicker">Governance & Policies</div>
                    <h2 className="mt-1 font-display text-xl font-bold text-ink-hi">SRE Swarm Action Planner</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {agentPlan && <button className="btn btn-sm" onClick={createApprovalFromPlan} disabled={creatingApproval}><I.shield width={14} height={14} /> {creatingApproval ? "Creating..." : "Create approval"}</button>}
                    {agentPlan && <button className="btn btn-sm btn-primary" onClick={convertPlanToExecution} disabled={convertingPlan}><I.bolt width={14} height={14} /> {convertingPlan ? "Preparing..." : "Prepare execution"}</button>}
                    <span className={`chip ${agentPlan?.hitl_required ? "warn" : "ok"}`}>{agentPlan ? (agentPlan.hitl_required ? "approval required" : "dry-run") : "ready"}</span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 lg:grid-cols-[1fr_220px_220px_auto] gap-2">
                  <input className="input" value={agentObjective} onChange={(event) => setAgentObjective(event.target.value)} aria-label="Objective input" />
                  <select className="input" value={agentArtifact} onChange={(event) => setAgentArtifact(event.target.value)} aria-label="Artifact select">
                    <option value="auto">Auto</option>
                    <option value="ansible">Ansible</option>
                    <option value="terraform">Terraform</option>
                    <option value="kubernetes_yaml">Kubernetes YAML</option>
                    <option value="shell">Shell</option>
                  </select>
                  <select className="input" value={agentEnvironment} onChange={(event) => setAgentEnvironment(event.target.value)} aria-label="Environment select">
                    <option value="production">Production</option>
                    <option value="development">Development</option>
                  </select>
                  <button className="btn btn-sm btn-primary" disabled={!agentObjective.trim() || planAgentic.isPending} onClick={buildAgenticPlan}>
                    <I.bolt width={14} height={14} /> {planAgentic.isPending ? "Planning..." : "Build Plan"}
                  </button>
                </div>

                {/* Additional inputs inside Planner panel */}
                <div className="mt-3 flex flex-col gap-3">
                  <textarea
                    className="input textarea min-h-[80px]"
                    value={agentContext}
                    onChange={(e) => setAgentContext(e.target.value)}
                    placeholder="Enter additional cluster SRE context signals, policies, logs, or files..."
                  />

                  <div className="flex items-center gap-2 px-3 py-2 border rounded-xl bg-bg-card/50 border-line max-w-sm">
                    <input
                      type="checkbox"
                      id="allow_live"
                      checked={allowLiveExecution}
                      onChange={(e) => setAllowLiveExecution(e.target.checked)}
                      className="accent-(--sky) cursor-pointer"
                    />
                    <label htmlFor="allow_live" className="text-xs text-ink-muted cursor-pointer select-none">
                      Enable Live Mutating Execution (Kubectl, Sandbox)
                    </label>
                  </div>
                </div>

                {agentPlan && (
                  <div className="mt-3 grid grid-cols-1 lg:grid-cols-3 gap-3">
                    <PlanTile label="Workflow" value={agentPlan.workflow_id} />
                    <PlanTile label="Policy" value={agentPlan.critic_report.execution_policy} tone={agentPlan.hitl_required ? "warn" : "ok"} />
                    <PlanTile label="Tools" value={agentPlan.critic_report.required_tools.slice(0, 3).join(" · ")} />
                    <pre className="lg:col-span-3 max-h-[220px] overflow-auto rounded-2xl border p-3 text-[.72rem] leading-relaxed text-ink-muted" style={{ borderColor: "var(--border)" }}>
                      {JSON.stringify({ plan: agentPlan, execution: agentExecution }, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* TAB 4: Model Engine Controls */}
          {activeTab === "engine" && (
            <motion.div
              key="engine"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 xl:grid-cols-5 gap-4"
            >
              {/* Metrics strip */}
              <div className="xl:col-span-5 grid grid-cols-2 lg:grid-cols-5 gap-3">
                <Metric label="Model" value={status.data?.model_loaded ? "Online" : status.isLoading ? "Loading" : "Unavailable"} tone={status.data?.model_loaded ? "ok" : "warn"} />
                <Metric label="Memory" value={status.data ? `${Math.round(status.data.process_memory_mb)} MB` : "-"} />
                <Metric label="Threads" value={status.data ? String(status.data.n_threads) : "-"} />
                <Metric label="Accelerator" value={status.data?.accelerator ? status.data.accelerator.toUpperCase() : "-"} tone={status.data?.accelerator === "cuda" ? "ok" : undefined} />
                <Metric label="Knowledge" value={status.data ? String(status.data.knowledge_chunks) : "-"} />
              </div>

              {/* Slide parameters */}
              <section className="panel panel-b xl:col-span-2 flex flex-col gap-4">
                <div className="panel-kicker">Generation Parameters</div>
                <Slider label="Temperature" value={temperature} min={0} max={1} step={0.05} onChange={setTemperature} />
                <Slider label="Top-P" value={topP} min={0.1} max={1} step={0.05} onChange={setTopP} />
                <Slider label="Max tokens" value={maxTokens} min={64} max={2048} step={64} onChange={setMaxTokens} integer />
              </section>

              {/* LLM provider and overrides */}
              <section className="panel panel-b xl:col-span-3 flex flex-col gap-3">
                <div className="panel-kicker">LLM Swarm Router Overrides</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs">
                    <span className="mb-1 block text-ink-muted">Active Platform Provider:</span>
                    <select
                      className="input text-xs"
                      value={agentProvider}
                      onChange={(event) => {
                        setAgentProvider(event.target.value);
                        if (event.target.value === "groq") setAgentModelOverride("llama3-70b-8192");
                        else if (event.target.value === "cerebras") setAgentModelOverride("llama3.1-70b");
                        else if (event.target.value === "sambanova") setAgentModelOverride("Meta-Llama-3.1-70B-Instruct");
                        else if (event.target.value === "braincore") setAgentModelOverride("gemma2:2b");
                        else if (event.target.value === "openrouter") setAgentModelOverride("deepseek/deepseek-r1");
                        else setAgentModelOverride("");
                      }}
                    >
                      <option value="auto">Auto Select Platform</option>
                      <option value="braincore">Local BrainCore</option>
                      <option value="groq">Groq Inference Cloud</option>
                      <option value="cerebras">Cerebras Wafer-Scale</option>
                      <option value="sambanova">SambaNova SN40L</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                  </label>

                  <label className="block text-xs">
                    <span className="mb-1 block text-ink-muted">Active Overridden Model:</span>
                    {agentProvider !== "auto" ? (
                      <select
                        className="input text-xs"
                        value={agentModelOverride}
                        onChange={(e) => setAgentModelOverride(e.target.value)}
                      >
                        {agentProvider === "groq" && (
                          <>
                            <option value="llama3-70b-8192">Llama 3 70B (High Accuracy)</option>
                            <option value="llama3-8b-8192">Llama 3 8B (High Speed)</option>
                          </>
                        )}
                        {agentProvider === "cerebras" && (
                          <>
                            <option value="llama3.1-70b">Llama 3.1 70B (High Accuracy)</option>
                          </>
                        )}
                        {agentProvider === "sambanova" && (
                          <>
                            <option value="Meta-Llama-3.1-70B-Instruct">Llama 3.1 70B Instruct</option>
                          </>
                        )}
                        {agentProvider === "braincore" && (
                          <>
                            <option value="gemma2:2b">Gemma 2 2B (Local Default)</option>
                          </>
                        )}
                        {agentProvider === "openrouter" && (
                          <>
                            <option value="deepseek/deepseek-r1">DeepSeek R1 (Reasoning)</option>
                          </>
                        )}
                      </select>
                    ) : (
                      <input className="input text-xs" disabled value="Auto Platform Decided" />
                    )}
                  </label>
                </div>
              </section>

              {/* Ollama tags */}
              <section className="panel panel-b xl:col-span-3 flex flex-col gap-3">
                <div className="panel-kicker">Local Registry Sync</div>
                <div className="flex gap-2">
                  <input
                    className="input text-xs"
                    value={ollamaModel}
                    onChange={(event) => setOllamaModel(event.target.value)}
                    placeholder="gemma2:2b"
                    aria-label="Ollama import name"
                  />
                  <button className="btn btn-sm btn-primary" onClick={importFromOllama} disabled={importOllama.isPending}>
                    {importOllama.isPending ? "Syncing..." : "Sync Ollama Model"}
                  </button>
                </div>
                <div className="flex gap-2 items-center flex-wrap">
                  <button
                    className="btn btn-xs flex items-center gap-1"
                    onClick={runModelUpdate}
                    disabled={triggerModelUpdate.isPending}
                  >
                    <I.refresh width={10} height={10} /> Check Model Update
                  </button>
                  <span className="text-[10px] text-ink-muted">
                    Connectivity: {connectivity.data?.connected ? "Online (Proxy)" : "Offline (Air-Gapped)"}
                  </span>
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">Sync with local Ollama runtime over standard endpoints. Gemma 2B will automatically download if the registry matches empty tags.</p>
              </section>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="panel panel-fx panel-fx-particles panel-b">
      <div className="panel-kicker">{label}</div>
      <div className={`mt-2 font-display text-2xl font-bold ${tone === "ok" ? "text-accent-mint" : tone === "warn" ? "text-accent-amber" : "text-ink-hi"}`}>{value}</div>
    </motion.div>
  );
}

function Slider({ label, value, min, max, step, integer, onChange }: { label: string; value: number; min: number; max: number; step: number; integer?: boolean; onChange: (value: number) => void }) {
  const shown = integer ? String(value) : value.toFixed(2);
  return (
    <label className="block">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm text-ink-muted">{label}</span>
        <span className="font-mono text-xs text-accent-sky">{shown}</span>
      </div>
      <input
        aria-label={label}
        aria-valuetext={shown}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(integer ? Number.parseInt(event.target.value, 10) : Number.parseFloat(event.target.value))}
        className="w-full accent-(--sky)"
      />
    </label>
  );
}

function PlanTile({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return (
    <div className="rounded-2xl border bg-bg-glass px-3 py-2" style={{ borderColor: "var(--border)" }}>
      <div className="panel-kicker">{label}</div>
      <div className={`mt-1 truncate text-sm font-semibold ${tone === "ok" ? "text-accent-mint" : tone === "warn" ? "text-accent-amber" : "text-ink-hi"}`}>{value || "-"}</div>
    </div>
  );
}
