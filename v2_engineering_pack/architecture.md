# Indrajala Architecture

## 1. Product definition

Indrajala is a universal autonomous operations platform for connected, proxy, hybrid, and disconnected environments. It continuously observes platforms, learns from documentation and human operations, creates Kanban stories, assigns multi-agent swarms, tests fixes in scalable sandboxes, requests approval, applies remediation safely, watches recovery, rolls back when needed, and learns successful/failure patterns.

## 2. Core loop

```text
Observe
→ Detect
→ Correlate
→ Create Story
→ Spin Agent Swarm
→ Fetch Docs/KCS/Runbooks
→ Investigate
→ Generate Fix
→ Test in Sandbox
→ Request Approval
→ Apply
→ Watch
→ Rollback if Needed
→ Learn
→ Improve Future Automation
```

## 3. High-level architecture

```text
Users / Operators / SRE / DevOps / Platform Teams
  ↓
Indrajala Web UI
  ├── AI Command Center
  ├── Autonomous Kanban Board
  ├── Agents View
  ├── Sandbox View
  ├── Approvals
  ├── Root Cause Graph
  ├── Learning Studio
  ├── Model Control Center
  └── Audit Replay
  ↓
Rust API Gateway
  ↓
Indrajala Master Control Plane
  ├── Neural Engine
  ├── Signal Ingestion
  ├── Correlation Engine
  ├── Story Generator
  ├── Kanban Adapter
  ├── Agent Swarm Engine
  ├── Workflow Orchestrator
  ├── Sandbox Manager
  ├── Tool Gateway
  ├── Policy Shield
  ├── Approval Gate
  ├── Remediation Cortex
  ├── Rollback Guardian
  ├── Recovery Watcher
  ├── Knowledge Acquisition Engine
  ├── Model Router
  ├── Learning Engine
  ├── Audit Service
  └── Notification Service
  ↓
External / reused services
  ├── Plane
  ├── Temporal
  ├── OPA
  ├── Vault
  ├── Keycloak
  ├── Qdrant
  ├── MinIO/S3
  ├── Prometheus
  ├── Loki
  ├── Tempo
  ├── Grafana
  ├── OpenTelemetry Collector
  ├── KEDA
  ├── Argo CD
  ├── Langfuse
  ├── LiteLLM / Ollama / vLLM
  └── Novu
```

## 4. Main Rust workspace layout

```text
indrajala/
├── apps/
│   ├── web/                         # Main UI shell
│   └── admin-console/               # Optional operator/debug console
├── crates/
│   ├── api-server/                  # Axum HTTP API and auth middleware
│   ├── neural-engine/               # Main observe-detect-correlate-act loop
│   ├── signal-ingestion/            # Alerts, logs, metrics, events ingestion
│   ├── correlation-engine/          # Deduplication, topology and RCA hints
│   ├── story-generator/             # Converts correlated signals to Kanban cards
│   ├── kanban-adapter/              # Plane integration abstraction
│   ├── agent-core/                  # Agent trait, messages, task state
│   ├── agent-swarm-engine/          # Agent scaling, assignment, failover
│   ├── workflow-orchestrator/       # Temporal client and workflow launcher
│   ├── sandbox-manager/             # Creates sandbox jobs and sessions
│   ├── tool-gateway/                # Kubernetes/OpenShift/GitOps/Cloud tools
│   ├── policy-engine/               # OPA wrapper + semantic risk scoring
│   ├── approval-engine/             # Human approval workflows
│   ├── remediation-engine/          # Safe remediation execution
│   ├── rollback-engine/             # Rollback packages and execution
│   ├── verification-engine/         # Recovery watch and health verification
│   ├── knowledge-engine/            # RAG, docs, KCS, runbook ingestion
│   ├── graph-engine/                # Root Cause Graph and dependency graph
│   ├── model-router/                # Local/cloud model routing and benchmarking
│   ├── learning-engine/             # Success/failure pattern memory
│   ├── redaction-engine/            # Secrets/PII masking
│   ├── audit-service/               # Immutable audit events
│   └── notification-service/        # Novu/Slack/Teams/email adapters
├── infra/
│   ├── docker-compose.dev.yml
│   ├── helm/
│   ├── openshift/
│   └── k8s/
└── docs/
```

## 5. Core services and responsibilities

### API Gateway
Use Rust Axum. Responsibilities:
- Auth validation through Keycloak/OIDC.
- Tenant/user/project context.
- API routing to all Indrajala services.
- Streaming updates for agent/card progress.
- Request validation and audit envelope.

### Neural Engine
Responsibilities:
- Main decision loop.
- Convert signals into work.
- Trigger workflows.
- Keep cards and platform state updated.
- Maintain health scores and automation maturity.

### Signal Ingestion
Accepts:
- Alertmanager webhooks.
- Grafana alerts.
- Kubernetes/OpenShift events.
- Prometheus metrics queries.
- Loki logs queries.
- Tempo traces queries.
- CI/CD events.
- Argo CD app sync events.
- GitHub/GitLab webhooks.
- Human command observations.

### Story Generator
Creates AI-enriched Kanban cards with:
- Title.
- Severity.
- Affected cluster/namespace/service.
- Evidence.
- Root-cause hypothesis.
- Acceptance criteria.
- Agent plan.
- Risk score.
- Suggested fix.
- Rollback plan.

### Agent Swarm Engine
Creates multiple agents per task based on severity, confidence, complexity, blast radius, and urgency.

### Sandbox Manager
Creates isolated execution:
- Code runner.
- Shell runner.
- Kubernetes read-only runner.
- Browser runner.
- Security scanner.
- Test runner.
- Terraform/Ansible runner.

### Tool Gateway
No agent may call real systems directly. Every tool call passes through:
1. Schema validation.
2. Redaction.
3. Risk scoring.
4. OPA policy decision.
5. Approval check.
6. Execution.
7. Audit.

### Policy Shield
Uses OPA/Rego plus Rust semantic risk scoring.

### Approval Gate
Creates approval requests with:
- Action.
- Reason.
- Evidence.
- Affected resources.
- Expected impact.
- Sandbox result.
- Rollback plan.
- Approver identity.

### Remediation Cortex
Executes only approved safe actions.
Prefer GitOps via Argo CD for production.

### Rollback Guardian
Prepares rollback before apply and triggers rollback if recovery fails.

### Knowledge Engine
Ingests URLs, docs, KCS, PDFs, Git repos, runbooks, tickets, logs, command histories.
Supports connected/proxy/disconnected modes.

### Learning Engine
Learns successful and failed operation patterns from telemetry, command history, approval outcomes, and postmortems.

## 6. Environment modes

### Connected Mode
Internet allowed, public docs allowed, external LLM optional.

### Proxy Mode
All external fetches through enterprise proxy, allowlisted domains, authenticated docs supported.

### Disconnected Mode
No internet, local models only, offline documentation bundles, internal KB only.

### Hybrid Secure Mode
Local/private first, external fetch only with approval, sensitive data never leaves environment.

## 7. Platform expert adapters

Each adapter implements:

```text
discover()
collect_health()
collect_events()
collect_logs()
collect_metrics()
detect_topology()
diagnose()
plan_fix()
dry_run()
apply_fix()
verify()
rollback()
```

Adapters to implement:
- OpenShift.
- Vanilla Kubernetes.
- Rancher/RKE/RKE2.
- VMware Tanzu.
- EKS.
- AKS.
- GKE.
- K3s.
- vSphere.
- Linux host.
- Argo CD.
- Helm.
- Terraform.
- Ansible.
- Prometheus.
- Loki.
- Tempo.
- Grafana.
- Jira/ServiceNow.
- GitHub/GitLab.

## 8. Safety invariants

- No direct production mutation by agents.
- Read-only by default.
- Dry-run where possible.
- Approval required for risky production changes.
- Rollback plan required before apply.
- Watch recovery after apply.
- Auto-rollback if health worsens and policy allows.
- Audit every model call, tool call, policy decision, approval, command, and output.
- Redact secrets before storing or learning.
- External fetch must respect environment mode and allowlist.
