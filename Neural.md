# INDRAJĀLA — Neural Engine Master Integration Plan  
## Zero‑Gap, Step‑by‑Step, All Repos from `neural-repo/` Folder

You are a world‑class Rust systems architect and full‑stack AI engineer.  
Your task is to integrate every repository stored in `neural-repo/` into the existing INDRAJĀLA product (`indrajala/`), following this precise, code‑free, step‑by‑step blueprint.  
The goal is a fully autonomous, self‑improving, quantum‑resistant, air‑gapped infrastructure neural engine that replaces operations teams entirely.

**Core Rules**
- **No code in this document** — only precise instructions, file paths, crate names, and design decisions.
- **Never** expose external branding inside INDRAJĀLA; all integrated logic becomes INDRAJĀLA‑native.
- **Python / TypeScript repos** → re‑implement the core algorithms in Rust; do not call them as subprocesses.
- **7‑layer security model** must be strengthened by each integration.
- **Air‑gapped first** — all inference defaults to local `braincore` (GGUF via Burn); cloud is optional.
- **Final binary** must compile as a single static executable (~18–22 MB).

---

## 0. Repository Inventory & Usage Overview

All source repositories are under `neural-repo/`. Below is the complete list, grouped by role, and what you will do with each one.

| Repository | Role | Integration Action |
|-----------|------|-------------------|
| `rig/` | LLM abstraction library | Use as a Rust crate dependency (`rig-core`). Create a unified provider layer inside `crates/agents`. |
| `armorer-guard/` | Pre‑execution security scanner | Use as a crate dependency (`armorer-guard`). Build a security guard wrapper in `crates/security-guard`. |
| `mem0/` | Agent memory (Python) | Study architecture; use the Rust implementation `mem0-rust` crate. Build `crates/memory`. |
| `graphiti/` | Temporal knowledge graph (Python) | Study architecture; port core graph model to Rust in `crates/knowledge-graph`. |
| `agentgateway/` | MCP/A2A governance proxy | Deploy as a sidecar or embed its core logic into `crates/mcp-gateway`. |
| `chaos-eater/` | LLM‑driven chaos engineering (Python) | Study the four‑phase CE cycle; port to Rust in `crates/chaos-engine`. |
| `krkn/` | K8s chaos injection (Python) | Study the fault‑injection patterns; implement equivalent in `crates/chaos-engine` using `kube-rs`. |
| `mcpvals/` | MCP server validation (TypeScript) | Study evaluation framework; port to Rust in `crates/mcp-validator`. |
| `ai-model-directory-router-rs/` | 7000+ model router with cost/fallback | Use as a crate dependency. Replace the core of `crates/model-router`. |
| `bollard/` | Async Docker API client | Use as a crate dependency. Build `crates/docker-executor` for sandboxed tool execution. |
| `proptest-stateful/` | Stateful property testing | Use as a dev‑dependency. Add state‑transition tests for the agent loop. |
| `llm-mcts/` | Monte Carlo Tree Search planning (Python) | Study the MCTS + LLM architecture; implement concepts in `crates/agents` (Phase 11). |
| `nanoda_lib/` | Lean 4 type checker in Rust | Optional – use only if formal verification of agent reasoning is needed (Phase 12). |
| `qdrant-rust-client/` | High‑scale vector search client | Optional – use only if `leann-core` hits performance limits; otherwise keep as fallback. |

---

## Phase 0 – Workspace Preparation & New Crate Scaffolding

1. Inside `indrajala/`, create the following new crate directories:
   - `crates/memory`
   - `crates/knowledge-graph`
   - `crates/security-guard`
   - `crates/docker-executor`
   - `crates/chaos-engine`
   - `crates/mcp-validator`
2. Add all new crates to the workspace `Cargo.toml` members list.
3. Initialize each crate’s `Cargo.toml` with the minimal dependencies listed below (add others later as needed).
   - `crates/memory`: `tokio`, `serde`, `serde_json`, `heed`, `surrealdb`, `mem0-rust` (crates.io), `tracing`, `thiserror`.
   - `crates/knowledge-graph`: `tokio`, `serde`, `serde_json`, `surrealdb`, `leann-core` (path to existing `crates/rag`), `chrono`, `tracing`, `thiserror`.
   - `crates/security-guard`: `armorer-guard` (crates.io), `tokio`, `tracing`, `thiserror`.
   - `crates/docker-executor`: `bollard`, `tokio`, `tokio-stream`, `futures-util`, `tracing`, `thiserror`.
   - `crates/chaos-engine`: `tokio`, `kube`, `k8s-openapi`, `serde`, `serde_json`, `serde_yaml`, `chrono`, `uuid`, `tracing`, `thiserror`.
   - `crates/mcp-validator`: `rmcp` (already present), `tokio`, `serde`, `serde_json`, `tracing`, `thiserror`.
4. In `crates/agents/Cargo.toml`, add `rig-core` (crates.io) as a dependency.
5. In `crates/model-router/Cargo.toml`, add `ai-model-directory-router` (crates.io) as a dependency.
6. In `crates/security/Cargo.toml`, add `indrajala-security-guard` as a path dependency.
7. Run `cargo check` to ensure the workspace compiles with the new empty crates.

---

## Phase 1 — Unified LLM Abstraction Layer (`rig` from `neural-repo/rig/`)

**Goal:** Replace all bare `reqwest` LLM calls with a single, type‑safe provider interface.

1. **Study** `neural-repo/rig/` to understand how it abstracts providers, tools, and MCP.
2. **In `crates/agents/src/rig_provider.rs`**:
   - Build a `ProviderRegistry` struct that holds optional clients for every supported provider (OpenAI, Anthropic, Groq, OpenRouter, Cerebras, SambaNova, and a local Ollama client for GGUF).
   - Implement `ProviderRegistry::from_config()` that reads environment variables and a config struct. Cloud providers are only created if an API key exists **and** a network connectivity check passes.
   - The local provider is **always** created (air‑gapped safe).
3. **In `crates/agents/src/unified_agent.rs`**:
   - Build an `IndrajalaAgent` that wraps Rig’s `Agent` with INDRAJĀLA’s security guard, memory, and knowledge graph.
   - Implement a `safe_prompt()` method that: scans the input via the guard, injects relevant memories from `crates/memory`, executes via Rig, scans the output, and stores the interaction in memory.
4. **Migrate** all existing LLM call sites in `crates/oracle`, `crates/narada`, and `crates/agents` to use `IndrajalaAgent::safe_prompt()`. Remove all direct `reqwest` calls to LLM APIs.
5. **Verify** that streaming responses (SSE) still work via Rig’s streaming API.

---

## Phase 2 — Pre‑Execution Security Firewall (`armorer-guard` from `neural-repo/armorer-guard/`)

**Goal:** Add a < 0.05 ms security scan before every tool execution, prompt, and output.

1. **In `crates/security-guard/src/lib.rs`**:
   - Create an `IndrajalaGuard` struct that owns an `armorer_guard::Scanner` and a reference to the OPA policy engine (from `crates/security`).
   - Implement `scan_tool_call(tool_name, tool_args, agent_id)` that: runs the Armorer‑Guard scanner, evaluates an OPA policy for `tool_execution`, and returns a `GuardDecision` (Allow, Block, or Sanitize).
   - Implement `scan_prompt(prompt)` and `scan_output(output)` similarly.
2. **In `crates/agents/src/react.rs`**:
   - Insert guard calls at these interception points:
     - **Before** user prompt is sent to the LLM.
     - **Before** any tool is executed.
     - **After** the LLM response is received, before it is written to memory or returned to the user.
   - On a `Block` decision, reject the action, log it, and notify the operator via the notification system.
   - On `Sanitize`, use the sanitized version instead of the original.
3. **Test** with known prompt injection strings and verify that the guard blocks them and that the agent loop continues safely.

---

## Phase 3 — Persistent Agent Memory (`mem0` from `neural-repo/mem0/`, using `mem0-rust` crate)

**Goal:** Enable agents to remember interactions across sessions, both episodic facts and user preferences.

1. **Study** the architecture of `neural-repo/mem0/` to understand the memory abstraction (add, search, update, get_all).
2. **In `crates/memory/src/lib.rs`**:
   - Create an `IndrajalaMemory` struct that wraps the `mem0-rust` crate.
   - Configure it with an embedded vector store (pointing to `leann-core` from `crates/rag`) and the local LLM for memory extraction.
   - Implement methods: `add(user_query, agent_response)`, `search(query, limit)`, `update(memory_id, new_fact)`, `get_session_memories()`.
   - Also cache recent memories in the existing `heed` LMDB for sub‑millisecond retrieval.
3. **Wire** `IndrajalaMemory` into the agent loop in `crates/agents/src/react.rs`:
   - Before each LLM call, search for relevant memories and inject them into the system prompt.
   - After each LLM response, store the interaction via `memory.add()`.
4. **Test** by asking the agent a question, restarting the agent, and asking a follow‑up that requires the memory. Verify correct recall.

---

## Phase 4 — Temporal Knowledge Graph (`graphiti` from `neural-repo/graphiti/`)

**Goal:** Build a time‑aware graph that tracks how every entity in the connected platforms changes over time, with full provenance.

1. **Study** `neural-repo/graphiti/` to understand the three‑layer model: Entity Nodes, Fact Edges (with temporal validity), and Episodes (raw provenance).
2. **In `crates/knowledge-graph/src/lib.rs`**:
   - Implement the `EntityNode`, `FactEdge`, and `Episode` structs as described in the blueprint.
   - Implement `TemporalGraph` with methods:
     - `ingest_event(event: &InfraEvent)` – updates nodes and edges based on platform events, expiring old facts.
     - `query_at_time(node_id, timestamp)` – returns entities related to a node at a specific past time.
     - `query_changes(entity_id)` – returns a timeline of changes for an entity.
   - Store the graph in SurrealDB (or `heed` LMDB for hot edges).
3. **Connect** `crates/state-observer` to the knowledge graph: after every Kubernetes informer event is converted to UIL, call `knowledge_graph.ingest_event()`.
4. **Expose** graph queries as tools for the ReAct agent: `temporal_query_tool` and `change_history_tool`.

---

## Phase 5 — Agent Governance & MCP Centralization (`agentgateway` from `neural-repo/agentgateway/`)

1. **Study** `neural-repo/agentgateway/` to understand its RBAC, multi‑tenancy, and observability features.
2. **Decide on deployment mode**: either run `agentgateway` as a standalone sidecar process, or embed its routing logic directly into `crates/mcp-gateway`.
3. **In `crates/mcp-gateway/src/lib.rs`**:
   - Add configuration for connecting to the agent gateway (if sidecar) or integrate its policy evaluation directly.
   - Route all MCP tool‑call requests through the gateway’s policy engine so that every tool execution is checked against the current OPA policies.
   - Use the gateway’s RBAC to restrict which agents can call which tools (e.g., only the healing agent can call `apply_fix`).
4. **Test** by registering tools with different permission levels and verifying that unauthorized calls are blocked.

---

## Phase 6 — AI‑Driven Chaos Engineering (`chaos-eater` + `krkn` from `neural-repo/`)

**Goal:** Implement a fully autonomous chaos engineering loop that designs, executes, and learns from experiments.

1. **Study** `neural-repo/chaos-eater/` to understand the four‑phase cycle: Hypothesis → Experiment → Analysis → Improvement.
2. **In `crates/chaos-engine/src/lib.rs`**:
   - Port each phase as a separate agent struct (or set of functions) that uses the local LLM for reasoning.
   - **Hypothesis Agent**: takes cluster manifests and state, produces a set of “If… then… because…” hypotheses.
   - **Experiment Agent**: designs a safe chaos experiment, calculates blast radius, and executes it via `kube-rs` (injecting pod kills, network delays, etc.). Study `krkn` for the actual fault injection patterns and re‑implement them in Rust.
   - **Analysis Agent**: compares experiment results against the hypothesis and identifies unexpected behaviors.
   - **Improvement Agent**: generates concrete remediation recommendations (e.g., add PodDisruptionBudget, increase replicas).
3. **Safety gate**: for experiments with risk level ≥ High, require human approval via the existing Human‑in‑the‑Loop panel.
4. **Integrate** with `crates/resilience`: add a function `run_chaos_cycle(platform_id)` that executes the full loop and returns a `ChaosReport`.
5. **Test** on a test cluster; verify that no production changes occur and that the report contains actionable recommendations.

---

## Phase 7 — Intelligent Model Routing (`ai-model-directory-router-rs` from `neural-repo/`)

1. **Replace** the core of `crates/model-router/src/lib.rs` with a new implementation that uses the `ai-model-directory-router` crate.
2. **Embed** the bundled model database (the `all.min.json` file) as an embedded asset in INDRAJĀLA’s binary.
3. **Implement**:
   - `route(request)` – selects the best model based on availability (connected vs. air‑gapped), cost, latency, and required context window.
   - `fallback_chain(primary_model)` – returns an ordered list of fallback models if the primary fails.
   - `context_fit(model_id, prompt_tokens, max_output)` – checks if a prompt fits in the model’s context window.
4. **Wire** the router into `IndrajalaAgent` so that every `safe_prompt()` call automatically selects the optimal model.

---

## Phase 8 — Docker‑Based Sandbox Execution (`bollard` from `neural-repo/bollard/`)

1. **In `crates/docker-executor/src/lib.rs`**:
   - Create a `DockerSandbox` struct that connects to the local Docker daemon via `bollard`.
   - Implement `execute(command, timeout_secs)` that:
     - Creates a container with strict security constraints (memory limit, no network, read‑only rootfs, `no-new-privileges`).
     - Starts the container, waits for completion with the given timeout, collects logs, and removes the container.
   - Ensure the sandbox image (`indrajala-sandbox:latest`) is pre‑built and available.
2. **Register** the Docker sandbox as an alternative tool execution backend in `crates/sandbox`. The agent can choose between microsandbox, Firecracker, or Docker based on risk level.

---

## Phase 9 — MCP Validation Pipeline (`mcpvals` from `neural-repo/mcpvals/`)

1. **In `crates/mcp-validator/src/lib.rs`**:
   - Build a `McpValidator` that tests any MCP server for:
     - Tool response correctness, latency, and conformance to the spec.
     - Resource availability and content.
     - Security properties (OAuth 2.1, PKCE, rate limiting).
     - Optional LLM‑based evaluation for reasoning quality.
2. **Integrate** into the MCP gateway startup: before accepting connections, validate all registered MCP servers. If `strict_validation` is enabled, refuse to start if any server fails.
3. **Add** a scheduled task (via `turnkeeper`) that periodically re‑validates all connected MCP servers and alerts if scores degrade.

---

## Phase 10 — Stateful Property Testing (`proptest-stateful` from `neural-repo/proptest-stateful/`)

1. **Add** `proptest-stateful` as a dev‑dependency to `crates/agents/Cargo.toml`.
2. **In `crates/agents/tests/stateful_properties.rs`**:
   - Model the ReAct agent’s state transitions as a state machine: step count, last action, tools called, context size, memory count.
   - Define pre‑ and post‑conditions for each action (e.g., cannot call the same tool more than 3 times; context never exceeds `MAX_CONTEXT_CHARS`; tool calls always produce results).
   - Use the proptest‑stateful framework to generate random sequences of agent actions and verify the invariants hold.
3. **Run** these tests in CI and on every commit.

---

## Phase 11 — Advanced Planning with Monte Carlo Tree Search (`llm-mcts` from `neural-repo/llm-mcts/`)

1. **Study** `neural-repo/llm-mcts/` to understand how MCTS is combined with LLMs as world models.
2. **If** complex multi‑step remediation plans are needed, implement a simplified MCTS planner in `crates/agents/src/planner/mcts.rs`.
3. **The MCTS planner** will use the local LLM to simulate the outcomes of different tool‑use sequences and select the plan with the highest expected safety/reliability score.

---

## Phase 12 — Formal Verification *(Optional, uses `nanoda_lib` from `neural-repo/nanoda_lib/`)*

1. **If** formal verification of agent reasoning is desired, integrate `nanoda_lib` from `neural-repo/nanoda_lib/`.
2. **Use** it to verify critical invariants in the agent’s planning output (e.g., that a proposed Kubernetes patch does not violate a `PodDisruptionBudget`).

---

## Phase 13 — Optional High‑Scale Vector Search (`qdrant-rust-client` from `neural-repo/`)

1. **Keep** `qdrant-rust-client` as a fallback. If `leann-core` reaches performance limits, add a feature flag to switch to Qdrant for vector search.
2. **Implement** a `VectorStore` trait in `crates/rag` with two backends: `LeannStore` (default) and `QdrantStore` (optional, requires Qdrant server).

---

## Phase 14 — Integration Testing & Final Audit

1. **End‑to‑End Test**: Simulate a pod crash. The agent must detect it, diagnose using domain agents and the knowledge graph, retrieve relevant memories, generate a fix, test it in the Docker sandbox, and request approval.
2. **Air‑Gap Test**: Disconnect all networks; confirm that the agent still works using local LLM, local memory, and local knowledge graph, with all cloud‑only tools returning graceful errors.
3. **Security Test**: Verify that:
   - Prompt injection is blocked and logged.
   - Credential leaks in outputs are sanitized.
   - Tool calls are checked against OPA policies.
   - The self‑destruct sequence still works with the new guard integration.
4. **Performance Benchmarks**: Ensure guard scan < 0.05 ms, memory search < 5 ms (10k items), model router lookup < 1 ms, knowledge graph ingest < 2 ms.
5. **Chaos Cycle Test**: Run a full autonomous chaos cycle on a test cluster and verify no production impact, all recommendations are sensible.

---

## Summary of Expert Suggestions

- **Layered Context Budget System**: Keep the existing three‑tier context management; the new memory and knowledge graph must not increase context usage beyond the budget.
- **Security First**: The `IndrajalaGuard` must be the first and last thing to touch every piece of data entering or leaving the agent loop.
- **Zero‑Trace Memory**: All cryptographic keys and sensitive memory must still be zeroised; the new memory crate must use page‑locked memory for anything containing secrets.
- **Incremental Adoption**: You do not need to activate `llm-mcts`, `nanoda_lib`, or Qdrant until later phases; they are optional enhancements.
- **Air‑Gapped by Default**: Always test in air‑gapped mode first; never assume network connectivity.

This plan transforms INDRAJĀLA into the world’s first fully autonomous, self‑improving, quantum‑resistant infrastructure neural engine.