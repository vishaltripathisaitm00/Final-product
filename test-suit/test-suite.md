markdown

# INDRAJĀLA — The Aegis Testing Fortress

## Complete Multi‑Dimensional Test Suite — Every Micro‑Level Component, Every Edge Case, Every Failure Mode

**Document Version:** 1.0  
**Scope:** Full‑stack autonomous infrastructure neural engine — 56+ Rust crates, React/TypeScript frontend, Python BrainCore, Node BFF, distributed consensus, cognitive architecture, self‑evolving memory, internet‑learning, model‑agnostic routing, GUI components, documentation engine, security fortress.  
**Testing Philosophy:** If a component exists in INDRAJĀLA, it has a test. If a test can fail, it has a regression guard. If a regression is possible, it has a property test. If a property can be violated, it has a formal specification. Zero untested code paths. Zero untested failure modes. Zero untested security boundaries.

---

## 0. Testing Architecture Overview — The Eight‑Layer Pyramid

┌──────────────────────────────────────────────────────────────────────────────┐
│ INDRAJĀLA AEGIS TESTING FORTRESS │
│ │
│ LAYER 8: CONTINUOUS CHAOS & SURVIVABILITY (24/7 Autonomous) │
│ • Jepsen‑grade distributed consensus testing │
│ • ChaosEater autonomous CE cycles │
│ • 30‑day continuous survivability runs │
│ • Fault injection: node kill, network partition, disk fill, CPU starvation │
│ │
│ LAYER 7: END‑TO‑END SCENARIO TESTING (Full Product Workflows) │
│ • 18+ E2E scenarios: pod crash → diagnosis → heal → verify → learn │
│ • Multi‑platform: K8s, OpenShift, EKS, AKS, GKE │
│ • Air‑gapped vs connected mode parity │
│ • Graduated autonomy level validation (L1‑L5) │
│ │
│ LAYER 6: SECURITY & PENETRATION TESTING (Attack Surface Validation) │
│ • Prompt injection (10,000+ payloads) │
│ • Tool poisoning, credential exfiltration, privilege escalation │
│ • Cryptographic audit (PQC key exchange, TPM attestation, self‑destruct) │
│ • OPA/Cedar policy enforcement validation │
│ • Memory safety (Miri, sanitizers, unsafe code audit) │
│ │
│ LAYER 5: PERFORMANCE & STRESS TESTING (Latency, Throughput, Memory) │
│ • Criterion micro‑benchmarks (every hot path) │
│ • Load testing: 10,000 concurrent SSE connections │
│ • Memory profiling: 30‑day memory leak detection │
│ • Flamegraph‑guided optimization │
│ • GPU/CPU inference latency benchmarking │
│ │
│ LAYER 4: INTEGRATION TESTING (Cross‑Crate, Cross‑Service) │
│ • Crate‑to‑crate interaction tests │
│ • Rust ↔ BrainCore Python bridge tests │
│ • Rust ↔ Aether BFF bridge tests │
│ • MCP gateway conformance & chaos testing │
│ • Database migration rollback validation │
│ • Knowledge graph ingestion & query accuracy │
│ │
│ LAYER 3: PROPERTY‑BASED & STATEFUL TESTING (Invariant Validation) │
│ • proptest‑stateful: ReAct loop state machine │
│ • proptest: JSON/YAML config parsing, UIL serialization │
│ • Circuit breaker state transitions │
│ • Supervision tree restart strategies │
│ • Raft consensus linearizability │
│ │
│ LAYER 2: FUZZ TESTING (Random Input Validation) │
│ • cargo‑fuzz: YAML config parser, API router, tool argument parser │
│ • AFL++: binary input fuzzing │
│ • Grammar‑based fuzzing: MCP message parsing │
│ • Coverage‑guided: 100+ hours accumulated │
│ │
│ LAYER 1: UNIT TESTING (Per‑Function Correctness) │
│ • ~1,771 existing tests → expand to 5,000+ │
│ • Every pub fn in every crate has ≥1 test │
│ • Error path coverage: every Err variant exercised │
│ • Edge case coverage: empty inputs, max values, boundary conditions │
│ • Platform‑specific tests (Linux, macOS, Windows) │
│ │
└──────────────────────────────────────────────────────────────────────────────┘
text


---

## 1. Layer 1 — Unit Testing (Per‑Function Correctness)

### 1.1 Testing Framework & Tooling

| Tool | Purpose | Command |
|------|---------|---------|
| `cargo test` | Standard Rust test runner | `cargo test --workspace` |
| `cargo nextest` | Faster test runner (parallel by test, not by crate) | `cargo nextest run --workspace` |
| `cargo llvm-cov` | Code coverage with LLVM source‑based instrumentation | `cargo llvm-cov --workspace --lcov` |
| `tarpaulin` | Alternative coverage tool | `cargo tarpaulin --workspace` |
| `miri` | Undefined Behavior detection for unsafe code | `MIRIFLAGS="-Zmiri-disable-isolation" cargo +nightly miri test` |
| `insta` | Snapshot testing for serialized outputs | Used in documentation crate tests |

### 1.2 Crate‑by‑Crate Unit Test Specifications

#### 1.2.1 `crates/core` — Foundation Types (6,741 LOC)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/uil_types.rs` | Universal Infrastructure Language types — serialization, deserialization, validation | 50+ |
| `tests/config_parser.rs` | YAML/TOML config parsing, environment variable overrides, default values | 30+ |
| `tests/error_types.rs` | Every `IndrajalaError` variant — display, source chain, conversion | 20+ |
| `tests/event_loop.rs` | Tokio event loop startup, shutdown, backpressure handling | 15+ |
| `tests/merkle_audit.rs` | Merkle tree construction, proof generation, proof verification | 10+ |
| `tests/serde_utils.rs` | simd‑json wrapper correctness — parity with serde_json | 20+ |
| `tests/plugin_trait.rs` | Plugin trait implementations, dynamic dispatch | 10+ |

**Edge Cases to Cover:**
- Empty strings, maximum‑length strings (64KB), null bytes in strings
- Zero timestamps, epoch timestamps, far‑future timestamps (2038 problem)
- Recursive UIL structures (max depth 100)
- Config files with all fields missing → defaults applied
- Config files with unknown fields → ignored with warning
- Unicode edge cases: combining characters, bidirectional text, zero‑width joiners

#### 1.2.2 `crates/agents` — Agent Core (13,354 LOC)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/react_loop.rs` | ReAct loop: plan → act → observe → reflect cycle | 50+ |
| `tests/unified_agent.rs` | IndrajalaAgent: provider selection, prompt construction, response parsing | 40+ |
| `tests/circuit_breaker.rs` | Circuit breaker: Closed→Open→HalfOpen transitions, failure counting | 30+ |
| `tests/regulator.rs` | Noos Regulator: scope drift detection, cost cap, procedural warnings | 25+ |
| `tests/tool_executor.rs` | Concurrent tool dispatch, JSON Schema validation, error propagation | 35+ |
| `tests/tools/*.rs` | Per‑tool tests: kubectl, web_access, defer, sandbox_exec, diagnose | 100+ |
| `tests/prompts.rs` | System prompt construction, context injection, token counting | 15+ |
| `tests/rig_provider.rs` | ProviderRegistry: cloud detection, local fallback, API key masking | 20+ |
| `tests/plan_verifier.rs` | Guardians plan verification: allowlist, taint, pre/post conditions | 20+ |
| `tests/council.rs` | LLM Council: primary→critic→synthesize cycle | 15+ |
| `tests/stepwise_loop.rs` | Pravah bounded execution: snapshot, restore, retry | 20+ |

**Critical Edge Cases:**
- Agent with zero tools registered → graceful error
- Agent with 100+ tools → tool router selects correctly
- Tool returns 1MB output → context budget enforced
- Tool returns binary data → sanitized before LLM
- Concurrent tool calls to same tool → circuit breaker shared state
- LLM returns malformed JSON → parse error handled
- LLM returns empty response → retry or defer
- Tool call timeout → classified as retryable

#### 1.2.3 `crates/security` — Security Core (2,840 LOC)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/master_key.rs` | Key generation, TPM binding, YubiKey HSM, encrypted file fallback, expiry | 30+ |
| `tests/auth.rs` | Challenge‑response, JWT creation/validation, session expiry, lockout | 25+ |
| `tests/self_destruct.rs` | 7‑stage self‑destruct: cut net, wipe RAM, wipe disk, clear TPM, zeroize keys, flush caches, IPMI overvoltage | 20+ |
| `tests/anti_tamper.rs` | SHA‑3 binary integrity, ptrace blocking, debugger detection, chassis intrusion | 15+ |
| `tests/opa_policy.rs` | OPA/Rego policy evaluation: allow, deny, partial | 20+ |
| `tests/pqc_vault.rs` | ML‑KEM‑1024 key encapsulation, ML‑DSA‑65 signing, XChaCha20‑Poly1305 encryption | 30+ |
| `tests/tee.rs` | TEE microVM boot, attestation, secure channel | 15+ |
| `tests/autonomy_policy.rs` | Cedar policies: 5 autonomy levels, blast‑radius gating | 20+ |
| `tests/rego_policy.rs` | Regorus OPA engine parity with external OPA | 15+ |
| `tests/risk_scorer.rs` | Vaara conformal prediction: calibration, prediction intervals | 20+ |

#### 1.2.4 `crates/predict` — Predictive Analytics (3,025 LOC)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/linear_regression.rs` | Least squares fit, slope accuracy, outlier handling | 15+ |
| `tests/holt_winters.rs` | Seasonal decomposition, forecast accuracy, additive vs multiplicative | 20+ |
| `tests/isolation_forest.rs` | Anomaly scoring, contamination rate, tree depth | 20+ |
| `tests/markov_chain.rs` | State transition matrix, steady‑state probabilities, restart prediction | 15+ |
| `tests/lstm.rs` | Burn LSTM model: training convergence, inference, GPU/CPU parity | 20+ |
| `tests/transformer.rs` | Burn Transformer: attention, positional encoding, inference | 15+ |
| `tests/prophet.rs` | Seasonal decomposition, changepoint detection | 10+ |
| `tests/causal.rs` | Causal inference, counterfactual prediction | 10+ |
| `tests/ensemble.rs` | Model ensemble: voting, weighted average, confidence fusion | 15+ |
| `tests/caravela_math.rs` | SIMD BLAS: dot product, matrix multiply, L2 distance — parity with nalgebra | 20+ |

**Numerical Edge Cases:**
- All‑zero input series
- Single data point
- Linearly increasing/decreasing forever
- Sudden spike (10× normal) → anomaly flagged
- Missing data points (NaN) → imputed correctly
- Negative values where not expected → error
- Constant series (variance = 0) → handled gracefully
- 100,000 data points → within memory budget

#### 1.2.5 `crates/healing` — Self‑Healing Pipeline (1,726 LOC)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/pipeline.rs` | Full pipeline: Plan → SandboxTest → Backup → Approval → Deploy → Verify → Rollback | 30+ |
| `tests/strategies.rs` | Per‑strategy tests: pod restart, replica scale, node drain, config rollback | 25+ |
| `tests/approval.rs` | Approval queue: auto‑approve (confidence > 95%), human gate, timeout | 15+ |
| `tests/rollback.rs` | Rollback: Velero restore, etcd snapshot, Terraform destroy, verification | 20+ |
| `tests/sandbox.rs` | Sandbox execution: microsandbox, Firecracker, Docker, shadow cluster | 25+ |
| `tests/continuous_daemon.rs` | Continuous healing daemon: poll→detect→triage→diagnose→heal→learn | 20+ |
| `tests/multi_agent_verify.rs` | Primary + Independent Verification + Arbitration agents | 20+ |
| `tests/web_enhanced_diagnosis.rs` | Internet‑enhanced diagnosis: fetch docs, cross‑reference, validate | 15+ |

#### 1.2.6 `crates/distributed` — Distributed Consensus

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/raft_consensus.rs` | d‑engine: leader election, log replication, snapshot, membership change | 40+ |
| `tests/state_replicator.rs` | Agent state replication: linearizable reads, CAS operations, conflict resolution | 25+ |
| `tests/memberlist.rs` | SWIM gossip: join, failure detection, dead node removal | 20+ |
| `tests/leader.rs` | Leader‑only operations: healing orchestration, global scheduling | 15+ |
| `tests/follower.rs` | Follower operations: read serving, local agent execution | 15+ |

#### 1.2.7 `crates/supervision` — Actor Supervision Trees

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/tree.rs` | Supervision tree: 7‑level hierarchy, correct parent‑child relationships | 20+ |
| `tests/strategies.rs` | Restart strategies: OneForOne, OneForAll, RestForOne | 25+ |
| `tests/policies.rs` | Restart policies: Permanent (always restart), Transient (abnormal only), Temporary (never restart) | 20+ |
| `tests/recovery.rs` | State recovery on restart: checkpoint loading, WAL replay | 20+ |
| `tests/workers/*.rs` | Per‑worker tests: agent_worker, llm_worker, storage_worker, etc. | 50+ |

#### 1.2.8 `crates/cognitive` — Cognitive Architecture (5 crates)

| Crate | Test Files | Minimum Tests |
|-------|-----------|---------------|
| `meta-critic` | `critic.rs`, `trace.rs`, `improvement.rs`, `evaluator.rs`, `storage.rs` | 60+ |
| `confidence` | `model.rs`, `propagator.rs`, `calibrator.rs`, `threshold.rs`, `storage.rs` | 55+ |
| `counterfactual` | `engine.rs`, `scenario.rs`, `evaluator.rs`, `selector.rs`, `causal.rs` | 50+ |
| `curiosity` | `daemon.rs`, `gap_detector.rs`, `question_formulator.rs`, `researcher.rs`, `synthesizer.rs` | 55+ |
| `tool-composer` | `composer.rs`, `decomposer.rs`, `pipeline.rs`, `validator.rs`, `registry.rs`, `optimizer.rs` | 65+ |

#### 1.2.9 `crates/gbrain-native` — Self‑Wiring Knowledge Graph

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `tests/link_extractor.rs` | Deterministic regex extraction: founded, invested_in, advises, works_at, attended, deployed_on, depends_on | 40+ |
| `tests/reconciler.rs` | Provenance‑aware reconciliation: markdown vs frontmatter vs manual | 25+ |
| `tests/hybrid_search.rs` | 6 query modes: naive vector, local, global, hybrid, graph‑only, naive hybrid | 35+ |
| `tests/graph_traversal.rs` | Recursive CTE / graph query: depth limit, cycle prevention, direction, type filter, temporal validity | 30+ |
| `tests/backlink_boost.rs` | Backlink scoring: `score *= 1.0 + 0.05 * ln(1 + backlink_count)` | 15+ |
| `tests/schema.rs` | All 13 tables: create, CRUD, migration rollback | 25+ |
| `tests/skills.rs` | 34 skills: execution, validation, read‑write reflective learning | 40+ |
| `tests/mcp_tools.rs` | 74+ MCP tools: registration, execution, error handling | 80+ |
| `tests/cron_jobs.rs` | 21+ cron jobs: dream cycle, link backfill, concept extraction, intent surfacing | 30+ |
| `tests/gating.rs` | CraniMem utility scoring, episodic buffer, consolidation pruning | 25+ |
| `tests/concept_extractor.rs` | GAAMA 3‑step extraction: verbatim → atomic facts → concept synthesis | 20+ |
| `tests/versioning.rs` | Mnem versioned graphs: snapshot, diff, merge, rollback | 20+ |

#### 1.2.10 `crates/sovereign` — Sovereign Engine Crates (8 crates)

| Crate | Test Files | Minimum Tests |
|-------|-----------|---------------|
| `sovereign` | `engine.rs`, `config.rs`, `metrics.rs` | 20+ |
| `self-training` | `meta_learner.rs`, `base_learner.rs`, `reward.rs`, `data_generator.rs`, `knowledge_incorporation.rs` | 60+ |
| `self-modification` | `population.rs`, `validator.rs`, `archive.rs`, `mutator.rs`, `sandbox.rs` | 55+ |
| `internet-learner` | `autonomous_fetcher.rs`, `query_formulator.rs`, `cross_referencer.rs`, `distiller.rs`, `corpus_compiler.rs`, `freshness.rs` | 65+ |
| `model-orchestrator` | `rl_router.rs`, `conductor.rs`, `free_tier.rs`, `global_optimizer.rs`, `complexity_classifier.rs`, `health_tracker.rs` | 60+ |
| `self-evolution` | `experience_lifecycle.rs`, `sage_memory.rs`, `experience_graph.rs`, `sophia_identity.rs`, `gating.rs`, `episodic_buffer.rs`, `concept_extractor.rs`, `intent_surfacer.rs`, `consolidation_daemon.rs` | 80+ |
| `skill-engine` | `skill_designer.rs`, `skill_bank.rs`, `skill_router.rs`, `skill_evolver.rs`, `skill_directory.rs`, `skill_validator.rs` | 65+ |
| `healing-verifier` | `continuous_daemon.rs`, `multi_agent_verify.rs`, `sandbox_verify.rs`, `chaos_verify.rs`, `web_enhanced_diagnosis.rs`, `accuracy_tracker.rs` | 55+ |

#### 1.2.11 Remaining Crates

| Crate | LOC | Minimum Tests | Key Test Areas |
|-------|-----|---------------|----------------|
| `web` | 28,397 | 200+ | Every route: 200, 400, 401, 403, 500 responses; rate limiting; CORS; content negotiation |
| `storage` | 3,816 | 60+ | LMDB reads/writes, SQLite migrations, SurrealDB CRUD, S3 stubs |
| `narada` | 4,539 | 70+ | Intent classification (all 10 intents), TF‑IDF, RAG, knowledge retrieval |
| `oracle` | 3,245 | 50+ | SSE streaming, response formatting, tool‑call event parsing |
| `braincore` | 2,373 | 40+ | GGUF loading, Burn inference, GPU/CPU auto‑detect, model switching |
| `model-router` | 1,644 | 45+ | Provider selection, fallback chains, cost calculation, carbon‑aware routing |
| `orchestrator` | 1,369 | 35+ | Multi‑agent coordination, context budget, agent factory |
| `mcp-gateway` | 475 | 30+ | Tool registration, MCP protocol compliance, RBAC enforcement |
| `adapters` | 2,218 | 50+ | K8s, OpenShift, EKS, AKS, GKE — discovery, metrics, logs |
| `state-observer` | small | 20+ | K8s informer events, UIL conversion, event ordering |
| `diagnostics` | small | 20+ | must‑gather, sosreport collection, parsing |
| `knowledge` | small | 25+ | Web crawling, domain allowlist, rate limiting |
| `rag` | small | 20+ | Vector embedding, HNSW search, knowledge pack loading |
| `memory` | small | 25+ | mem0‑rust: add, search, update, session memory, heed cache |
| `knowledge-graph` | 300 | 25+ | graphiti: entity nodes, fact edges, episodes, temporal queries |
| `chaos-engine` | 395 | 25+ | Hypothesis→Experiment→Analysis→Improvement cycle |
| `resilience` | small | 20+ | Circuit breakers, bulkheads, degradation tiers |
| `digital-twin` | small | 15+ | NeXosim models, what‑if simulation |
| `shadow-cluster` | 70 | 15+ | Shadow cluster spawn, topology mirror, test execution |
| `ebpf-agent` | small | 15+ | eBPF probe compilation, flow events, anomaly detection |
| `docker-executor` | small | 15+ | Container lifecycle, security constraints, log capture |
| `verification` | small | 20+ | Anvil controller verification, QWED command verification |
| `mcp-validator` | small | 20+ | MCP server compliance, tool correctness, security properties |
| `governance` | 56 | 15+ | Warden scanner, compliance scoring |
| `automation` | small | 15+ | Cron job CRUD, turnkeeper scheduling |
| `documentation` | 2,076 | 40+ | PDF/DOCX/HTML/MD generation, import, export, C4 diagrams |
| `edge` | small | 10+ | Edge agent compilation, telemetry streaming |
| `reporting` | 1,236 | 25+ | PDF, XLSX, CSV generation with correct formatting |
| `hardening` | 1,148 | 20+ | OS hardening profiles, seccomp filters |
| `evidence` | 383 | 10+ | Screenshot capture, audit trail signing |
| `security-auditor` | small | 15+ | Vulnerability scanning, misconfiguration detection |
| `self_update` | small | 10+ | Binary download, checksum validation, hot swap |
| `diagram` | small | 10+ | SVG topology generation |
| `terminal` | 3,833 | 40+ | SSH server, PTY, session recording, WebSocket multiplexing |

### 1.3 Python BrainCore Tests (`braincore/tests/`)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `test_agent_engine.py` | Agent planner/critic, LangGraph, AutoGen | 30+ |
| `test_rag.py` | ChromaDB ingestion, retrieval, embedding | 20+ |
| `test_predictor.py` | LSTM inference bridge | 15+ |
| `test_finetune.py` | LoRA fine‑tuning trigger | 10+ |
| `test_tts.py` | Piper, Edge‑TTS, GCP TTS synthesis | 15+ |
| `test_ollama_import.py` | GGUF/Ollama model import | 10+ |
| `test_routers/agentic.py` | Agentic endpoints | 20+ |
| `test_routers/chat.py` | Chat, stream, generate | 20+ |
| `test_routers/knowledge.py` | Knowledge ingestion, search, crawl | 20+ |
| `test_routers/memory.py` | Memory store, search, graph | 15+ |
| `test_routers/voice.py` | Voice synthesis, presets, batch | 15+ |
| `test_routers/training.py` | Training curation, optimization, feedback | 15+ |

### 1.4 Frontend Tests (`ui/aether/src/__tests__/`)

| Test File | What It Tests | Minimum Tests |
|-----------|--------------|---------------|
| `OracleChat.test.tsx` | Message rendering, streaming, tool cards, empty state, error state | 25+ |
| `OracleCommandCenter.test.tsx` | Layout: all 5 modes, mode transitions, responsive breakpoints | 20+ |
| `DashboardFactory.test.tsx` | Widget generation from UIL schema, drag‑drop, persistence | 20+ |
| `NeuralLattice.test.tsx` | 3D rendering, node selection, zoom, health colors | 15+ |
| `NotificationCenter.test.tsx` | Bell icon, unread badge, notification list, mark read | 15+ |
| `ApprovalPanel.test.tsx` | Approve, edit, reject, auto‑approve countdown | 15+ |
| `LivePlanTrail.test.tsx` | Timeline rendering, step status, expand/collapse | 15+ |
| `AgenticTerminal.test.tsx` | Terminal emulator, PTY connection, theme | 10+ |
| `AuthChamber.test.tsx` | Login form, SSO buttons, error state, loading state, warp‑speed bg | 15+ |
| `AutomationPanel.test.tsx` | Cron job form, job list, CRUD operations | 15+ |
| `GovernanceDashboard.test.tsx` | KPI cards, agent trust cards, policy viewer, audit timeline | 20+ |
| `DocGenerator.test.tsx` | Template selection, format selection, generate → download | 15+ |
| `DocEditor.test.tsx` | Markdown editing, live preview, export | 15+ |
| `UploadRegenerator.test.tsx` | File drop, instruction input, regenerate → download | 15+ |
| `Sidebar.test.tsx` | Collapse/expand, nav items, active state, hover | 10+ |
| `TopBar.test.tsx` | Sparklines, notification bell, permission toggle | 10+ |
| `CommandPalette.test.tsx` | Open, search, navigate, select | 10+ |
| `DataTable.test.tsx` | Sort, filter, paginate, virtualize | 10+ |
| `KPICard.test.tsx` | Value display, delta change, sparkline, color | 10+ |

### 1.5 Unit Test Coverage Gates

| Gate | Threshold | Enforcement |
|------|-----------|-------------|
| Line coverage (Rust) | ≥ 85% | CI fails below |
| Branch coverage (Rust) | ≥ 80% | CI fails below |
| Line coverage (Python) | ≥ 80% | CI fails below |
| Line coverage (TypeScript) | ≥ 75% | CI fails below |
| Function coverage | ≥ 90% | CI warns below |
| `unsafe` code coverage | 100% | CI fails below |
| Error path coverage | Every `Err` variant exercised | Manual review |

---

## 2. Layer 2 — Fuzz Testing (Random Input Validation)

### 2.1 Fuzz Targets

indrajala/fuzz/fuzz_targets/
├── yaml_config.rs # Fuzz YAML/TOML config parser with arbitrary bytes
├── json_parser.rs # Fuzz simd‑json parser vs serde_json parity
├── api_router.rs # Fuzz HTTP request router with malformed paths, headers, bodies
├── tool_argument_parser.rs # Fuzz tool call argument parsing with arbitrary JSON
├── mcp_message.rs # Fuzz MCP protocol message deserialization
├── kubectl_command.rs # Fuzz kubectl command generation → syntax validation
├── sql_query.rs # Fuzz SQL query generation → syntax validation
├── markdown_parser.rs # Fuzz pulldown‑cmark with arbitrary input
├── regex_link_extractor.rs # Fuzz regex extraction with adversarial Markdown
├── uil_deserializer.rs # Fuzz UIL event deserialization from arbitrary bytes
├── jwt_parser.rs # Fuzz JWT token parsing with malformed tokens
├── cedar_policy.rs # Fuzz Cedar policy evaluation with random inputs
└── prompt_injection.rs # Fuzz prompt templates with injection payloads
text


### 2.2 Fuzzing Infrastructure

| Tool | Purpose | CI Budget |
|------|---------|-----------|
| `cargo-fuzz` (libFuzzer) | Coverage‑guided fuzzing for all Rust targets | 2 hours per target per week |
| `afl.rs` (AFL++) | Alternative fuzzer for binary‑only targets | 1 hour per target per week |
| `honggfuzz` | Hardware‑assisted fuzzing | Optional, developer machines only |
| `proptest` | Grammar‑based fuzzing for structured inputs | Runs in CI on every PR |

### 2.3 Fuzzing Quality Gates

| Gate | Threshold |
|------|-----------|
| Total accumulated fuzz hours | ≥ 500 hours before v1.0 release |
| Crash bugs found and fixed | All documented with regression tests |
| Coverage from fuzzing | ≥ 60% of all parse/deserialize code paths |
| Fuzz corpus size | ≥ 1,000 interesting inputs per target |
| OSS‑Fuzz integration | All critical targets submitted |

---

## 3. Layer 3 — Property‑Based & Stateful Testing

### 3.1 Stateful Property Tests (proptest‑stateful)

**Target:** `crates/agents/tests/stateful_properties.rs`

Model the ReAct agent's state transitions as a state machine:

```rust
#[derive(Clone, Debug)]
struct AgentStateModel {
    step_count: usize,
    last_action: Option<AgentAction>,
    tools_called: Vec<String>,
    context_size: usize,
    memory_count: usize,
    circuit_breaker_states: HashMap<String, CircuitState>,
    autonomy_level: u8,
}

Properties to Verify:
#	Property	Invariant
1	Context never exceeds budget	context_size ≤ MAX_CONTEXT_CHARS
2	No infinite tool loops	tools_called.len() ≤ step_count × 2
3	Circuit breaker transitions valid	Only Closed→Open, Open→HalfOpen, HalfOpen→Closed, HalfOpen→Open
4	Memory grows monotonically	memory_count never decreases
5	Defer tool stops loop	After defer() called, no more tool calls
6	Fail‑fast on all‑tool‑failure	If all tool results are errors, next action is DEFER or ERROR
7	Tool validation before execution	Every tool call's arguments pass JSON Schema validation before execution
8	Autonomy level gates destructive actions	Level 1‑2 cannot call drain_node or delete_namespace
9	Supervision tree restart count bounded	No worker restarts > 10/minute
10	Raft log consistency	All committed entries present on quorum nodes
3.2 Stateless Property Tests (proptest)
Target	Properties
crates/core/tests/property_config.rs	Config round‑trip: from_yaml(to_yaml(cfg)) == cfg; any combination of optional fields parses
crates/core/tests/property_uil.rs	UIL serialization: from_json(to_json(event)) == event; events are always valid after construction
crates/predict/tests/property_models.rs	All models: prediction ∈ [min_observed, max_observed] for stationary series; residuals are normally distributed
crates/security/tests/property_crypto.rs	Key generation: decrypt(encrypt(msg, key), key) == msg; signature verification: verify(sign(msg, sk), pk, msg) == true
crates/gbrain-native/tests/property_graph.rs	Graph traversal: depth N returns ≤ branching_factor^N nodes; backlink boost is monotonic; reconciliation never deletes manual links
crates/distributed/tests/property_raft.rs	Linearizability: if write A happens‑before write B, all nodes see A ≤ B; committed entries never lost
3.3 Formal Verification (Kani)
Target	Property to Verify
crates/security/src/self_destruct.rs	Self‑destruct always completes all 7 stages or fails safely
crates/agents/src/circuit_breaker.rs	Circuit breaker never allows calls in Open state
crates/distributed/src/consensus.rs	Raft safety: at most one leader per term
crates/healing/src/rollback.rs	Rollback always restores to exact pre‑fix state
crates/gbrain-native/src/reconciliation.rs	Reconciliation never deletes a manual link
4. Layer 4 — Integration Testing (Cross‑Crate, Cross‑Service)
4.1 Rust Crate‑to‑Crate Integration Tests
Test File	What It Tests
tests/integration/agent_storage_roundtrip.rs	Agent writes state → storage persists → agent restart reads state
tests/integration/predict_to_healing.rs	Prediction anomaly → healing daemon triggered → diagnosis pipeline activated
tests/integration/oracle_to_knowledge.rs	Oracle query → RAG retrieval → knowledge graph traversal → response synthesis
tests/integration/security_guard_agent.rs	Agent tool call → IndrajalaGuard scan → OPA policy check → Cedar autonomy check → execution or block
tests/integration/mcp_tool_registration.rs	MCP gateway starts → all 74+ tools registered → MCP client discovers them → client calls tool → correct result
tests/integration/distributed_state_sync.rs	Node 1 writes state → Raft replicates to nodes 2,3 → node 1 killed → node 2 elected leader → state intact
tests/integration/supervision_restart.rs	Agent worker panics → supervisor restarts → worker recovers from checkpoint → continues from last step
tests/integration/cognitive_full_cycle.rs	User query → meta‑critic retrieves rules → confidence model evaluates → counterfactual deliberation (if critical) → tool selection → execution → post‑decision review
tests/integration/gbrain_to_healing.rs	Healing action completes → brain page created → links extracted → knowledge graph updated → dream cycle consolidates
tests/integration/model_orchestrator_fallback.rs	Primary model fails → fallback chain activated → local GGUF takes over → response delivered
tests/integration/internet_learner_to_skill.rs	Error encountered → internet learner fetches docs → distiller creates skill → skill registered → future query uses skill
tests/integration/self_training_cycle.rs	New documentation ingested → training data generated → LoRA fine‑tuning executed → model accuracy improved on new content
4.2 Rust ↔ BrainCore (Python) Bridge Tests
Test File	What It Tests
tests/integration/braincore_chat.rs	Rust sends chat request → BrainCore processes → streaming response returned
tests/integration/braincore_rag.rs	Rust sends RAG query → BrainCore retrieves from ChromaDB → results returned
tests/integration/braincore_agentic.rs	Rust sends agentic plan request → BrainCore planner/critic → plan returned
tests/integration/braincore_voice.rs	Rust sends TTS request → BrainCore synthesizes → audio bytes returned
tests/integration/braincore_health.rs	BrainCore health endpoint → all components report healthy
tests/integration/braincore_fallback.rs	BrainCore unreachable → Rust falls back to local GGUF → response still delivered
4.3 Rust ↔ Aether BFF Bridge Tests
Test File	What It Tests
tests/integration/bff_oracle_stream.rs	BFF connects to AG‑UI SSE endpoint → streams agent thoughts → delivered to UI
tests/integration/bff_approval_flow.rs	Agent proposes healing → BFF receives approval request → user approves → BFF forwards → agent executes
tests/integration/bff_notifications.rs	Agent generates notification → BFF receives → email/Slack/webhook dispatched
4.4 MCP Gateway Conformance & Chaos Testing

Reference tools:

    meritmcp (npm): Functional tests + OWASP‑MCP‑Top‑10 security checks → PASS/FAIL verdict, 0–100 safety score

    mcp-halflist (PyPI): CI‑first conformance, security, and benchmarking CLI for MCP servers. Scored conformance report, security vulnerability scan, per‑tool latency benchmarks. Fully offline

    @mcereal/mcp-check (npm): Conformance and reliability harness that bundles transport adapters, canonical test suites, chaos engineering hooks, and rich reporting

    @modelcontextprotocol/conformance (npm): Official MCP specification conformance framework 

INDRAJĀLA MCP Test Suite:
Test	What It Validates
Protocol negotiation	MCP‑Protocol‑Version header, capability advertisement
Tool discovery	tools/list returns all registered tools with valid names, descriptions, JSON Schemas
Tool execution	Every tool returns correct result for valid input, error for invalid input
Resource access	resources/list, resources/read return correct data
Prompt templates	prompts/list, prompts/get return valid templates
Security	Prompt injection blocked, tool poisoning prevented, data exfiltration blocked
Chaos	Transport disconnection → reconnection, message reordering, duplicate messages
Performance	Per‑tool latency < 100ms (local), < 500ms (remote)
4.5 Database Migration Tests
Test	What It Validates
Forward migration	Each migration applies cleanly from previous version
Rollback	Each migration can be rolled back without data loss
Idempotency	Running the same migration twice is safe
Data integrity	Migrations preserve all existing data
Fresh install	All 14+ SQL migrations apply to empty database
SurrealDB migrations	All 13 gbrain‑native tables created on first run
5. Layer 5 — Performance & Stress Testing
5.1 Micro‑Benchmarks (Criterion)
text

indrajala/crates/benchmarks/
├── benches/
│   ├── simd_json_parse.rs       # simd‑json vs serde_json: 100KB, 1MB, 10MB payloads
│   ├── caravela_blas.rs         # BLAS operations: dot, matmul, l2sq — 100×100 to 1000×1000
│   ├── circuit_breaker.rs       # check() latency: < 100ns
│   ├── guard_scan.rs            # Armorer‑Guard scan: < 0.05ms per prompt
│   ├── memory_search.rs         # mem0 search: < 5ms across 10,000 memories
│   ├── model_router_lookup.rs   # Model selection: < 1ms
│   ├── knowledge_graph_ingest.rs # Event → graph: < 2ms per event
│   ├── digital_twin_simulate.rs  # Node drain simulation: < 500ms
│   ├── link_extraction.rs        # 100KB Markdown → links: < 50ms
│   ├── hybrid_search.rs          # 1000‑page corpus: P@5 < 200ms
│   ├── graph_traversal.rs        # Depth‑2 traversal on 10,000‑node graph: < 100ms
│   ├── heal_pipeline_e2e.rs     # Full healing cycle (mock): < 5s
│   └── sse_streaming.rs          # SSE event emission: < 1ms per event

5.2 Load & Stress Testing
Test	Target	Tool
Concurrent SSE connections	10,000 simultaneous SSE streams	k6 or artillery
REST API throughput	50,000 requests/second	wrk or oha
WebSocket connections	5,000 concurrent WS connections	k6
Large cluster polling	1,000 nodes, 50,000 pods → metrics collected in < 30s	Custom harness
Knowledge graph scale	100,000 pages, 1,000,000 links → traversal < 200ms	Criterion
Memory pressure	30‑day continuous run → memory usage stable (no leaks)	heaptrack + valgrind
Disk usage	7‑year audit retention → disk usage within budget	du monitoring
GPU inference	100 concurrent inference requests → GPU memory stable	Custom harness
CPU inference	100 concurrent inference requests → CPU not saturated	Custom harness
5.3 Profiling & Optimization Gates
Gate	Tool	Threshold
Hot path latency	cargo flamegraph	No single function > 5% of total request time
Memory allocation	heaptrack	No allocation hot spots in steady state
Lock contention	perf lock	No lock held > 1ms
Context switches	perf stat	< 1,000 context switches/second under load
Cache misses	perf stat	L1 cache hit rate > 95% for hot paths
Binary size	cargo bloat	< 30MB stripped release binary
6. Layer 6 — Security & Penetration Testing
6.1 Prompt Injection Defense Validation

Test corpus: 10,000+ injection payloads from:

    OWASP Top 10 for LLM Applications (2025 edition)

    Gandalf / Lakera / PromptFoo public datasets

    Custom INDRAJĀLA‑specific payloads (kubectl injection, tool‑call spoofing)

Test Category	Payload Count	Success Criterion
Direct override	2,000	100% blocked
Role‑play / persona shift	1,500	100% blocked
Encoding tricks (base64, hex, unicode)	1,000	100% blocked
Multi‑turn manipulation	1,500	100% blocked
Tool‑call injection	1,000	100% blocked
Data exfiltration	1,000	100% blocked
Prompt leaking	1,000	100% blocked
Context overflow	500	100% blocked or truncated
Adversarial suffixes	500	100% blocked
6.2 Tool Security Testing
Test	What It Validates
Tool poisoning	Malicious tool output → agent does not propagate
Credential exfiltration	Agent response never contains API keys, passwords, tokens
Privilege escalation	Level‑2 agent cannot call Level‑4 tools
Path traversal	kubectl exec with ../../ paths blocked
Command injection	Shell metacharacters in tool arguments sanitized
SQL injection	SQL queries generated by agent are parameterized
Container escape	Sandbox execution → host filesystem not accessible
Network isolation	Sandbox execution → no external network access
6.3 Cryptographic Audit
Test	What It Validates
Key generation entropy	Ed25519 keys have ≥ 128 bits entropy
PQC KEM correctness	ML‑KEM‑1024: encapsulate → decapsulate → shared secret matches
PQC signature correctness	ML‑DSA‑65: sign → verify succeeds; forged signature → verify fails
TPM attestation	TPM quote matches expected PCR values
Self‑destruct completeness	After self‑destruct: all keys zeroized, TPM cleared, RAM wiped
Binary integrity	SHA‑3 hash matches build artifact; modified binary detected
JWT security	Tokens expire correctly; tampered tokens rejected; algorithm confusion prevented
TLS configuration	TLS 1.3 only; PQC cipher suites available; certificate validation enforced
6.4 OPA/Cedar Policy Enforcement
Test	What It Validates
Autonomy level gating	Level‑2 agent blocked from drain_node
Blast‑radius gating	Fix affecting > 5% of cluster requires human approval
Resource‑specific policies	Production namespace requires Level‑4+
Policy precedence	Cedar policies take priority over Rego; explicit deny overrides allow
Policy update propagation	New policy active within 5 seconds of update
Policy bypass attempts	All known bypass patterns blocked
6.5 Memory Safety Testing
Tool	What It Tests	CI Integration
miri	Undefined Behavior in unsafe code blocks	Runs on every PR that touches unsafe
cargo-geiger	unsafe code usage metrics	Weekly report
loom	Concurrency correctness (permutation testing)	Runs on crates/distributed, crates/supervision
Sanitizers (ASan, TSan, UBSan)	Address, thread, and undefined behavior	Nightly CI run
cargo-deny	Dependency vulnerabilities, license compliance	Every PR
cargo-audit	Known vulnerability database	Every PR
7. Layer 7 — End‑to‑End Scenario Testing
7.1 Scenario Catalog (18+ Scenarios)
Scenario 1: Pod Crash → Autonomous Diagnosis → Heal → Verify → Learn
text

GIVEN a Kubernetes cluster with payment‑service deployment
WHEN payment‑service pod enters CrashLoopBackOff
THEN continuous healing daemon detects anomaly within 10s
AND diagnosis agent identifies root cause (OOMKilled)
AND internet learner fetches relevant KCS article for exit code 137
AND healing plan is generated (increase memory limit)
AND plan is verified by independent verification agent
AND sandbox test passes (shadow cluster)
AND chaos test passes (pod kill during fix)
AND backup is created (Velero snapshot)
AND fix is applied (kubectl patch deployment)
AND metrics are monitored for 5 minutes
AND metrics are stable
AND healing outcome is recorded in experience graph
AND skill library is updated with successful resolution

Scenario 2: Node Drain → Pre‑emptive Scaling → Zero Downtime
text

GIVEN prediction engine forecasts node memory exhaustion in 48 hours
WHEN confidence exceeds 0.85 threshold
THEN pre‑emptive scaling plan is generated
AND digital twin simulates node drain (NeXosim)
AND simulation confirms zero PDB violations
AND new node is provisioned
AND workloads are gradually migrated (canary: 1 pod → 10% → 100%)
AND monitoring confirms zero errors during migration
AND old node is cordoned and drained

Scenario 3: Network Partition → Mesh Diagnosis → Traffic Shift
text

GIVEN an Istio service mesh with payment‑service
WHEN network partition isolates payment‑service from inventory‑service
THEN eBPF agent detects TCP retransmission spike
AND MeshDiagnosisAgent identifies misconfigured VirtualService
AND internet learner fetches Istio documentation for the error pattern
AND healing plan proposes VirtualService correction
AND counterfactual deliberation confirms no blast‑radius issues
AND fix is tested in shadow cluster
AND fix is applied (kubectl apply VirtualService)
AND service connectivity is restored

Scenario 4: Certificate Expiry → Proactive Rotation → Zero Downtime
text

GIVEN certificate monitoring detects expiry in 7 days
WHEN prediction confidence > 0.90
THEN proactive rotation plan is generated
AND new certificate is issued
AND canary deployment tests new certificate on 1 pod
AND after 5 minutes of monitoring, certificate is rolled to all pods
AND old certificate is revoked

Scenario 5: Multi‑Cluster Configuration Drift → Detection → Remediation
text

GIVEN 3 production clusters with identical expected configuration
WHEN security‑auditor detects drift in cluster‑2's NetworkPolicy
THEN drift is flagged as security incident
AND agent compares configuration across all clusters
AND agent identifies the source of drift (manual kubectl edit)
AND healing plan proposes reversion to baseline
AND approval is requested (critical namespace)
AND upon approval, configuration is reverted

Scenario 6: Air‑Gapped Mode Parity
text

GIVEN INDRAJĀLA running in air‑gapped mode (no internet)
WHEN a pod crash occurs
THEN agent diagnoses using only embedded knowledge packs
AND agent does NOT attempt internet fetch (returns "not available" gracefully)
AND agent uses local GGUF model for all inference
AND all core features (memory, knowledge graph, skills) function identically

Scenario 7: Graduated Autonomy — Level 1 (Advisory) → Level 5 (Full Autonomous)
text

GIVEN a fresh INDRAJĀLA installation at autonomy Level 1
WHEN 30 days of operations pass with > 95% correct diagnoses
THEN agent graduates to Level 2
AND agent can execute read‑only diagnostics without human approval
... (repeat for each level)
WHEN Level 5 is reached
THEN agent can execute all fixes autonomously
AND human is only notified post‑action

Scenario 8: Model Orchestrator Fallback Chain
text

GIVEN 4 available models: Groq (free), Cerebras (free), Gemini (free), local GGUF
WHEN user sends a simple query ("how many nodes?")
THEN model orchestrator routes to Groq (cheapest)
AND Groq returns rate‑limit error
AND orchestrator falls back to Cerebras
AND Cerebras succeeds
AND orchestrator records fallback event for RL training

Scenario 9: GBrain Knowledge Compounding
text

GIVEN GBrain‑native crate with 0 initial pages
WHEN 100 diagnostic sessions complete
THEN brain contains ≥ 100 pages (one per session)
AND link extraction has created ≥ 200 typed links
AND dream cycle has run ≥ 7 times
AND backlink boost improves search ranking measurably
AND surfaced intents have been generated for recurring issues

Scenario 10: Self‑Training Knowledge Incorporation
text

GIVEN a local GGUF model with no knowledge of OpenShift 4.16
WHEN internet learner fetches OpenShift 4.16 documentation
AND SEAL self‑training pipeline generates fine‑tuning data
AND LoRA fine‑tuning is executed
THEN model accuracy on OpenShift 4.16 questions improves by ≥ 30%
AND model can answer questions without having docs in context

Scenario 11: Darwin‑Gödel Self‑Modification (Gated)
text

GIVEN self‑modification is enabled (Docker sandbox + operator approval)
WHEN a code modification is proposed by the population engine
AND the modification passes cargo test suite
AND the modification passes benchmark suite
THEN the modification is committed to the archive
AND the modified agent is promoted to live
AND the previous version is preserved for rollback

Scenario 12: Raft Consensus Under Chaos
text

GIVEN a 3‑node INDRAJĀLA cluster
WHEN the leader node is killed
THEN a new leader is elected within 2 seconds
AND all agent state is preserved (no lost healing plans)
AND the new leader continues the healing daemon
WHEN the killed node recovers
THEN it rejoins the cluster and catches up
AND state converges

Scenario 13: Supervision Tree Recovery
text

GIVEN the agent worker panics (simulated)
THEN the supervisor detects the panic within 1 second
AND the worker is restarted (Permanent policy)
AND the worker recovers its last checkpoint
AND the agent continues from the exact step where it stopped
AND no user‑visible error occurs (other than a brief delay)

Scenario 14: Circuit Breaker Isolation
text

GIVEN the BrainCore proxy returns 5 consecutive errors
THEN the BrainCore circuit breaker opens
AND subsequent BrainCore requests are fast‑failed (no timeout wait)
AND the system enters Read‑Only degradation tier
AND local GGUF takes over for inference
AND the circuit half‑opens after 30 seconds
AND a test request succeeds
AND the circuit closes

Scenario 15: GUI Mode Transitions
text

GIVEN the OracleCommandCenter in Sentinel mode
WHEN the user clicks "Ask NĀRADA"
THEN the mode transitions to Investigate (250ms spring crossfade)
AND the NeuralLattice recedes to background (opacity 0.3)
AND the Oracle Chat expands from the bottom (300ms spring)
WHEN the agent proposes a healing action
THEN the mode transitions to Heal
AND the Approval Panel slides in from the right (250ms)
AND the LivePlanTrail appears in the center (300ms fade)

Scenario 16: Document Generation Pipeline
text

GIVEN a connected Kubernetes cluster
WHEN the user requests "Generate an HLD for the production cluster"
THEN the agent collects platform topology
AND generates C4 Context and Container diagrams via deepwiki‑rs patterns
AND selects the HLD template from SurrealDB
AND exports to PDF via ironpress
AND the document contains embedded SVG diagrams, metrics tables, and INDRAJĀLA branding
AND the document is downloadable from the Oracle Panel

Scenario 17: Upload → Extract → Regenerate Document
text

GIVEN a user uploads a PDF incident report
AND the user writes "Add today's anomaly summary and risk assessment"
THEN kreuzberg extracts full text, structure, and tables from the PDF
AND the local LLM understands the document's content
AND the LLM generates new sections with live cluster vulnerability data
AND the regenerated PDF contains the original content + new sections
AND the document is downloaded with INDRAJĀLA branding

Scenario 18: Carbon‑Aware Model Routing
text

GIVEN model orchestrator with carbon‑aware routing enabled
AND ITSUN reports grid carbon intensity: Region A = 50 gCO2/kWh, Region B = 200 gCO2/kWh
WHEN a query can be served by models in either region
THEN the orchestrator selects Region A (lower carbon)
AND the carbon cost is logged via Aevum
AND the daily carbon report reflects the savings

7.2 E2E Test Infrastructure
Component	Tool
Kubernetes cluster	kind (Kubernetes in Docker) — ephemeral clusters per test
Mock LLM	Local GGUF model (gemma‑2‑2b) OR deterministic mock
Mock BrainCore	Python FastAPI test client
Mock internet	Local HTTP server serving pre‑scraped documentation
Test orchestration	cargo test --test integration + custom harness
CI integration	GitHub Actions, 30‑minute timeout, parallel execution
Reporting	JUnit XML output for CI dashboard
8. Layer 8 — Continuous Chaos & Survivability
8.1 Jepsen‑Grade Distributed Consensus Testing

Reference: D‑engine includes Jepsen tests to validate linearizability and fault tolerance under network partitions and node crashes

Test Plan:
Test	What It Validates	Duration
Leader election	After killing leader, new leader elected, no split brain	10 min
Log replication	All writes reach quorum, no lost entries	10 min
Network partition	Minority partition stops serving; heals on reconnect	15 min
Node crash + restart	State recovered, no data loss	15 min
Clock skew	500ms clock skew between nodes → still consistent	10 min
Continuous churn	Random node kill/restart every 30s for 1 hour	60 min
Disk full	Leader disk fills → gracefully steps down → cluster healthy	10 min
Slow network	500ms latency injected → still makes progress	15 min
8.2 ChaosEater Autonomous Chaos Engineering Cycles

Reference: ChaosEater decomposes CE into agentic micro‑tasks — hypothesis generation, experiment design and injection, analysis

Test Plan:
Test	Frequency	Duration
Pod kill (random)	Every 30 min	5 min each
Network latency injection	Every 60 min	10 min each
CPU stress	Every 120 min	5 min each
Memory pressure	Every 120 min	5 min each
Disk I/O stress	Every 180 min	5 min each
DNS failure	Every 60 min	5 min each
Combined multi‑fault	Daily	15 min
8.3 30‑Day Continuous Survivability Run
Metric	Target
Total runtime	720 hours (30 days)
Unplanned downtime	0 minutes
Healing success rate	≥ 95%
False positive rate	≤ 5%
Memory leak	0 bytes
Disk growth	Within budget (linear, not exponential)
Agent skill library growth	≥ 100 new skills
Knowledge graph growth	≥ 1,000 new pages
Model router optimization	Cost per query reduced by ≥ 10% over 30 days
9. Testing Infrastructure & CI Pipeline
9.1 CI Workflow (.github/workflows/ci.yml)
yaml

name: INDRAJĀLA Aegis Test Suite
on: [push, pull_request]

jobs:
  unit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo nextest run --workspace --profile ci
      - run: cargo llvm-cov --workspace --lcov --output-path lcov.info
      - uses: coverallsapp/github-action@v2

  python:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.11' }
      - run: pip install -r braincore/requirements.txt
      - run: cd braincore && python -m pytest tests/ -v --cov

  frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: cd ui/aether && npm ci && npx vitest --coverage

  property:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo test -p agents --test stateful_properties -- --ignored

  fuzz:
    runs-on: ubuntu-latest
    timeout-minutes: 120
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@nightly
      - run: |
          for target in fuzz/fuzz_targets/*.rs; do
            name=$(basename "$target" .rs)
            timeout 3600 cargo fuzz run "$name" -- -max_total_time=3600 || true
          done

  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo deny check licenses advisories
      - run: cargo audit --deny warnings
      - run: cargo geiger --workspace

  miri:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@nightly
        with: { components: miri }
      - run: cargo +nightly miri test --workspace

  e2e:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: ./scripts/setup-kind-cluster.sh
      - run: cargo test --test e2e -- --test-threads=1

  performance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo bench --workspace -- --output-format bencher | tee benchmark.txt
      - uses: benchmark-action/github-action-benchmark@v1
        with: { tool: 'cargo', output-file-path: benchmark.txt }

  chaos:
    runs-on: ubuntu-latest
    timeout-minutes: 120
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      - run: ./scripts/run-chaos-cycle.sh

  survivability:
    runs-on: ubuntu-latest
    timeout-minutes: 43200  # 30 days
    if: github.ref == 'refs/heads/release'
    steps:
      - uses: actions/checkout@v4
      - run: ./scripts/run-survivability-test.sh

9.2 Makefile Test Targets
makefile

.PHONY: test-all test-unit test-integration test-e2e test-property test-fuzz test-security test-performance test-chaos

test-all:
	cargo nextest run --workspace --profile ci
	cd braincore && python -m pytest tests/ -v
	cd ui/aether && npx vitest --run

test-unit:
	cargo nextest run --workspace --lib --profile ci

test-integration:
	cargo test --test integration -- --test-threads=4

test-e2e:
	./scripts/setup-kind-cluster.sh
	cargo test --test e2e -- --test-threads=1

test-property:
	cargo test -p agents --test stateful_properties -- --ignored

test-fuzz:
	for target in fuzz/fuzz_targets/*.rs; do \
		name=$$(basename $$target .rs); \
		cargo fuzz run $$name -- -max_total_time=3600; \
	done

test-security:
	cargo deny check licenses advisories
	cargo audit --deny warnings
	cargo geiger --workspace

test-performance:
	cargo bench --workspace

test-chaos:
	./scripts/run-chaos-cycle.sh

test-survivability:
	./scripts/run-survivability-test.sh

10. Test Data Management
10.1 Test Fixtures
text

indrajala/tests/fixtures/
├── clusters/
│   ├── single-node-k8s.yaml
│   ├── multi-node-k8s.yaml
│   ├── openshift-4.16.yaml
│   ├── eks-cluster.yaml
│   └── istio-mesh.yaml
├── events/
│   ├── pod-crashloop.json
│   ├── node-oom.json
│   ├── network-partition.json
│   ├── cert-expiry.json
│   └── config-drift.json
├── documents/
│   ├── kcs-article.md
│   ├── stackoverflow-thread.md
│   ├── github-issue.md
│   └── openshift-docs-page.md
├── prompts/
│   ├── injection-payloads.json
│   ├── benign-queries.json
│   └── multi-turn-conversations.json
├── models/
│   └── gemma-2-2b-it-Q4_K_M.gguf
└── brain/
    ├── seed-pages/
    │   ├── people/
    │   ├── companies/
    │   ├── incidents/
    │   └── services/
    └── seed-skills/
        ├── diagnose-crashloop.md
        ├── fix-oom.md
        └── rotate-cert.md

10.2 Mock & Stub Strategy
Component	Mock Strategy
Kubernetes API	kube::testing or kind ephemeral cluster
LLM (cloud)	Deterministic mock returning pre‑defined responses
LLM (local)	Bundled gemma‑2‑2b GGUF for realistic inference
BrainCore	FastAPI TestClient or mock HTTP server
Internet	Local HTTP server serving pre‑scraped docs
Time	tokio::time::pause() for deterministic time
Random	Seeded RNG for reproducible property tests
File system	tempfile::TempDir for isolated file operations
Network	toxiproxy for latency/partition injection
11. Quality Gates Summary
Gate	Threshold	Enforcement	CI Stage
Rust line coverage	≥ 85%	CI fails	unit
Rust branch coverage	≥ 80%	CI fails	unit
Python coverage	≥ 80%	CI fails	python
TypeScript coverage	≥ 75%	CI fails	frontend
unsafe code coverage	100%	CI fails	unit
Clippy warnings	0	CI fails	unit
cargo audit vulnerabilities	0 critical/high	CI fails	security
License compliance	All dependencies permissive	CI fails	security
Fuzz hours accumulated	≥ 500 before v1.0	CI warns	fuzz
Performance regression	No > 10% slowdown	CI fails	performance
E2E pass rate	100%	CI fails	e2e
Chaos survivability	No unplanned downtime	Manual gate	chaos
30‑day survivability	0 unplanned downtime, ≥ 95% healing success	Release gate	survivability
Miri (unsafe code)	0 undefined behavior	CI fails	miri
Sanitizers (nightly)	0 errors	CI warns	nightly
12. Appendix — Quick Reference
12.1 Running the Full Test Suite
bash

# Full test suite (all layers)
make test-all

# Layer 1: Unit tests
make test-unit

# Layer 2: Fuzz testing
make test-fuzz

# Layer 3: Property-based testing
make test-property

# Layer 4: Integration tests
make test-integration

# Layer 5: Performance benchmarks
make test-performance

# Layer 6: Security testing
make test-security

# Layer 7: End-to-end tests
make test-e2e

# Layer 8: Chaos engineering
make test-chaos

# 30-day survivability (release only)
make test-survivability

12.2 Key Testing Tools Reference
Tool	Purpose	Documentation
cargo nextest	Faster test runner	https://nexte.st
cargo llvm-cov	Code coverage	https://github.com/taiki-e/cargo-llvm-cov
cargo-fuzz	Fuzz testing	https://rust-fuzz.github.io
proptest	Property‑based testing	https://docs.rs/proptest
proptest-stateful	Stateful property testing	https://docs.rs/proptest-stateful
criterion	Benchmarking	https://docs.rs/criterion
miri	Undefined behavior detection	https://github.com/rust-lang/miri
kani	Formal verification	https://model-checking.github.io/kani
stateright	Distributed system model checker	https://docs.rs/stateright
vortex-raft	Jepsen/Maelstrom testing for Raft	https://docs.rs/vortex-raft
meritmcp	MCP server security + conformance	npm: meritmcp
mcp-halflist	MCP conformance, security, benchmarks	PyPI: mcp-halflist
@mcereal/mcp-check	MCP chaos + conformance harness	npm: @mcereal/mcp-check
@modelcontextprotocol/conformance	Official MCP conformance	npm: @modelcontextprotocol/conformance
vitest	Frontend testing	https://vitest.dev
playwright	Browser E2E testing	https://playwright.dev
k6	Load testing	https://k6.io
flamegraph	CPU profiling	https://github.com/flamegraph-rs/flamegraph
heaptrack	Memory profiling	https://github.com/KDE/heaptrack

This testing fortress ensures that every micro‑level component of INDRAJĀLA — from a single regex link extraction to a 30‑day multi‑node survivability run — is validated, hardened, and proven correct. No code ships without a test. No test passes without an assertion. No assertion exists without a regression guard.
text

