# Plane to Indrajala Autonomous Kanban Customization

## 1. Why Plane

Plane provides an existing production-grade project/issue management base. Use it instead of building Kanban from scratch.

## 2. Fork strategy

```bash
cd indrajala/services
git clone https://github.com/makeplane/plane.git indrajala-board
cd indrajala-board
git remote rename origin upstream
git remote add origin <your-private-repo-url>
```

Keep upstream remote to pull fixes if license and customization strategy allow.

## 3. Rebranding

Change labels:
- Plane → Indrajala Board.
- Issues → Stories.
- Projects → Platforms/Products.
- Cycles → Incident Windows/Sprints.
- Modules → Workstreams.

## 4. Board types

Create board templates:

### Incident Board
Columns:
```text
Signal Inbox
Triaged
Investigating
RCA Found
Fix Planning
Sandbox Testing
Approval Needed
Approved
Applying Fix
Recovery Watch
Resolved
Postmortem
Learning
```

### Engineering Board
Columns:
```text
Backlog
Ready
Planning
Coding
Testing
Review
Approval
Deploying
Watching
Done
```

### Automation Board
Columns:
```text
Candidate
Designing
Workflow Generated
Policy Review
Sandbox Test
Enabled in Dev
Enabled in Staging
Approved for Prod
Active
Needs Review
```

## 5. Card types

Add/represent through custom fields:
- incident.
- alert.
- remediation.
- code_fix.
- approval.
- rollback.
- postmortem.
- automation.
- security_finding.
- cost_optimization.

## 6. Indrajala custom fields

```text
severity
priority
autonomy_level
risk_score
affected_cluster
affected_namespace
affected_service
platform_type
slo_impact
blast_radius
root_cause_hypothesis
suggested_fix
rollback_plan
sandbox_status
approval_status
agent_status
workflow_id
incident_id
correlation_id
knowledge_pack
```

## 7. Card detail page additions

Left panel:
- Status.
- Severity.
- Owner.
- Platform.
- Affected resources.
- SLO impact.
- Risk score.

Middle panel:
- Story description.
- Evidence.
- Agent timeline.
- RCA hypotheses.
- Fix plan.
- Test results.
- Rollout results.
- Recovery watch.

Right panel:
- Approval buttons.
- Rollback button.
- Linked alerts.
- Related incidents.
- Artifacts.
- Audit replay.

## 8. AI card creation

Neural Engine creates cards from correlated signals:

```text
Alert + logs + metrics + events + deployment change
→ One correlated incident story
→ Card created
→ Workflow started
→ Agents assigned
```

Example title:
```text
CRITICAL: payment-api CrashLoopBackOff after ConfigMap rollout
```

## 9. AI-generated acceptance criteria

Incident card example:
```text
- payment-api pods are Ready
- no CrashLoopBackOff for 15 minutes
- p95 latency below 300ms
- 5xx rate below 0.5%
- Alertmanager alert resolved
- rollback plan documented
```

## 10. Automated column movement

Card movement must be controlled by workflow events:

```text
Signal Inbox → Triaged: correlation complete
Triaged → Investigating: workflow started
Investigating → RCA Found: hypothesis confidence high enough
RCA Found → Fix Planning: fix agent assigned
Fix Planning → Sandbox Testing: plan generated
Sandbox Testing → Approval Needed: test passed and action risky
Approval Needed → Approved: human approved
Approved → Applying Fix: remediation started
Applying Fix → Recovery Watch: action completed
Recovery Watch → Resolved: health verified
Resolved → Postmortem: reporter started
Postmortem → Learning: pattern stored
```

## 11. Integration pattern

Do not let Neural Engine depend directly on Plane internals. Create `kanban-adapter`:

```text
create_card()
update_card_status()
add_evidence()
add_agent_event()
add_approval_request()
attach_artifact()
link_cards()
```

If Plane is replaced later, only adapter changes.

## 12. Required UI additions

- Agent swarm live timeline.
- Sandbox job logs.
- Approval panel.
- Risk explanation panel.
- Rollback readiness status.
- Recovery watch metrics.
- RCA graph preview.
- Learning memory summary.
