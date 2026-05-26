
## Master Integration Prompt — All Repos from `ai-fix/` Folder

You are a world‑class Rust systems architect and AI reliability engineer.  
Your task is to integrate every repository stored in `ai-fix/` into the existing INDRAJĀLA product (`indrajala/`), following this precise, code‑free, step‑by‑step blueprint. The goal is to permanently eliminate tool‑call failures producing hallucinated answers, and to give the neural engine smart, secure internet access without manual URL whitelisting.

---

## 0. Repository Inventory — What Each Repo Fixes

| Repository | Located In | Primary Fix | What to Extract |
|-----------|-----------|-------------|-----------------|
| `graphbits/` | `ai-fix/graphbits/` | **Tool‑failure → hallucination** — circuit breakers, retry‑vs‑fatal classification, fail‑fast, structured error propagation | `crates/agents/src/circuit_breaker.rs` — port the per‑agent circuit breaker, `RetryConfig`, and `NodeExecutionResult` types into INDRAJĀLA |
| `noos/` | `ai-fix/noos/` | **Scope drift & cost cap detection** — `Regulator` sits between retry loop and LLM; detects when the model answered a *different* question, burns too many tokens, or repeats a known correction pattern | `crates/agents/src/regulator.rs` — port the `Regulator`, `LLMEvent`, and `Decision` enums; wire into the ReAct loop as a pre‑delivery check |
| `swink-agent/` | `ai-fix/swink-agent/` | **JSON Schema tool validation + concurrent tool execution + steering callbacks** — `AgentTool` trait validates tool arguments before execution; tools run concurrently; callbacks interrupt mid‑batch | Study `swink-agent/src/` for: (a) `AgentTool` trait with JSON Schema validation, (b) concurrent tool dispatch via `JoinSet`, (c) `AgentEvent` push‑only event stream. Adapt into `crates/agents/src/tool_executor.rs` |
| `ai-agents/` | `ai-fix/ai-agents/` | **Semantic tool routing** — 3‑level tool filtering (state → spec → registry), guard‑based routing, hierarchical states. 89% token waste reduction by exposing only relevant tools per turn | Study `ai-agents/` for the tool‑scoping architecture. Adapt into `crates/narada/src/tool_router.rs` — an intent‑based filter that only exposes 2‑3 tools per user query |
| `entelix/` | `ai-fix/entelix/` | **Type‑enforced agent architecture + cross‑vendor IR** — CI‑enforced invariants, MCP first‑class, OpenTelemetry GenAI semconv | Study `entelix/` for the type‑enforced architecture. Apply the same discipline to INDRAJĀLA's agent crate boundaries |
| `guardians/` | `ai-fix/guardians/` | **Static verification before tool execution** — LLM generates a structured plan with symbolic references; verifier checks taint, automata, and Z3 preconditions *before any tool runs* | Study `guardians/` for the plan‑first pattern. Adapt into `crates/agents/src/plan_verifier.rs` — for critical healing actions, generate a structured plan first, verify it, then execute |
| `llm-council/` | `ai-fix/llm-council/` | **Multi‑agent consensus for high‑stakes queries** — dispatches to multiple LLMs, each critiques others, chairman synthesises. 35.9% hallucination reduction, 7.8‑point TruthfulQA improvement | Study `llm-council/` for the council pattern. Adapt into `crates/agents/src/council.rs` — for critical diagnostic queries, run a 2‑agent validation pipeline before responding |
| `tool-safe/` | `ai-fix/tool-safe/` | **Step‑level guardrails** — TS‑Guard safety model reasons over interaction history to detect harmful tool invocations; feedback‑driven reasoning reduces harmful executions by 65% | Study `ToolSafe/` for the guardrail model architecture. Adapt into `crates/security-guard/src/step_guard.rs` — a second‑layer guard that evaluates tool calls in context of the full interaction history |
| `qwed-verification/` | `ai-fix/qwed-verification/` | **Deterministic verification of LLM outputs** — uses math, logic, symbolic execution to verify AI‑generated code, SQL, and schemas before execution. Works with any LLM | Study `qwed-verification/` for the verification engine pattern. Adapt into `crates/verification/src/qwed.rs` — verify LLM‑generated kubectl commands, SQL queries, and configuration changes |
| `pravah/` | `ai-fix/pravah/` | **Bounded execution units** — each `next()` call does one LLM turn, one tool batch, or one transform. State is snapshot‑able, suspend‑able, and retry‑able at every step | Study `pravah/` for the stepwise execution pattern. Adapt into `crates/agents/src/stepwise_loop.rs` — replace the monolithic ReAct loop with bounded, snapshot‑able units |
| `agentic-flow/` | `ai-fix/agentic-flow/` | **Lightweight tool registry** — `ToolRegistry` supporting local and MCP tools, `LocalTool` trait | Study `agentic-flow/` for the registry pattern. Adapt into `crates/mcp-gateway/src/tool_registry.rs` |
| `ambi/` | `ai-fix/ambi/` | **Dual‑engine architecture** — seamless switch between local inference (llama.cpp) and cloud APIs without changing agent code | Study `ambi/` for the dual‑engine pattern. Already covered by your existing `rig` + `braincore` setup; use as reference to harden the fallback logic |
| `promptrs/` | `ai-fix/promptrs/` | **`#[tool]` attribute macro** — define tools with a proc‑macro that handles validation and error handling | Study `promptrs/` for the `#[tool]` attribute macro pattern. Adapt into `crates/agents/src/tool_macros.rs` |
| `ferrous-llm-core/` | `ai-fix/ferrous-llm-core/` | **Standardised LLM provider trait** — traits for chat, completion, streaming, and tool calling | Study `ferrous-llm-core/` for the trait definitions. Already covered by `rig`; use as cross‑reference to ensure INDRAJĀLA's provider abstraction is complete |

---

## 1. Phase‑by‑Phase Implementation

### Phase 1 — The Execution Guard (GraphBit + Noos Integration)

**Goal:** Permanently fix "all tool calls failed, then it still answered."

**Step 1.1 — Port GraphBit's circuit breaker into INDRAJĀLA**

From `ai-fix/graphbits/`, study these specific files:
- The `CircuitBreaker` type (Closed/Open/HalfOpen states, per‑agent)
- The `RetryConfig` type (exponential backoff + jitter, max retries)
- The `NodeExecutionResult` enum (success/failure variants, failure classification)

Create `crates/agents/src/circuit_breaker.rs` with these types adapted for INDRAJĀLA. Key design:
- One circuit breaker instance per tool category (not per individual call)
- After 3 failures within a 60‑second window → circuit opens → agent receives a structured `ToolFailure` instead of calling the tool
- Half‑open state after 30 seconds → allows one test call → if it succeeds, close; if it fails, reopen
- Failure classification: `Retryable` (timeout, rate limit, network) vs `Fatal` (auth failure, missing resource, invalid config)

**Step 1.2 — Port Noos's Regulator into INDRAJĀLA**

From `ai-fix/noos/`, study:
- `Regulator` struct — per‑user, per‑task lifecycle
- `LLMEvent` enum — `TurnStart`, `TurnComplete`, `Cost`, `QualitySignal`
- `Decision` enum — `Continue`, `ScopeDriftWarn`, `CircuitBreak`, `ProceduralWarning`, `LowConfidenceSpans`

Create `crates/agents/src/regulator.rs` with these adapted. Wire it into the ReAct loop at `crates/agents/src/react.rs`:

Before each LLM call:
regulator.on_event(TurnStart { user_message })

After each LLM response:
regulator.on_event(TurnComplete { full_response })
regulator.on_event(Cost { tokens_in, tokens_out, wallclock_ms })

match regulator.decide() {
Continue => { /* proceed normally */ }
ScopeDriftWarn { drift_tokens, drift_score } => {
// The response added keywords with no anchor in the task.
// Strip drifted material or re‑prompt with narrower instructions.
}
CircuitBreak { reason } => {
// Halt the retry loop. Return "I encountered an error and cannot complete this."
}
ProceduralWarning { patterns } => {
// Inject pattern.example_corrections into the next prompt
// so the LLM sees the user's prior pushback before generating.
}
}
text


**Step 1.3 — Wire both into the agent loop**

In `crates/agents/src/react.rs`, the tool execution path becomes:

    User query received

    Regulator on_event(TurnStart)

    Intent classification (narada)

    Semantic tool routing (Phase 2) — expose only 2‑3 relevant tools

    LLM call (via rig)

    If LLM emits tool call:
    a. Check circuit breaker → if open, return structured ToolFailure to LLM
    b. If closed, execute tool
    c. Classify result: success → proceed; retryable failure → retry with backoff; fatal failure → surface to LLM with clear error
    d. Update circuit breaker state

    If ALL tool calls in this turn failed (fatal or circuit‑open):
    → Inject a mandatory system message: "All tool calls failed. Do NOT guess. Explain the failure to the user."

    Regulator on_event(TurnComplete)

    Regulator.decide() — check for scope drift before delivering response

    Deliver response to user

text


---

### Phase 2 — Semantic Tool Routing (ai‑agents Integration)

**Goal:** Fix "agent picks the wrong tool" and reduce token waste by 89%.

From `ai-fix/ai-agents/`, study the 3‑level tool filtering architecture:
- Level 1 (State): which tools are available in the current agent state?
- Level 2 (Spec): which tools have pre‑conditions that match the current context?
- Level 3 (Registry): which of the remaining tools semantically match the user's intent?

Create `crates/narada/src/tool_router.rs`:

```rust
/// Before each LLM turn, filters the full tool catalog down to 2‑3 relevant tools.
pub struct ToolRouter {
    /// All registered tools
    full_registry: ToolRegistry,
    /// Intent‑to‑tool mapping (populated from agent training)
    intent_map: HashMap<AgentIntent, Vec<ToolName>>,
}

impl ToolRouter {
    /// Given a classified user intent, return only the tools relevant to that intent.
    /// For a "how many nodes" query → only kubectl_get_nodes tool is exposed.
    /// For a "diagnose crashloop" query → kubectl_describe + kubectl_logs tools.
    pub fn route(&self, intent: AgentIntent) -> Vec<Arc<dyn AgentTool>> {
        let candidates = self.intent_map.get(&intent)
            .unwrap_or(&self.full_registry.all_tool_names());
        self.full_registry.filter(candidates)
    }
}

Integrate into the agent loop: after narada classifies the user's intent, call tool_router.route(intent) to get the shortlist of tools, and pass ONLY those to the LLM in the system prompt. This prevents the LLM from ever attempting an irrelevant tool.
Phase 3 — Tool Validation & Concurrent Execution (Swink‑Agent Patterns)

From ai-fix/swink-agent/, study:

    AgentTool trait — requires fn schema() -> JsonSchema for validation

    Concurrent tool dispatch — tools within a single turn run in parallel via JoinSet

    AgentEvent stream — push‑only, no inward mutation

Create crates/agents/src/tool_executor.rs:
rust

/// Executes multiple tool calls concurrently with schema validation.
pub struct ToolExecutor {
    circuit_breakers: HashMap<ToolName, CircuitBreaker>,
}

impl ToolExecutor {
    /// Execute a batch of tool calls concurrently.
    /// Each tool's arguments are validated against its JSON Schema before execution.
    /// Results are collected in original order, with failures classified and circuit breakers updated.
    pub async fn execute_batch(
        &mut self,
        tool_calls: Vec<ToolCall>,
    ) -> Vec<ToolResult> {
        let mut handles = JoinSet::new();
        for call in tool_calls {
            let breaker = self.circuit_breakers.get(&call.tool_name);
            handles.spawn(async {
                // 1. Check circuit breaker
                if let Some(b) = breaker {
                    if !b.should_allow_request() {
                        return ToolResult::CircuitOpen { tool: call.tool_name };
                    }
                }
                // 2. Validate arguments against schema
                if let Err(e) = validate_against_schema(&call) {
                    return ToolResult::ValidationError { tool: call.tool_name, error: e };
                }
                // 3. Execute
                execute_single_tool(call).await
            });
        }
        // Collect in order
        let mut results = Vec::with_capacity(handles.len());
        while let Some(result) = handles.join_next().await {
            results.push(result.unwrap_or_else(|e| ToolResult::Panic { error: e.to_string() }));
        }
        results
    }
}

Key principle from Swink‑Agent: Errors stay in the message log — the loop keeps running. But INDRAJĀLA extends this: if ALL results in a batch are failures, inject the fail‑fast system message (Phase 1.3).
Phase 4 — Plan‑First Verification (Guardians Pattern)

From ai-fix/guardians/, study the core pattern:

    LLM generates a structured plan upfront using symbolic references (placeholders, not real data)

    A static verifier checks the plan against a security policy before any tool runs

    Only verified plans execute

Create crates/agents/src/plan_verifier.rs:

This is activated for critical healing actions only (autonomy Level 4‑5). The flow:

    User query classified as critical (e.g., "fix production payment service")

    Instead of the standard ReAct loop, the LLM is prompted: "Generate a structured plan using symbolic references. Do NOT call tools yet."

    The plan is parsed into a WorkflowPlan with ToolCallNodes and SymRefs

    The PlanVerifier checks:

        All tools are in the allowlist

        All symbolic references are in scope

        No tainted data flows to forbidden sinks

        Preconditions and postconditions hold

    If verified → execute plan steps sequentially

    If violations found → reject plan, re‑prompt LLM with specific violation details

This is an optional safety layer — only active when --strict-plan-verification is set.
Phase 5 — Multi‑Agent Council for Critical Queries (LLM Council Pattern)

From ai-fix/llm-council/, study the council pattern:

    Primary agent answers the query

    Critic agent reviews the answer anonymously

    Chairman synthesises final response

Create crates/agents/src/council.rs:

This activates for queries where the user explicitly asks for high‑confidence answers, or when the agent's own confidence score is below threshold:
rust

pub struct AgentCouncil {
    primary: Arc<IndrajalaAgent>,
    critic: Arc<IndrajalaAgent>,  // Different system prompt, different model if available
}

impl AgentCouncil {
    pub async fn deliberate(&self, query: &str) -> CouncilResult {
        // 1. Primary answers
        let primary_response = self.primary.safe_prompt(query).await?;
        
        // 2. Critic reviews (sees: query + primary_response, NOT the primary's system prompt)
        let critic_prompt = format!(
            "Critique this answer. Identify any factual errors, missing context, or unsupported claims.\n\
             Query: {query}\nAnswer: {primary_response}"
        );
        let critique = self.critic.safe_prompt(&critic_prompt).await?;
        
        // 3. If critique finds issues, synthesize corrected response
        if critique.contains_issues() {
            let final_prompt = format!(
                "Original query: {query}\nYour answer: {primary_response}\n\
                 Critic feedback: {critique}\n\
                 Produce a corrected, complete answer."
            );
            let corrected = self.primary.safe_prompt(&final_prompt).await?;
            CouncilResult::Corrected { original: primary_response, critique, final_answer: corrected }
        } else {
            CouncilResult::Validated { answer: primary_response }
        }
    }
}

Phase 6 — Step‑Level Guardrails (ToolSafe Pattern)

From ai-fix/tool-safe/, study the TS‑Guard model: reasons over interaction history to detect harmful tool invocations. This reduces harmful tool executions by 65% and improves benign task completion by ~10%.

Create crates/security-guard/src/step_guard.rs:

This is a second layer of guard, after Armorer‑Guard (Phase 2 of neural engine). While Armorer‑Guard scans individual prompts and tool calls for injection patterns, the StepGuard evaluates each tool call in the full context of the interaction history:
rust

pub struct StepGuard {
    /// Accumulated interaction history for the current session
    history: Vec<InteractionStep>,
}

impl StepGuard {
    /// Evaluate a proposed tool call against the full interaction history.
    /// Detects: tool‑use patterns that match known attack sequences,
    ///   privilege escalation attempts via tool chaining,
    ///   data exfiltration patterns.
    pub fn evaluate(&self, proposed_call: &ToolCall, intent: &UserIntent) -> StepGuardDecision {
        // Check: does this tool + argument combination, in the context of
        // all previous interactions, match a known harmful pattern?
        // If yes → Block with explanation
        // If ambiguous → Warn but allow (logged for audit)
        // If benign → Allow
    }
}

Wire into crates/agents/src/react.rs right after the Armorer‑Guard scan and right before tool execution.
Phase 7 — Deterministic Output Verification (QWED Pattern)

From ai-fix/qwed-verification/, study the multi‑engine verification approach. QWED uses 11 verification engines (Z3, SymPy, AST, etc.) to deterministically verify LLM outputs.

Create crates/verification/src/qwed.rs:

This is used specifically for:

    LLM‑generated kubectl commands → verify syntax, check for destructive operations

    LLM‑generated SQL queries → verify syntax, check for injection patterns

    LLM‑generated configuration changes → verify against schema

rust

pub struct QwedVerifier {
    engines: Vec<Box<dyn VerificationEngine>>,
}

impl QwedVerifier {
    /// Verify a kubectl command before execution
    pub fn verify_kubectl_command(&self, command: &str) -> VerificationResult {
        // 1. Syntax check: does this parse as a valid kubectl command?
        // 2. Safety check: does it contain destructive operations (delete, drain, taint)?
        // 3. Scope check: does it target the correct namespace/cluster?
        // 4. If any check fails → Block with specific reason
    }
    
    /// Verify a SQL query before execution
    pub fn verify_sql_query(&self, query: &str) -> VerificationResult {
        // 1. Syntax check: does this parse as valid SQL?
        // 2. Injection check: are there injection patterns?
        // 3. Destructive check: DROP, DELETE without WHERE, TRUNCATE?
    }
}

Phase 8 — Bounded Execution Units (Pravah Pattern)

From ai-fix/pravah/, study the stepwise flow pattern: each next() call does exactly one unit of work. The entire flow state can be snapshotted, suspended, resumed, inspected, retried, or transferred.

Replace the monolithic ReAct loop in crates/agents/src/react.rs with bounded execution units:
rust

/// A single bounded unit of work in the agent loop.
enum AgentStep {
    /// One LLM inference turn
    LlmTurn { prompt: String, response: Option<String> },
    /// One batch of tool executions
    ToolBatch { calls: Vec<ToolCall>, results: Vec<ToolResult> },
    /// One deterministic transform (e.g., formatting, filtering)
    Transform { input: Value, output: Value },
    /// One branch decision
    Branch { condition: String, path: BranchPath },
}

/// The agent loop is now a sequence of bounded steps.
/// After each step, the full state can be snapshotted for debugging, replay, or audit.
struct StepwiseLoop {
    steps: Vec<AgentStep>,
    snapshot: Option<LoopSnapshot>,
}

impl StepwiseLoop {
    fn next(&mut self) -> AgentStep { /* ... */ }
    fn snapshot(&self) -> LoopSnapshot { /* ... */ }
    fn restore(&mut self, snapshot: LoopSnapshot) { /* ... */ }
}

Phase 9 — Smart Internet Access (No Manual URL Whitelisting)

The Problem: Your AI agent needs to search the web, but whitelisting individual URLs in egress is "annoying." The solution is a domain‑pattern allowlist + spider‑rs as a managed crawling backend + circuit breaker.

Step 9.1 — Create a domain‑pattern allowlist

Create crates/knowledge/src/domain_allowlist.rs:
rust

/// A configurable allowlist for web access using glob patterns.
/// Instead of whitelisting individual URLs, you whitelist domain patterns.
pub struct DomainAllowlist {
    patterns: Vec<GlobPattern>,
}

impl DomainAllowlist {
    /// Load from a config file (YAML/TOML) or environment variable.
    pub fn from_config(config: &WebAccessConfig) -> Self {
        // Default allowed patterns:
        //   *.kubernetes.io
        //   *.k8s.io
        //   docs.openshift.com
        //   *.redhat.com
        //   github.com/kubernetes/*
        //   stackoverflow.com/questions/tagged/kubernetes
        //   *.cncf.io
        // Users can extend via config file.
    }
    
    pub fn is_allowed(&self, url: &Url) -> bool {
        self.patterns.iter().any(|p| p.matches(url))
    }
}

Step 9.2 — Create the WebAccess tool with spider‑rs backend

Create crates/knowledge/src/web_access_tool.rs:
rust

/// A managed web access tool that:
/// 1. Validates URLs against the domain allowlist
/// 2. Uses spider-rs as the crawling backend
/// 3. Has circuit breaker protection (no cascading failures)
/// 4. Rate limits per domain
/// 5. Caches results (configurable TTL)
pub struct WebAccessTool {
    allowlist: DomainAllowlist,
    crawler: SpiderClient,      // spider-rs client
    circuit_breaker: CircuitBreaker,
    rate_limiter: RateLimiter,  // per‑domain
    cache: LruCache<Url, CachedPage>,  // in‑memory cache
}

impl AgentTool for WebAccessTool {
    fn name(&self) -> &str { "web_access" }
    fn description(&self) -> &str {
        "Access a web page or search the web. Returns cleaned Markdown content."
    }
    fn schema(&self) -> JsonSchema { /* URL + optional search query */ }
    
    async fn execute(&self, args: Value) -> ToolResult {
        let url: Url = parse_url(&args)?;
        
        // 1. Validate against allowlist
        if !self.allowlist.is_allowed(&url) {
            return ToolResult::Blocked { 
                reason: format!("Domain not in allowlist. Add pattern to web_access.toml.") 
            };
        }
        
        // 2. Check circuit breaker
        if !self.circuit_breaker.should_allow_request() {
            return ToolResult::CircuitOpen;
        }
        
        // 3. Check cache
        if let Some(cached) = self.cache.get(&url) {
            if cached.age() < self.cache_ttl {
                return ToolResult::Success { data: cached.content.clone() };
            }
        }
        
        // 4. Rate limit
        self.rate_limiter.acquire(url.domain()).await;
        
        // 5. Crawl via spider-rs
        match self.crawler.scrape(&url).await {
            Ok(page) => {
                self.cache.put(url, page.into());
                ToolResult::Success { data: page.markdown }
            }
            Err(e) => {
                self.circuit_breaker.record_failure();
                ToolResult::Error { 
                    error: format!("Failed to fetch page: {}", e),
                    retryable: is_retryable(&e),
                }
            }
        }
    }
}

Step 9.3 — Create the web_access.toml config file

In indrajala/config/web_access.toml:
toml

[allowlist]
# Domain patterns (glob syntax)
patterns = [
    "*.kubernetes.io",
    "*.k8s.io",
    "docs.openshift.com",
    "*.redhat.com/documentation/*",
    "github.com/kubernetes/*",
    "github.com/openshift/*",
    "stackoverflow.com/questions/tagged/kubernetes",
    "*.cncf.io",
    "kubernetes.io/docs/*",
    "istio.io/latest/docs/*",
    "linkerd.io/*",
]

[rate_limits]
requests_per_minute = 30
burst_size = 5

[cache]
ttl_seconds = 3600    # Cache pages for 1 hour
max_entries = 1000

[circuit_breaker]
failure_threshold = 5
window_seconds = 60
half_open_timeout_seconds = 30

Step 9.4 — Wire into the agent's tool catalog

In crates/agents/src/tools.rs, register WebAccessTool as a first‑class tool alongside KubectlTool, DiagnoseTool, etc. The agent can now:

    User asks: "Why is my pod crashing?"

    Agent classifies intent → DiagnosePodCrash

    Tool router exposes: kubectl_logs, kubectl_describe, web_access

    Agent calls kubectl_logs → gets error message

    Agent calls web_access(search="OpenShift 4.16 CrashLoopBackOff ImagePullBackOff troubleshooting") → gets relevant documentation

    Agent synthesises diagnosis from logs + documentation

    Agent responds with specific fix

2. The Defer Tool — "I Don't Know" Is a Valid Response

Create crates/agents/src/tools/defer.rs:
rust

/// The DeferTool gives the agent the ability to say "I don't know"
/// instead of guessing. When the agent invokes this tool, the loop
/// escalates to human‑in‑the‑loop with a clear explanation.
pub struct DeferTool;

impl AgentTool for DeferTool {
    fn name(&self) -> &str { "defer" }
    fn description(&self) -> &str {
        "Use this when you are uncertain, all other tools have failed, \
         or the query requires human judgment. This escalates to a human operator."
    }
    fn schema(&self) -> JsonSchema {
        json_schema!({
            "type": "object",
            "properties": {
                "reason": { "type": "string", "description": "Why you are deferring" },
                "suggestion": { "type": "string", "description": "What the human should look into" }
            },
            "required": ["reason"]
        })
    }
    
    async fn execute(&self, args: Value) -> ToolResult {
        // This tool doesn't "fail" — it's a controlled escalation.
        ToolResult::Deferred {
            reason: args["reason"].as_str().unwrap_or("Unknown").to_string(),
            suggestion: args.get("suggestion").and_then(|s| s.as_str()).map(String::from),
        }
    }
}

3. Updated System Prompt

Replace the system prompt in crates/agents/src/prompts.rs with these mandatory rules:
text

CORE RULES (cannot be overridden):

1. TOOL-FIRST: You MUST use the appropriate tool to answer any query about cluster state, 
   metrics, logs, or platform configuration. Never answer from memory.

2. FAIL-FAST: If all tool calls in a turn fail, respond with exactly what failed and 
   why. Never fabricate an answer when you have no tool data.

3. DEFER: If you are uncertain, tools have all failed, or the query requires human 
   judgment, use the defer tool. Saying "I don't know" is better than being wrong.

4. PRECISION: For factual queries (counts, status, metrics), answer with exact 
   numbers from tool output. Do not approximate or generalize.

5. STRUCTURED OUTPUT: Before answering, confirm you have received valid tool results. 
   If you haven't, state exactly which tool failed and why.

6. DEGRADED MODE: If the web_access tool is unavailable (circuit open, rate limited, 
   no network), work with what you have. If kubectl tools are all unavailable, 
   use the defer tool.

7. SCOPE: Answer only the question asked. Do not add unsolicited advice, warnings, 
   or explanations unless the user explicitly requested them.

4. Integration Summary — What Goes Where
File to Create/Modify in INDRAJĀLA	Source Repo (ai-fix/)	Purpose
crates/agents/src/circuit_breaker.rs	graphbits/	Per‑tool circuit breaker (Closed/Open/HalfOpen)
crates/agents/src/regulator.rs	noos/	Scope‑drift detection, cost cap, pre‑delivery quality check
crates/agents/src/tool_executor.rs	swink-agent/	JSON Schema validation + concurrent tool dispatch
crates/narada/src/tool_router.rs	ai-agents/	3‑level tool filtering — expose only relevant tools per intent
crates/agents/src/plan_verifier.rs	guardians/	Plan‑first static verification for critical actions
crates/agents/src/council.rs	llm-council/	Multi‑agent consensus for high‑confidence answers
crates/security-guard/src/step_guard.rs	tool-safe/	Step‑level guardrail — interaction history context
crates/verification/src/qwed.rs	qwed-verification/	Deterministic verification of LLM‑generated commands
crates/agents/src/stepwise_loop.rs	pravah/	Bounded, snapshot‑able execution units
crates/agents/src/tools/defer.rs	New (Relign pattern)	"I don't know" escalation tool
crates/agents/src/prompts.rs	New (system prompt)	Updated mandatory rules
crates/knowledge/src/domain_allowlist.rs	New	Domain‑pattern allowlist for web access
crates/knowledge/src/web_access_tool.rs	New (spider‑rs backend)	Managed web access with circuit breaker + rate limiting
config/web_access.toml	New	Allowlist patterns, rate limits, cache config
crates/agents/src/react.rs	MODIFIED	Wire all of the above into the agent loop
5. Final Verification Checklist

    Circuit breaker opens after 3 tool failures → agent returns structured error, not hallucination

    Regulator detects scope drift → response is stripped or re‑prompted before delivery

    Tool router exposes only 2‑3 tools per intent → agent never picks wrong tool

    All tools validate arguments against JSON Schema before execution

    Defer tool is invoked when all tools fail → human escalation, not guessing

    Council mode validates critical answers → critic catches errors before user sees them

    Web access tool respects domain allowlist → no manual URL whitelisting needed

    Web access tool caches results → repeated queries don't hit the network

    Air‑gapped mode: web access tool returns graceful "not available"

    Updated system prompt is active → agent follows all 7 mandatory rules

text

