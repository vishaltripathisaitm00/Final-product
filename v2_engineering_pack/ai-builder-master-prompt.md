# Master AI Builder Prompt for Indrajala v2

You are building Indrajala, a governed autonomous neural operations platform. Build it as a production-grade, secure, scalable, Rust-based control plane that reuses mature open-source systems wherever possible. Do not build everything from scratch.

## Product mission

Indrajala observes platforms in real time, correlates signals, creates Kanban stories, spins multi-agent swarms, fetches documentation/KCS/runbooks through internet/proxy/disconnected sources, investigates issues, generates fixes, tests them in scalable sandboxes, requests approval, applies safe remediation, watches recovery, rolls back if needed, and learns successful/failure patterns.

## Non-negotiable requirements

1. Rust backend with modular workspace.
2. Built-in autonomous Kanban board using Plane or Plane-like adapter.
3. Multi-agent swarm engine.
4. Scalable sandbox execution fabric.
5. Temporal durable workflows.
6. KEDA autoscaling for worker pools.
7. OPA policy checks for all risky actions.
8. Vault for secrets.
9. Keycloak/OIDC for auth.
10. OpenTelemetry/Prometheus/Loki/Tempo/Grafana observability.
11. Qdrant vector memory.
12. Model router supporting Ollama, vLLM, llama.cpp, LM Studio, LiteLLM, OpenAI-compatible endpoints.
13. Local model auto-discovery and benchmarking.
14. Learning Studio for URLs/docs/KCS/PDFs/runbooks/Git/logs/uploads.
15. Connected/proxy/disconnected environment modes.
16. Redaction and privacy protection for command/output learning.
17. OpenShift/Kubernetes-first tools, then Rancher/Tanzu/EKS/AKS/GKE/VMware/cloud expansion.
18. Approval before risky production changes.
19. Rollback package before apply.
20. Recovery watcher after apply.
21. Immutable audit trail.

## Reuse strategy

Use directly:
- Temporal for durable workflows.
- KEDA for autoscaling.
- OPA for policy.
- Vault for secrets.
- Keycloak for auth.
- Argo CD for GitOps apply/rollback.
- Prometheus/Loki/Tempo/Grafana/OpenTelemetry for observability.
- Qdrant for vector DB.
- Langfuse for LLM observability.
- Novu for notifications.

Fork/customize:
- Plane for Kanban.
- Optionally Open WebUI for AI command center UX.

Study/reference:
- Dify for AI workflows, RAG, model provider UX.
- Keep for AIOps alert workflows.
- Backstage for service catalog.
- RAGFlow for RAG ingestion UX.
- Firecrawl/Crawl4AI/Unstructured/Tika for docs ingestion.
- gVisor/Kata/Firecracker for sandbox isolation.

## Initial folder structure

Create:

```text
indrajala/
├── apps/web
├── crates/api-server
├── crates/neural-engine
├── crates/signal-ingestion
├── crates/correlation-engine
├── crates/story-generator
├── crates/kanban-adapter
├── crates/agent-core
├── crates/agent-swarm-engine
├── crates/workflow-orchestrator
├── crates/sandbox-manager
├── crates/tool-gateway
├── crates/policy-engine
├── crates/approval-engine
├── crates/remediation-engine
├── crates/rollback-engine
├── crates/verification-engine
├── crates/knowledge-engine
├── crates/graph-engine
├── crates/model-router
├── crates/learning-engine
├── crates/redaction-engine
├── crates/audit-service
├── crates/notification-service
├── infra/docker-compose.dev.yml
├── infra/helm
└── docs
```

## Build sequence

### Step 1: Foundation
Implement Rust Axum API, PostgreSQL migrations, Redis queue, Temporal client, OPA client, Qdrant client, MinIO artifact store.

### Step 2: Kanban
Implement `kanban-adapter` with create/update/card timeline/evidence/artifacts. Connect to Plane or an internal temporary board API.

### Step 3: Signals
Implement `/signals/ingest`. Normalize alert/event/log/metric/Git/CI payloads. Correlate by platform/service/namespace/resource/time window.

### Step 4: Story generator
Generate incident stories with title, severity, affected resources, evidence, acceptance criteria, initial RCA hypothesis, suggested agents.

### Step 5: Model router
Auto-detect Ollama and OpenAI-compatible endpoints. Store models and capabilities. Route story/RCA/log/code tasks to best available model.

### Step 6: Agent core
Implement AgentRun, AgentMessage, AgentRole, AgentState. Add Supervisor, Planner, Evidence, RCA, Fix, Test, Risk, Approval, Remediation, Recovery, Rollback, Reporter agents.

### Step 7: Temporal workflows
Implement IncidentRemediationWorkflow with card state updates and agent activities.

### Step 8: OpenShift/Kubernetes read-only tools
Using kube-rs, implement get pods, get events, get logs, describe pod, get deployment, rollout status.

### Step 9: Sandbox MVP
Create sandbox job API and runner. Run safe commands in Kubernetes Job or Docker. Capture logs/artifacts.

### Step 10: Policy and approval
Run all tool calls through policy-engine. If approval_required, create approval and wait for decision.

### Step 11: Remediation and rollback
Implement one safe remediation first: rollout restart or GitOps patch in non-prod. Add rollback package and watcher.

### Step 12: Learning Studio
Ingest URLs/PDF/Markdown/runbooks. Parse, chunk, embed, store in Qdrant, retrieve during RCA.

### Step 13: Operations learning
Capture human command input/output after redaction. Store success/failure patterns based on before/after telemetry.

### Step 14: Scaling
Add KEDA worker autoscaling. Split sandbox worker pools by type.

### Step 15: Hardening
Add auth, RBAC, Vault, audit hash chain, network policies, prompt injection detection, model evaluation, dashboards.

## Safety requirements

Before any production mutation:
- Policy decision must not be deny.
- Approval must be present if required.
- Risk score must be shown.
- Rollback package must exist.
- Health baseline must be captured.
- Sandbox/dry-run result must be attached if possible.
- Audit event must be written.
- Recovery Watcher must start after apply.

## Output expected from implementation

Create a working MVP where:
1. Alert webhook creates a Kanban card.
2. Agents investigate using Kubernetes/OpenShift read-only tools.
3. RCA is generated with evidence.
4. Fix plan is generated.
5. Sandbox test runs.
6. Approval is requested.
7. Approved safe action applies.
8. Recovery is watched.
9. Rollback triggers on failure.
10. Postmortem and learning pattern are stored.

## Quality gates

- All APIs typed and validated.
- All tool inputs schema-validated.
- All model outputs parsed and checked.
- All commands redacted before storing.
- All risky actions audited.
- Unit tests for policy, routing, story generation, redaction.
- Integration tests for one full incident workflow.
- Load test with 100 concurrent sandbox jobs.
- Security test for prompt injection and secret leakage.

## Do not do

- Do not let agents call production directly.
- Do not store secrets in DB.
- Do not train on raw unredacted command outputs.
- Do not rely on one model.
- Do not rebuild Kanban, auth, workflow engine, vector DB, observability, or secrets from scratch.
- Do not enable full autonomy in production by default.

## Final result

Indrajala must feel like a team of senior DevOps, SRE, platform, security, FinOps, and automation engineers working in parallel inside governed sandboxes, continuously maintaining platform health.
