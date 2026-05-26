# Indrajala Solo Developer MVP Roadmap

## Golden rule

Build the control plane first. Do not start by building every adapter or every agent. Make one complete loop work end-to-end.

## Phase 0: Foundation

Deliverables:
- Rust workspace.
- Axum API server.
- PostgreSQL schema migrations.
- Docker Compose for Postgres, Redis, Temporal, OPA, Qdrant, MinIO.
- Basic UI shell.
- Keycloak optional in dev.

Acceptance:
- API runs.
- DB migrations apply.
- Can create a card manually.
- Can start a workflow manually.

## Phase 1: Autonomous Kanban MVP

Reuse:
- Plane as board base or custom minimal UI if Plane integration takes too long.

Build:
- Kanban adapter.
- Incident board template.
- Card creation API.
- Card timeline.
- Card evidence attachment.

Acceptance:
- POST /signals/ingest creates a Signal Inbox card.
- Card moves between columns through API.

## Phase 2: Signal ingestion and story generation

Build:
- Alertmanager webhook.
- Kubernetes event webhook/import.
- Simple correlation key: cluster + namespace + service + alertname.
- Story generator using local model or rule-based fallback.

Acceptance:
- Multiple noisy alerts become one incident story.
- Card includes severity, affected service, evidence, acceptance criteria.

## Phase 3: Model Control Center MVP

Build:
- Auto-detect Ollama at localhost:11434.
- Connect OpenAI-compatible endpoint.
- Store model capabilities.
- Basic benchmark: JSON validity, log summary, Kubernetes YAML understanding.

Acceptance:
- UI/API lists local models.
- Model route can be set for story generation and RCA.

## Phase 4: OpenShift/Kubernetes read-only investigation

Use:
- kube-rs.

Build tools:
- get pods.
- describe pod.
- get events.
- get logs.
- get deployment.
- rollout status.

Acceptance:
- Investigation workflow can collect pod/events/log evidence.
- Evidence attaches to card.
- RCA Agent generates hypothesis.

## Phase 5: Temporal workflow integration

Build:
- IncidentRemediationWorkflow skeleton.
- Activities for collect evidence, generate RCA, update card.
- Agent run records.

Acceptance:
- Workflow survives restart.
- Card timeline shows workflow/agent progress.

## Phase 6: Sandbox MVP

Build:
- Sandbox job API.
- Docker or Kubernetes Job runner.
- stdout/stderr capture.
- artifact upload to MinIO.
- basic allow/block command rules.

Acceptance:
- Test Agent can run a safe command in sandbox.
- Results attach to card.

## Phase 7: Policy Shield MVP

Use:
- OPA.

Build:
- Policy check before tool calls.
- Risk score.
- decision: allow/deny/approval_required.

Acceptance:
- Read-only command allowed.
- Production rollout restart requires approval.
- Dangerous shell denied.

## Phase 8: Approval Gate

Build:
- Approval object.
- Approval UI/card section.
- Approve/reject endpoints.
- Temporal workflow waits for approval signal.

Acceptance:
- Workflow pauses for approval.
- Approved action continues.
- Rejected action stops and card updates.

## Phase 9: Safe remediation MVP

Start with only one safe action:
- rollout restart in non-prod.
- production only with approval.

Build:
- Prepare rollback package.
- Apply approved action.
- Watch rollout status.
- Watch pod readiness.

Acceptance:
- Approved restart executes.
- Recovery Watcher verifies pods ready.
- Card moves to Resolved or Rollback.

## Phase 10: Rollback Guardian MVP

Build:
- Capture pre-state.
- Rollback command for deployment rollout undo.
- Trigger rollback on failed rollout or worsening health.

Acceptance:
- Failed remediation triggers rollback in staging.
- Failed pattern is stored.

## Phase 11: Learning Studio MVP

Build:
- URL ingestion.
- PDF/Markdown upload.
- Parse/chunk/embed into Qdrant.
- Knowledge pack creation.
- RAG retrieval for RCA Agent.

Acceptance:
- Upload OpenShift runbook.
- RCA Agent cites retrieved runbook chunks.

## Phase 12: Operations Learning MVP

Build:
- Observed command API.
- Redaction engine.
- Before/after state capture.
- Outcome classifier.
- Success/failure pattern table.

Acceptance:
- Successful manual command becomes a learned pattern.
- Future similar card references the pattern.

## Phase 13: Scalable worker MVP

Add:
- KEDA.
- Redis/NATS queue.
- Separate worker deployments.

Acceptance:
- 20 sandbox jobs spawn multiple worker replicas.
- Workers scale down after queue drains.

## Phase 14: Product hardening

Add:
- Keycloak/OIDC.
- Vault secret references.
- Audit hash chain.
- Network policies.
- Role-based approvals.
- Prompt injection detection.
- Langfuse tracing.

## Phase 15: Expand platform adapters

Order:
1. OpenShift.
2. Vanilla Kubernetes.
3. Rancher/RKE2.
4. Argo CD.
5. Helm.
6. Terraform.
7. Ansible.
8. EKS/AKS/GKE.
9. VMware Tanzu/vSphere.

## Phase 16: Advanced capabilities

- Root Cause Graph.
- Multi-agent critical incident swarm.
- Runbook-to-Agent compiler.
- CodeOps background tasks.
- SecOps and FinOps agents.
- Disconnected docs bundle.
- Fine-tuning dataset export.

## First killer demo

Demo scenario:
1. Alert: payment-api pods CrashLoopBackOff.
2. Indrajala creates incident card.
3. Agents collect pod logs/events/deployment changes.
4. RCA: missing env var after ConfigMap change.
5. Fix plan generated.
6. Sandbox/staging test passes.
7. Approval requested.
8. User approves.
9. Indrajala applies fix.
10. Recovery Watcher verifies health.
11. Postmortem generated.
12. Pattern stored for future.
