import { useState } from "react";
import { motion } from "framer-motion";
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
  const [agentObjective, setAgentObjective] = useState("Deploy nginx pod in web namespace and confirm it is running with no errors");
  const [agentProvider, setAgentProvider] = useState("auto");
  const [agentModelOverride, setAgentModelOverride] = useState("");
  const [allowLiveExecution, setAllowLiveExecution] = useState(true);

  const [temperature, setTemperature] = useState(0.7);
  const [topP, setTopP] = useState(0.95);
  const [maxTokens, setMaxTokens] = useState(512);
  const [ollamaModel, setOllamaModel] = useState("gemma2:2b");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [lastQuestion, setLastQuestion] = useState("");
  const [agentArtifact, setAgentArtifact] = useState("auto");
  const [agentEnvironment, setAgentEnvironment] = useState("production");
  const [agentContext, setAgentContext] = useState("");
  const [agentPlan, setAgentPlan] = useState<AgenticWorkflowResponse | null>(null);
  const [creatingApproval, setCreatingApproval] = useState(false);
  const [convertingPlan, setConvertingPlan] = useState(false);
  const [agentExecution, setAgentExecution] = useState<Record<string, unknown> | null>(null);


  const send = () => {
    const question = prompt.trim();
    if (!question || generate.isPending) return;
    setLastQuestion(question);
    generate.mutate({
      prompt: question,
      temperature,
      top_p: topP,
      max_tokens: maxTokens,
      use_rag: true,
      conversation_history: [],
    }, {
      onSuccess: (response) => {
        setAnswer(response.text);
        setPrompt("");
      },
      onError: (error) => push({ title: "BrainCore generation failed", body: error instanceof Error ? error.message : "Could not generate a response.", tone: "err" }),
    });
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
      allow_live_execution: false,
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
    if (!answer || !lastQuestion) return;
    if (positive) {
      push({ title: "Feedback recorded", tone: "ok" });
      return;
    }
    feedback.mutate({
      original_query: lastQuestion,
      ai_response: answer,
      correct_response: "Operator marked this response as unhelpful.",
    }, {
      onSuccess: () => push({ title: "Correction queued for fine-tuning", tone: "ok" }),
      onError: (error) => push({ title: "Feedback failed", body: error instanceof Error ? error.message : "Could not record feedback.", tone: "warn" }),
    });
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">BrainCore · control</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">AI Control Panel</h1>
          <p className="mt-1 text-ink-muted">Local model status, generation parameters, and NARADA response testing.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => status.refetch()}>
            <I.refresh width={14} height={14} /> Refresh
          </button>
          <button className="btn btn-sm" onClick={runModelUpdate} disabled={triggerModelUpdate.isPending} title={connectivity.data?.connected === false ? "Manual update only - no internet connection" : undefined}>
            <I.refresh width={14} height={14} /> {connectivity.data?.connected === false ? "Manual update only" : "Check model update"}
          </button>
          <button className="btn btn-sm btn-primary" onClick={runFineTune} disabled={triggerFineTune.isPending || fineTune.data?.running}>
            <I.bolt width={14} height={14} /> {fineTune.data?.running ? "Fine-tuning" : "Run fine-tune"}
          </button>
        </div>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3" aria-live="polite">
        <Metric label="Model" value={status.data?.model_loaded ? "Online" : status.isLoading ? "Loading" : "Unavailable"} tone={status.data?.model_loaded ? "ok" : "warn"} />
        <Metric label="Memory" value={status.data ? `${Math.round(status.data.process_memory_mb)} MB` : "-"} />
        <Metric label="Threads" value={status.data ? String(status.data.n_threads) : "-"} />
        <Metric label="Accelerator" value={status.data?.accelerator ? status.data.accelerator.toUpperCase() : "-"} tone={status.data?.accelerator === "cuda" ? "ok" : undefined} />
        <Metric label="Knowledge" value={status.data ? String(status.data.knowledge_chunks) : "-"} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <section className="panel panel-fx panel-fx-particles panel-b xl:col-span-2">
          <div className="panel-kicker">Generation parameters</div>
          <div className="mt-4 flex flex-col gap-5">
            <Slider label="Temperature" value={temperature} min={0} max={1} step={0.05} onChange={setTemperature} />
            <Slider label="Top-P" value={topP} min={0.1} max={1} step={0.05} onChange={setTopP} />
            <Slider label="Max tokens" value={maxTokens} min={64} max={2048} step={64} onChange={setMaxTokens} integer />
            <div className="rounded-2xl border px-3 py-2 text-xs text-ink-muted" style={{ borderColor: "var(--border)" }}>
              Context window: <span className="font-mono text-ink-hi">{status.data?.n_ctx ?? 4096}</span> tokens · Model: <span className="font-mono text-ink-hi">{status.data?.model_file ?? "auto-bootstrap"}</span>
              <br />
              Bootstrap: <span className="font-mono text-ink-hi">{status.data?.model_bootstrap?.status ?? "checking"}</span>
              {status.data?.model_bootstrap?.source ? <> · <span className="font-mono text-ink-hi">{status.data.model_bootstrap.source}</span></> : null}
            </div>
            <div className="rounded-2xl border px-3 py-3" style={{ borderColor: "var(--border)" }}>
              <label className="block">
                <span className="mb-1.5 block text-xs font-mono uppercase tracking-[.14em] text-ink-muted">Ollama model import</span>
                <input
                  className="input"
                  value={ollamaModel}
                  onChange={(event) => setOllamaModel(event.target.value)}
                  placeholder="gemma2:2b"
                  aria-label="Ollama model name to import"
                />
              </label>
              <button className="btn btn-sm mt-2" onClick={importFromOllama} disabled={importOllama.isPending}>
                <I.attach width={14} height={14} /> {importOllama.isPending ? "Importing" : "Import local Ollama GGUF"}
              </button>
              <p className="mt-2 text-xs text-ink-muted">
                BrainCore pulls from Ollama automatically when the service is reachable; otherwise it self-downloads Gemma 2B GGUF with Phi-3 mini fallback. Override the exact model here whenever your local registry uses a different tag.
              </p>
            </div>
          </div>
        </section>

        <section className="panel panel-fx panel-fx-aurora xl:col-span-3 flex flex-col min-h-[360px]">
          <div className="panel-h">
            <div>
              <div className="panel-kicker">Test NARADA</div>
              <div className="panel-title">Prompt BrainCore directly</div>
            </div>
            <span className={`chip ${status.data?.model_loaded ? "ok" : "warn"}`}>{status.data?.model_loaded ? "ready" : "loading"}</span>
          </div>
          <div className="panel-b flex-1 flex flex-col gap-3">
            <div className="min-h-[150px] flex-1 rounded-2xl border bg-bg-glass px-4 py-3 text-sm leading-relaxed text-ink overflow-auto" style={{ borderColor: "var(--border)" }} aria-live="polite">
              {generate.isPending ? (
                <div className="flex items-center gap-2 text-ink-muted"><I.oracle width={16} height={16} /> NARADA is thinking...</div>
              ) : answer ? (
                <p className="whitespace-pre-wrap">{answer}</p>
              ) : (
                <p className="text-ink-muted">Ask a Kubernetes infrastructure question to verify the local model path.</p>
              )}
            </div>
            {answer && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-muted">Response quality</span>
                <button className="btn btn-sm btn-ghost" onClick={() => rate(true)} aria-label="Mark response helpful">Helpful</button>
                <button className="btn btn-sm btn-ghost" onClick={() => rate(false)} aria-label="Submit correction for this response">Needs correction</button>
              </div>
            )}
            <div className="flex gap-2">
              <input className="input" value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} placeholder="Ask about cluster health, events, or runbooks..." />
              <button className="btn btn-primary" disabled={!prompt.trim() || generate.isPending || !status.data?.model_loaded} onClick={send} aria-label="Send prompt to BrainCore">
                <I.arrowRight width={16} height={16} />
              </button>
            </div>
          </div>
        </section>
      </div>

      <section className="panel panel-fx panel-fx-particles panel-b">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="panel-kicker">Agentic workflow</div>
            <h2 className="mt-1 font-display text-xl font-bold text-ink-hi">Planner + critic + approval gateway</h2>
          </div>
          <div className="flex items-center gap-2">
            {agentPlan && <button className="btn btn-sm" onClick={createApprovalFromPlan} disabled={creatingApproval}><I.shield width={14} height={14} /> {creatingApproval ? "Creating" : "Create approval"}</button>}
            {agentPlan && <button className="btn btn-sm btn-primary" onClick={convertPlanToExecution} disabled={convertingPlan}><I.bolt width={14} height={14} /> {convertingPlan ? "Preparing" : "Prepare execution"}</button>}
            <span className={`chip ${agentPlan?.hitl_required ? "warn" : "ok"}`}>{agentPlan ? (agentPlan.hitl_required ? "approval required" : "dry-run") : "ready"}</span>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[1fr_220px_220px_auto] gap-2">
          <input className="input" value={agentObjective} onChange={(event) => setAgentObjective(event.target.value)} aria-label="Agentic workflow objective" />
          <select className="input" value={agentArtifact} onChange={(event) => setAgentArtifact(event.target.value)} aria-label="Artifact type">
            <option value="auto">Auto</option>
            <option value="ansible">Ansible</option>
            <option value="terraform">Terraform</option>
            <option value="kubernetes_yaml">Kubernetes YAML</option>
            <option value="shell">Shell</option>
            <option value="report">Report</option>
          </select>
          <select className="input" value={agentEnvironment} onChange={(event) => setAgentEnvironment(event.target.value)} aria-label="Environment">
            <option value="production">Production</option>
            <option value="non-prod">Non-prod</option>
            <option value="development">Development</option>
          </select>
          <button className="btn btn-sm btn-primary" disabled={!agentObjective.trim() || planAgentic.isPending} onClick={buildAgenticPlan}>
            <I.bolt width={14} height={14} /> {planAgentic.isPending ? "Planning" : "Plan"}
          </button>
        </div>
        <textarea className="input textarea mt-2 min-h-[92px]" value={agentContext} onChange={(event) => setAgentContext(event.target.value)} placeholder="Optional cluster signal, policy document excerpt, or report finding context." />
        {agentPlan && (
          <div className="mt-3 grid grid-cols-1 lg:grid-cols-3 gap-3">
            <PlanTile label="Workflow" value={agentPlan.workflow_id} />
            <PlanTile label="Policy" value={agentPlan.critic_report.execution_policy} tone={agentPlan.hitl_required ? "warn" : "ok"} />
            <PlanTile label="Tools" value={agentPlan.critic_report.required_tools.slice(0, 3).join(" · ")} />
            {agentExecution && <PlanTile label="Execution" value={String(agentExecution.execution_target ?? agentExecution.id ?? "prepared")} tone="ok" />}
            <pre className="lg:col-span-3 max-h-[320px] overflow-auto rounded-2xl border p-3 text-[.72rem] leading-relaxed text-ink-muted" style={{ borderColor: "var(--border)" }}>
              {JSON.stringify({ plan: agentPlan, execution: agentExecution }, null, 2)}
            </pre>
          </div>
        )}
      </section>

      {/* Sovereign Autonomous Agent Workspace */}
      <section className="panel panel-fx panel-fx-particles panel-b mt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="panel-kicker">Sovereign agentic neural-engine</div>
            <h2 className="mt-1 font-display text-xl font-bold text-ink-hi">Autonomous Background Agent Workspace</h2>
            <p className="text-xs text-ink-muted mt-1">
              Breaks complex user goals into logical steps, dynamically executes sandbox script, fetch, and search tools, streams thoughts, and handles human-in-the-loop gates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {activeAgentSessionId && (
              <span className={`chip ${
                activeAgentDetail.data?.status === "paused_for_hitl" ? "warn" :
                activeAgentDetail.data?.status === "completed" ? "ok" : "accent"
              }`}>
                {activeAgentDetail.data?.status?.toUpperCase() ?? "INACTIVE"}
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[1fr_200px_200px_auto] gap-2">
          <input
            className="input text-sm"
            value={agentObjective}
            onChange={(event) => setAgentObjective(event.target.value)}
            placeholder="e.g. Deploy nginx pod in web namespace and confirm it is running with no errors..."
            aria-label="Agentic objective"
          />
          
          <select
            className="input text-sm"
            value={agentProvider}
            onChange={(event) => {
              setAgentProvider(event.target.value);
              // Set default optimal model for the platform
              if (event.target.value === "groq") setAgentModelOverride("llama3-70b-8192");
              else if (event.target.value === "cerebras") setAgentModelOverride("llama3.1-70b");
              else if (event.target.value === "sambanova") setAgentModelOverride("Meta-Llama-3.1-70B-Instruct");
              else if (event.target.value === "braincore") setAgentModelOverride("gemma2:2b");
              else if (event.target.value === "openrouter") setAgentModelOverride("deepseek/deepseek-r1");
              else setAgentModelOverride("");
            }}
            aria-label="Provider Selection"
          >
            <option value="auto">Auto Select Platform</option>
            <option value="braincore">Local BrainCore</option>
            <option value="groq">Groq Inference Cloud</option>
            <option value="cerebras">Cerebras Wafer-Scale</option>
            <option value="sambanova">SambaNova SN40L</option>
            <option value="openrouter">OpenRouter</option>
          </select>

          {agentProvider !== "auto" ? (
            <select
              className="input text-sm"
              value={agentModelOverride}
              onChange={(event) => setAgentModelOverride(event.target.value)}
              aria-label="Model Selection"
            >
              {agentProvider === "groq" && (
                <>
                  <option value="llama3-70b-8192">Llama 3 70B (High Accuracy)</option>
                  <option value="llama3-8b-8192">Llama 3 8B (High Speed)</option>
                  <option value="mixtral-8x7b-32768">Mixtral 8x7B (Complex Context)</option>
                  <option value="gemma2-9b-it">Gemma 2 9B (Precise)</option>
                </>
              )}
              {agentProvider === "cerebras" && (
                <>
                  <option value="llama3.1-70b">Llama 3.1 70B (High Accuracy)</option>
                  <option value="llama3.1-8b">Llama 3.1 8B (Sub-second Latency)</option>
                </>
              )}
              {agentProvider === "sambanova" && (
                <>
                  <option value="Meta-Llama-3.1-70B-Instruct">Llama 3.1 70B Instruct (Ultimate Performance)</option>
                  <option value="Meta-Llama-3.1-8B-Instruct">Llama 3.1 8B Instruct (High Speed)</option>
                  <option value="Meta-Llama-3-70B-Instruct">Llama 3 70B Instruct</option>
                  <option value="Meta-Llama-3-8B-Instruct">Llama 3 8B Instruct</option>
                </>
              )}
              {agentProvider === "braincore" && (
                <>
                  <option value="gemma2:2b">Gemma 2 2B (Local Default)</option>
                  <option value="qwen2.5-coder:7b">Qwen 2.5 Coder 7B (Local Code Spec)</option>
                </>
              )}
              {agentProvider === "openrouter" && (
                <>
                  <option value="deepseek/deepseek-r1">DeepSeek R1 (Reasoning)</option>
                  <option value="arcee-ai/trinity-large-thinking">Arcee Trinity Large Thinking</option>
                  <option value="thudm/glm-4-5-air:free">GLM 4.5 Air (Free)</option>
                </>
              )}
            </select>
          ) : (
            <input
              className="input text-sm"
              disabled
              value="Sovereign Auto Model Selection"
              aria-label="Model selection"
            />
          )}

          <button
            className="btn btn-sm btn-primary"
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
                  push({ title: "Autonomous Agent Spawned", body: `Session ID: ${res.session_id}`, tone: "ok" });
                },
                onError: (error) => {
                  push({ title: "Failed to Launch Agent", body: error instanceof Error ? error.message : "Error", tone: "err" });
                }
              });
            }}
          >
            <I.bolt width={14} height={14} /> {startAgent.isPending ? "Spawning..." : "Launch Run"}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <textarea
            className="input textarea flex-1 min-h-[64px]"
            value={agentContext}
            onChange={(event) => setAgentContext(event.target.value)}
            placeholder="Optional cluster context signals, policies, logs, or operational instructions."
          />
          <div className="flex items-center gap-2 px-3 py-2 border rounded-xl bg-bg-card/50" style={{ borderColor: "var(--border)" }}>
            <input
              type="checkbox"
              id="allow_live"
              checked={allowLiveExecution}
              onChange={(e) => setAllowLiveExecution(e.target.checked)}
              className="accent-[var(--sky)] cursor-pointer"
            />
            <label htmlFor="allow_live" className="text-xs text-ink-muted cursor-pointer select-none">
              Allow Live Tool Mutating Execution (Kubectl, Sandbox)
            </label>
          </div>
        </div>

        {/* Real-time Streams and Steps */}
        {activeAgentDetail.data && (
          <div className="mt-4 border rounded-2xl p-4 bg-bg-glass" style={{ borderColor: "var(--border)" }}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs font-mono uppercase tracking-wider text-ink-muted flex items-center gap-2">
                Active Session: <span className="text-accent-sky font-bold font-mono">{activeAgentSessionId}</span>
                {activeAgentDetail.data.status === "running" && (
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-sky opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-sky"></span>
                  </span>
                )}
              </span>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => {
                  setActiveAgentSessionId(null);
                }}
              >
                Close View
              </button>
            </div>

            {/* List planned steps */}
            {activeAgentDetail.data.steps && activeAgentDetail.data.steps.length > 0 && (
              <div className="mb-4">
                <span className="text-[.68rem] font-mono text-ink-muted uppercase block mb-2 tracking-wider">Planned Action Steps:</span>
                <div className="flex flex-wrap gap-2">
                  {activeAgentDetail.data.steps.map((st, i) => {
                    const isActive = i === activeAgentDetail.data.current_step;
                    const isCompleted = i < activeAgentDetail.data.current_step;
                    return (
                      <span
                        key={i}
                        className={`text-xs px-3 py-1 rounded-full border transition-all duration-300 ${
                          isActive ? "border-accent-sky text-accent-sky bg-accent-sky/10 font-semibold shadow-[0_0_8px_rgba(56,189,248,0.2)] animate-pulse" :
                          isCompleted ? "border-accent-mint text-accent-mint bg-accent-mint/10" :
                          "border-ink-muted/30 text-ink-muted bg-black/10"
                        }`}
                      >
                        Step {i + 1}: {st}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live events / CoT messages timeline */}
            <div className="max-h-[350px] overflow-auto flex flex-col gap-3 pr-2 mb-4 scrollbar-thin">
              {activeAgentDetail.data.events.map((ev, i) => {
                if (ev.type === "plan") {
                  return (
                    <div key={i} className="text-xs bg-bg-card p-3 rounded-xl border border-border">
                      <span className="text-accent-sky font-bold block mb-1">📋 Autonomous Plan Formulated</span>
                      <p className="text-ink-muted italic">"{ev.content.thoughts}"</p>
                    </div>
                  );
                }
                if (ev.type === "thought") {
                  return (
                    <div key={i} className="text-xs bg-bg-card/50 p-3 rounded-xl border border-dashed border-border">
                      <span className="text-accent-amber font-mono font-bold block mb-1">💭 CoT Verbalized Thought</span>
                      <p className="text-ink font-mono italic leading-relaxed">"{ev.content}"</p>
                    </div>
                  );
                }
                if (ev.type === "tool_call") {
                  return (
                    <div key={i} className="text-xs bg-bg-card p-3 rounded-xl border border-border">
                      <span className="text-accent-sky font-bold block mb-1">⚙️ Invoking Tool: {ev.content.tool}</span>
                      <pre className="mt-1 bg-black/30 p-2 rounded text-[0.7rem] overflow-auto font-mono text-emerald-400">
                        {JSON.stringify(ev.content.arguments, null, 2)}
                      </pre>
                    </div>
                  );
                }
                if (ev.type === "tool_result") {
                  return (
                    <div key={i} className="text-xs bg-bg-card p-3 rounded-xl border border-border">
                      <span className="text-accent-mint font-bold block mb-1">📥 Capture Tool Result</span>
                      <pre className="mt-1 bg-black/40 p-2 rounded text-[0.7rem] max-h-[150px] overflow-auto font-mono text-zinc-300">
                        {ev.content.result}
                      </pre>
                    </div>
                  );
                }
                if (ev.type === "reflection") {
                  const success = ev.content.success;
                  return (
                    <div
                      key={i}
                      className={`text-xs p-3 rounded-xl border ${
                        success ? "bg-accent-mint/5 border-accent-mint/30" : "bg-accent-amber/5 border-accent-amber/30"
                      }`}
                    >
                      <span className={`font-bold block mb-1 ${success ? "text-accent-mint" : "text-accent-amber"}`}>
                        {success ? "✅ Step Self-Reflection (Success)" : "🔄 Step Self-Reflection (Correction / Retry Needed)"}
                      </span>
                      <p className="text-ink-muted">Thoughts: {ev.content.thoughts}</p>
                      {ev.content.correction_plan && (
                        <p className="mt-1 text-accent-amber font-mono font-semibold">Plan: {ev.content.correction_plan}</p>
                      )}
                    </div>
                  );
                }
                if (ev.type === "ask_user") {
                  return (
                    <div key={i} className="text-xs bg-accent-amber/10 p-3 rounded-xl border border-accent-amber/30 animate-pulse">
                      <span className="text-accent-amber font-bold block mb-1">⚠️ Human-In-The-Loop Approval Gate</span>
                      <p className="text-ink-hi font-semibold">"{ev.content.question}"</p>
                    </div>
                  );
                }
                return null;
              })}
            </div>

            {/* Human in the loop pause interaction panel */}
            {activeAgentDetail.data.status === "paused_for_hitl" && (
              <div className="bg-accent-amber/10 border border-accent-amber/30 rounded-xl p-3 mb-4 flex flex-col gap-2">
                <span className="text-xs font-semibold text-accent-amber block">
                  Action Required: Provide validation response to resume autonomous run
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
                        sessionId: activeAgentSessionId!,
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
                    Confirm & Apply
                  </button>
                </div>
              </div>
            )}

            {/* Final Report Synthesis */}
            {activeAgentDetail.data.final_report && (
              <div className="mt-4 border-t pt-4 border-border">
                <span className="text-sm font-bold text-accent-sky block mb-2">🏆 Final Compiled Report</span>
                <div className="bg-bg-glass p-4 rounded-xl border border-border text-sm leading-relaxed overflow-auto max-h-[300px] prose prose-invert font-sans">
                  <pre className="whitespace-pre-wrap text-zinc-100 font-sans">{activeAgentDetail.data.final_report}</pre>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Historic Sessions Select List */}
        {agentSessions.data && agentSessions.data.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-ink-muted">Run History:</span>
            {agentSessions.data.slice(-5).reverse().map((sess) => (
              <button
                key={sess.session_id}
                type="button"
                onClick={() => {
                  setActiveAgentSessionId(sess.session_id);
                  activeAgentDetail.refetch();
                }}
                className={`text-xs px-2.5 py-1 rounded-lg border ${
                  sess.session_id === activeAgentSessionId ? "border-accent-sky bg-accent-sky/10 text-accent-sky font-semibold" :
                  "border-border bg-bg-glass text-ink-muted hover:text-ink-hi transition-colors"
                }`}
              >
                {sess.session_id} ({sess.status})
              </button>
            ))}
          </div>
        )}
      </section>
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
        className="w-full accent-[var(--sky)]"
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
