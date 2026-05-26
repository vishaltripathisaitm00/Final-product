# Indrajala Agent Swarm Design

## 1. Principle

Indrajala must not rely on one agent for one complex task. It must spin up a swarm based on severity, complexity, confidence, and blast radius.

## 2. Agent roles

| Agent | Responsibility |
|---|---|
| Supervisor Agent | Owns full task, final decision, coordination |
| Planner Agent | Breaks work into subtasks and acceptance criteria |
| Triage Agent | Classifies severity, owner, impact, SLO relevance |
| Evidence Agent | Collects metrics/logs/traces/events/deployment data |
| Platform Expert Agent | Uses platform-specific adapter and docs |
| Kubernetes/OpenShift Agent | Cluster diagnosis and safe commands |
| Rancher/Tanzu/EKS/AKS/GKE Agent | Platform-specific variants |
| Root Cause Agent | Builds hypotheses from evidence |
| Research Agent | Fetches docs, KCS, runbooks, prior incidents |
| Code Agent | Writes code, YAML, Helm, Terraform, Ansible patches |
| Test Agent | Runs builds/tests/sandbox validation |
| Security Agent | CVEs, secrets, RBAC, unsafe actions, prompt injection |
| Risk Agent | Calculates blast radius and approval need |
| Approval Agent | Builds approval package |
| Remediation Agent | Executes approved actions through Tool Gateway |
| Recovery Watcher Agent | Watches SLOs, pods, logs, errors after apply |
| Rollback Guardian Agent | Applies rollback if recovery fails |
| Reviewer Agent | Reviews hypotheses, plans, patches, tool arguments |
| Reporter Agent | Writes final RCA, postmortem, PR notes, learning records |
| FinOps Agent | Cost analysis and waste detection |
| Compliance Agent | Change, audit, evidence, policy requirements |

## 3. Agent task states

```text
queued
planning
running
heartbeat_missing
failed
retrying
replaced
completed
review_failed
correction_running
approved
rejected
escalated
```

## 4. Agent scaling logic

Small task:
```text
Supervisor + Executor + Reviewer
```

Medium task:
```text
Supervisor + Planner + Evidence + Platform + Fix + Test + Reviewer
```

High severity task:
```text
Incident Commander
+ multiple Evidence Agents
+ Platform Expert Agents
+ Logs/Metrics/Trace Agents
+ Change/GitOps Agent
+ RCA Agent
+ Fix Planner
+ Sandbox Test Agent
+ Risk Agent
+ Approval Agent
+ Remediation Agent
+ Recovery Watcher
+ Rollback Guardian
+ Reporter
```

Critical outage:
- One agent per affected service.
- One logs agent per critical namespace/service.
- One metrics agent per major service/domain.
- Independent reviewer agents for conflicting hypotheses.
- Dedicated rollback guardian before any production change.

## 5. Agent spawn decision

Inputs:
- Severity.
- SLO impact.
- Number of affected services.
- Number of clusters/namespaces.
- Business criticality.
- Confidence score.
- Evidence conflict score.
- Risk score.
- Time since incident started.

Rules:
```text
If severity = critical and confidence < 80%, spawn additional evidence agents.
If evidence conflicts, spawn independent reviewer agents.
If production mutation is planned, spawn Risk + Rollback + Approval agents.
If many services are affected, spawn per-service evidence agents.
If code change is needed, spawn Code + Test + Security + Reviewer agents.
```

## 6. Agent communication schema

```json
{
  "message_id": "msg_123",
  "task_id": "task_001",
  "card_id": "card_001",
  "from_agent": "planner",
  "to_agent": "openshift-agent",
  "message_type": "subtask_assignment",
  "objective": "Collect pod, event, and deployment evidence from namespace payments",
  "constraints": ["read-only", "production", "do not mutate resources"],
  "expected_output": ["evidence_json", "confidence", "next_recommendation"],
  "deadline_seconds": 300
}
```

Message types:
- subtask_assignment.
- tool_request.
- tool_result.
- evidence_report.
- hypothesis_report.
- fix_plan.
- review_request.
- review_result.
- approval_request.
- approval_result.
- remediation_result.
- rollback_result.
- learning_record.

## 7. Self-correction loop

```text
Agent produces result
↓
Schema validation
↓
Policy validation
↓
Sandbox/test execution when applicable
↓
Reviewer Agent check
↓
If rejected: Correction Agent fixes
↓
Repeat until pass or retry limit
↓
Escalate if unresolved
```

## 8. Failover

- Each agent sends heartbeat.
- Missing heartbeat triggers retry.
- Repeated failure triggers replacement agent.
- Replacement agent gets full context from workflow state and card timeline.
- If multiple failures occur, escalate to Supervisor and human.

## 9. Agent memory

Agents use:
- Current card context.
- Retrieved docs/KCS/runbooks.
- Prior incident patterns.
- Success/failure memory.
- Platform topology graph.
- Current telemetry.

Agents must not use stale memory if live evidence contradicts it.

## 10. Hard governance rules

- Only Supervisor can mark a user task complete.
- Only Planner can create official subtasks.
- Only Sandbox Scheduler can allocate sandboxes.
- Only Tool Gateway can execute tools.
- Only Policy Shield can allow/deny risky actions.
- Only humans or pre-approved policy can approve production actions.
- Only Rollback Guardian can trigger automatic rollback.
