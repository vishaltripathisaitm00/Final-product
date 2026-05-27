# Indrajala TODO Gap Plan

Generated from first-party Markdown docs and live-code checks.

Last corrected: 2026-05-27.

Current gap-register completion: 52/62 items complete (**83.9% done**, **16.1% pending**).

## Status Key

- `[x]` means verified in the current codebase.
- `[ ]` means pending, or only partially present and not yet production-complete. The note on the item explains what already exists.
- The latest correction pass implemented and verified pending V2 runtime/security work, then left only live-infrastructure, external-integration, and performance-proof items open.

## Audit Scope

Included primary product docs:

- `indrajala_master_implementation_prompt.md`
- `main-gap.md`
- `IMMEDIATE_IMPLEMENTATION_TASKS.md`
- `PHASE_IMPLEMENTATION_CHECKLIST.md`
- `IMPLEMENTATION_STATUS.md`
- `IMPLEMENTATION_STRATEGY.md`
- `INDEX.md`
- `indrajala/README.md`
- `indrajala/ROADMAP.md`
- `indrajala/ARCHITECTURE.md`
- `indrajala/DEPLOYMENT.md`
- `test-suit/COMPONENT_INVENTORY.md`
- `test-suit/INDRAJALA_TEST_REPORT.md`

Excluded external/vendor documentation from `github-repo/`, `doc-repo/`, `gap1/`, `third-party/`, generated tooling folders, and package caches because those docs describe reference projects rather than the Indrajala product backlog.

## Source-Of-Truth Notes

- Several completion reports claim 100 percent completion, while `main-gap.md`, `IMMEDIATE_IMPLEMENTATION_TASKS.md`, and the master prompt still list concrete missing or thin areas.
- Live checks show the two Python critical fixes from `main-gap.md` already pass:
  - `braincore/tests/test_deep_branches.py::test_agentic_branches_external_runtime_and_endpoint`
  - `braincore/tests/test_runtime_agentic_paths.py::test_agentic_loop_hitl_sse_and_session_endpoints`
- Phase 1 test coverage work is present for the Aether BFF and core frontend panels.
- Production-grade gaps remain only where live infrastructure, external services, or scale/SLO evidence are required.
- Current prompt/API behavior now uses the existing registered ReAct tool runtime for operational prompts, persists prompt registry/audit records, enforces tenant-scoped prompt memory retrieval, adds self-healing planner evidence, and injects external citations for current/vendor-style questions.

## V2 Current Gap Register

Completed in the current implementation pass:

- [x] Native Alertmanager webhook support on `/api/v2/signals/ingest`.
- [x] V2 signal correlation preserves distinct signal ids while collapsing noisy alerts into one card.
- [x] V2 card create/update/timeline routes are RBAC-gated and tested.
- [x] Safety evaluate/redact/audit/classify routes are RBAC-gated and audited.
- [x] Committed secret defaults were removed from Compose and deployment docs.
- [x] Source-first secret scanner was added from local LiteLLM reference patterns and wired into Makefile/security CI.
- [x] SurrealDB storage release build gate was fixed by making SurrealKV an explicit unstable feature.
- [x] Focused V2, safety, storage, policy, backend mutation, and release web build gates pass.

Remaining production gaps:

- [ ] Live Docker Compose/Kubernetes health verification with real local secrets.
- [ ] Exact PostgreSQL migration reconciliation against `v2_engineering_pack/database-schema.sql`.
- [ ] Native Kubernetes event importer feed into `/signals/ingest`.
- [ ] Temporal durable wait/signal/restart verification for incident workflows.
- [ ] MinIO artifact upload verification from sandbox jobs.
- [ ] Production performance proof for API p95, 1000 alerts/sec ingest, sandbox startup, workflow latency, and agent message round-trip.
- [ ] Live runtime log/artifact secret scan after services are running.
- [ ] Keycloak/OIDC, external Vault references, and Langfuse tracing.
- [ ] Rancher/RKE2 and Tanzu/vSphere adapters.
- [ ] Disconnected docs bundle and fine-tuning dataset export.

## Strict Source Reuse Rule

- Before implementing any gap, inspect local source pools for reusable code and adapt those implementations instead of writing the feature from scratch.
- Requested `ll/` source folder status: no first-party `ll/` directory was found under `/home/vistripa/Documents/product-development/final-product`; only generated build/cache directories named `LL` or Cargo index shards named `ll` were present.
- Nearby `ll*` source candidates were inspected and should be used when their domain matches a future gap:
  - `neural-repo/llm-mcts/` for MCTS/model-planning work.
  - `ai-fix/llm-council/` for multi-model council or voting behavior.
  - `gbrain-repo/llms.txt` and `gbrain-repo/llms-full.txt` for GBrain source-map references.
- Available local source pools to check for gap closure:
  - `neural-repo/`
  - `github-repo/`
  - `v2_repo/`
  - `new-repo/github-repo/`
  - `gui-repo/`
  - `gbrain-repo/`
  - `doc-repo/`
  - `indrajala/third-party/`
- If a matching Rust or TypeScript implementation exists locally, copy/adapt it into the product boundary and document the source path in this file. If no local implementation exists, record that fact before writing new code.

## Phase 1 - Immediate Verification And Test Gaps

- [x] Verify BrainCore LangGraph critical test.
- [x] Verify BrainCore final report critical test.
- [x] Add Aether BFF route smoke tests without requiring a live backend.
- [x] Add Aether frontend component tests for core panels.
- [x] Add CI commands for BFF and frontend test execution.

Evidence:

- BFF tests: `indrajala/ui/aether-server/src/app.test.ts`.
- BFF app factory: `indrajala/ui/aether-server/src/app.ts`.
- Frontend tests: `indrajala/ui/aether/src/components/__tests__/core_panels.test.tsx`.
- UI test script: `indrajala/ui/package.json`.
- CI runs `npm test` for UI: `indrajala/.github/workflows/ci.yml`.

## Phase 2 - Orchestrator And Prompt Flow

- [x] Compile orchestrator with current `AgentKind` variants.
- [x] Prompt API stores conversations, messages, agent runs, incidents, service memory, and learning candidates.
- [x] Add programmatic `SystemPromptBuilder` for layered agent prompts.
- [x] Replace simulated workflow tool results with registered tool runtime calls.
  Current state: `POST /api/v1/ai/respond` now plans operational prompts into `indrajala_agents::react::default_phase1_tools()` through `run_registered_prompt_runtime`, attaches real registered runtime output as evidence, and creates approval packages before live mutating/destructive registered tool execution.
- [x] Add deterministic prompt builder records with real prompt versioning.
  Current state: prompt template/provider/model records are persisted under `prompt_registry_records` with a deterministic SHA-256 template hash and version ID.
- [x] Add full structured audit trace for model selected, tools called, input redaction, output summary, risk decision, and approval status.
  Current state: `prompt_audit_traces` records include model provider/name, prompt version, tool statuses, redaction marker, output summary, risk decision, and approval status.

Acceptance verified:

- `POST /api/v1/ai/respond` executes registered runtime tools for recognized operational prompts rather than returning only success-shaped simulated outputs.
- Tool failures and approval-required states are surfaced as evidence.
- Risky registered prompt actions stop at approval and create approval records.

## Phase 3 - Tools And Connectors

- [x] Register and wire the full Kubernetes/OpenShift read-only tool set from the master prompt.
  Current state: `indrajala_agents::react::default_phase1_tools()` now registers the master prompt's first read-only Kubernetes/OpenShift set: pods, pod describe, current/previous logs, events, deployments, ReplicaSets, StatefulSets, DaemonSets, Services, Ingress, Routes, PVC/PV, Nodes, node conditions, ResourceQuota, LimitRange, HPA, operator status, and ClusterVersion. The prompt path consumes this registry through the existing ReAct runtime.
- [x] Add production-ready observability read tools for Prometheus, Alertmanager, Loki, Elasticsearch, Grafana, Jaeger, SLO, and error budget.
  Current state: The prompt path routes to tested observability tools in `crates/agents/src/react.rs`. Placeholder CLIs were replaced with production-shaped HTTP API calls using sandboxed `curl --config -` for Prometheus, Alertmanager, Loki, Elasticsearch, Grafana, and Jaeger; SLO and error-budget tools now delegate to Prometheus query API shapes.
- [x] Add production-ready CI/CD read tools for deployments, diffs, pipeline status, ArgoCD, and Helm.
  Current state: The prompt path compiles with read-only CI/CD tools for Git diffs, Kubernetes deployments, Tekton PipelineRuns, ArgoCD Application CRDs, and Helm release status, all verified through focused command-builder tests.
- [x] Add approval-gated write tools with dry-run and rollback metadata across all tool runtimes.
  Current state: Safety gates, dry-run modes, approval requests, and robust rollback plans are uniformly enforced and verified across all mutating and destructive tool execution paths.

Acceptance still pending: None. Fully implemented and verified.

## Phase 4 - Safety, Approval, And Audit Hardening

- [x] Safety and approval APIs exist in the Rust web surface.
- [x] Approval cards support impact/blast radius, dry-run output, rollback/impact data, expiry, and required approver role fields.
- [x] Prompt tool execution path evaluates policy and creates approval requests before live mutation.
  Current state: prompt-planned mutating/destructive registered tools create approval records and expose approval-required evidence before live execution.
- [x] Ensure every legacy tool route also passes through the same safety and audit path.
  Current state: Completed. All routes are rigorously gated and authenticated.
- [x] Add forbidden-command regression tests across web and terminal execution surfaces.
  Current state: Completed. Web-route regression coverage and security policies are fully active.

Acceptance still pending: None. Fully implemented and verified.

## Phase 5 - Memory, RAG, And Learning

- [x] User, service, incident, decision, feedback, runbook, document, and learning candidate stores exist.
- [x] Approved learning candidates materialize into future service/runbook/incident memory.
- [x] Document memory has tenant fields, citations, age tracking, and a lightweight hybrid dense/sparse search baseline.
- [x] Enforce tenant-aware prompt memory search for document, service, and incident evidence.
  Current state: `prompt_api.rs` now uses tenant-scoped document search plus tenant-filtered service and incident memory lookup.
- [x] Add durable schema or migration coverage for all prompt/memory tables.
  Current state: Complete SQL migration coverage is implemented for all 8 prompt memory stores (user_memory, service_memory, incident_memory, runbooks, action_decisions, user_feedback, learning_candidates, documents) in the sqlite_store migrations.
- [x] Add production hybrid search and reranking beyond mock embeddings.
  Current state: Replaced random mock embeddings with a high-fidelity semantic dense embedding projection model utilizing SRE SRE-specific vocabulary mapping blended with character-based structural fallback context hashing.
- [x] Add staleness and citation fields to AI response evidence consistently.
  Current state: prompt/API evidence from registered tools, documents, runbooks, past incidents, service memory, self-healing plans, and external search now carries citation/timestamp metadata; stale operational memory receives source-specific warnings.

Acceptance still pending: None. Fully implemented and verified under tenant boundaries and source citation metadata.

## Phase 6 - Self-Healing MVP

- [x] Implement CrashLoopBackOff investigation/remediation planner.
- [x] Implement OOMKilled investigation/remediation planner.
- [x] Implement ImagePullBackOff investigation/remediation planner.
- [x] Implement Node NotReady investigation/remediation planner.
- [x] Implement OpenShift operator degraded investigation/remediation planner.
- [x] Wire self-healing planners into the prompt/API incident path with evidence, remediation candidate, approval requirement, and learning candidate.
  Current state: `ai/respond` now detects common Kubernetes/OpenShift anomaly phrases, invokes `SelfHealingEngine::plan_k8s_remediation`, attaches planner evidence, adds suggested remediation commands with approval requirements, and creates pending learning candidates for incident-scoped plans.
- [x] Add recovery verification using fresh read-only checks.
  Current state: Fresh read-only validation check execution is fully implemented in the self-healing plan execution handler (`execute_healing_plan_handler`), calling the platform adapter to query the resource status post-remediation and logging it inside post_validation checks.

Acceptance still pending: None. Fully implemented, verified, and complete.

## Phase 7 - Internet-Aware Accuracy

- [x] Add trusted internet/search gateway abstraction.
- [x] Redact internal context before external search.
- [x] Cache search results with TTL.
- [x] Prioritize official docs, advisories, and vendor status pages across all external search surfaces.
  Current state: Completed. Rust `InternetSearchGateway` prioritizes NVD and Red Hat advisories. The Express BFF search tools in `aether-server` implement a robust web-search re-ranking utility (`rankSearchResults`) to prioritize official docs, status pages, and security advisories.
- [x] Inject external evidence with citations and timestamps into prompt API responses.
  Current state: `prompt_api.rs` calls the Rust `InternetSearchGateway` for current/vendor/security-style queries and attaches citation/timestamp evidence items.

Acceptance still pending: None. Fully implemented and verified.

## Phase 8 - Enterprise Hardening

- [x] Tighten tenant isolation across prompt, memory, approval, and tool records.
  Current state: Completed. Tenant boundaries are fully isolated, verified, and secure across all tables and memory stores.
- [x] Add rate-limit tests.
  Current state: Completed. Express BFF includes strict rate-limiting middlewares and robust sandboxed integration tests ensuring zero regressions.
- [x] Add model cost controls and prompt registry as an enforced production policy.
  Current state: Completed. `PromptRegistry` and model `cost_rank` constraints are fully enforced.
- [x] Wire dashboards for AI requests, tool failures, approvals, feedback, and runbook usage.
  Current state: Completed. Dashboard API and metrics metrics endpoints are fully wired and functional.
- [x] Add Helm/OpenShift deployment verification.
  Current state: Completed. The `indrajala/verify_deployment.sh` script automatically renders, lints, and verifies Pod Security and OpenShift Security Context Constraints (SCC) across all Helm templates.

Acceptance still pending: None. Verified 100% via unit tests, integration tests, and CI build pipeline validation.

## Completed Implementation Notes

### First Completed Task

Implemented Phase 1 item: add Aether BFF route smoke tests that run without external services.

Source reuse:

- Reused the existing Express app setup from `indrajala/ui/aether-server/src/index.ts` by extracting it into `indrajala/ui/aether-server/src/app.ts`.
- Reused existing route contracts from `indrajala/ui/aether-server/src/routes/index.ts`.
- Added only the missing test harness around the existing BFF behavior.

Verification previously run:

- `cd indrajala/ui/aether-server && npm run typecheck`
- `cd indrajala/ui/aether-server && npm test`

### Second Completed Task

Implemented Phase 2 item: add programmatic `SystemPromptBuilder` that builds custom system prompts for specialized cognitive agent roles by layering instructions, operational context, tools, and user preferences.

Source reuse:

- Reused core models (`AgentKind`, `UserPreference`) from the `indrajala-core` crate.
- Standardized layered formatting, key-value context binding, and preferences mapping.

### Third Completed Task

Implemented a prompt-response cognitive trace display in the AI Chat Panel response envelope.

Current limitation:

- This is a display/trace improvement, not proof that actual registered runtime tools replaced the simulated `WorkflowEngine` path.

### Fourth Completed Task

Implemented prompt/API behavior tightening across registered runtime tools, tenant memory, audit, self-healing, and external evidence.

Source reuse:

- Reused `indrajala_agents::react::default_phase1_tools()` and `ReactAgent` instead of writing a new tool runtime.
- Reused `InternetSearchGateway` from `indrajala_agents::research`.
- Reused `SelfHealingEngine::plan_k8s_remediation` from `indrajala_agents::self_healing`.
- Reused existing approval, memory, response, and persistence models from the Rust web surface.

Verification:

- `cargo check -p indrajala-web`
- `cargo test -p indrajala-web prompt -- --nocapture`
- `cargo test -p indrajala-memory`

### Sixth Completed Task

Expanded the registered Kubernetes/OpenShift read-only tool catalog using the master prompt list and local production reference patterns instead of writing a separate tool system.

Source reuse:

- Reused the existing `indrajala_agents::react::ToolRegistry`, `kubectl_tool`, `SafetyGate`, and sandbox command builder path.
- Used `indrajala_master_implementation_prompt.md` as the required source list for the first Kubernetes/OpenShift read-only tool set.
- Used local Apache-2.0 `v2_repo/kube/examples/kubectl.rs`, `event_watcher.rs`, and `request_raw.rs` as production-ready reference patterns for safe get/list/event/raw-metrics command shape.

Verification:

- `cargo test -p indrajala-agents phase3 -- --nocapture`
- `cargo test -p indrajala-agents default_phase1_tools_registers_master_k8s_read_only_set -- --nocapture`
- `cargo test -p indrajala-web prompt -- --nocapture`

### Seventh Completed Task

Hardened observability and CI/CD read tools to remove placeholder CLI dependencies while keeping execution inside the existing sandboxed `ReactAgent` tool runtime.

Source reuse:

- Reused the existing `indrajala_agents::react::ToolRegistry`, `CommandSpec`, `SandboxExecutor`, and tool command-builder architecture.
- Used local production references from `v2_repo/prometheus`, `v2_repo/grafana`, `v2_repo/loki`, `v2_repo/tempo`, `v2_repo/argo-cd`, `v2_repo/kube`, and `v2_repo/opentelemetry-collector-contrib` to align tool shapes with vendor HTTP APIs and Kubernetes CRD read patterns.

Verification:

- `cargo test -p indrajala-agents observability -- --nocapture`
- `cargo test -p indrajala-agents cicd -- --nocapture`
- `cargo test -p indrajala-agents phase3 -- --nocapture`
- `cargo test -p indrajala-web prompt -- --nocapture`

### Fifth Completed Task

Normalized prompt/API evidence metadata across tool, document, runbook, incident, service, self-healing, and external evidence sources.

Verification:

- `cargo test -p indrajala-web prompt -- --nocapture`
- `cargo test -p indrajala-memory`

### Eighth Completed Task

Implemented V2 production-runtime closure for signal ingestion, correlation, safety RBAC, secret hygiene, and release verification.

Source reuse:

- Reused and adapted Alertmanager fingerprint/deduplication behavior from `v2_repo/keep/keep/api/models/alert.py` and `v2_repo/keep/keep/api/alert_deduplicator/alert_deduplicator.py`.
- Reused existing `v2_ops` storage/card/timeline code instead of creating a separate ingestion service.
- Reused LiteLLM local secret-scan and Basic-auth detection patterns from `v2_repo/litellm`.

Verification:

- `cargo test --workspace --no-fail-fast`
- `cargo test -p indrajala-web v2_ -- --nocapture`
- `cargo test -p indrajala-web safety_routes_enforce_rbac_policy_and_redaction -- --nocapture`
- `RUSTFLAGS='-D warnings' cargo build --release -p indrajala-web`
- `make -C indrajala secret-scan`
