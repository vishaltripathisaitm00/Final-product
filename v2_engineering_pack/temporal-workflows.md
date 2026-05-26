# Temporal Workflows for Indrajala

## 1. Why Temporal

Use Temporal for every long-running, background, retryable, and approval-waiting task. This gives durable execution even if workers restart.

## 2. Workflow IDs

Use deterministic IDs:

```text
incident-{card_id}
fix-{card_id}
sandbox-test-{card_id}
apply-{card_id}
rollback-{card_id}
learning-{card_id}
```

## 3. Main workflow: IncidentRemediationWorkflow

```text
IncidentRemediationWorkflow(card_id)
  1. Load card and correlated signals
  2. Move card to Investigating
  3. Spawn triage agent
  4. Collect evidence from metrics/logs/traces/events/deployments
  5. Fetch relevant docs/KCS/runbooks/prior incidents
  6. Generate RCA hypotheses
  7. Review hypotheses
  8. If confidence low, spawn more agents
  9. Generate fix plan
  10. Prepare rollback package
  11. Run sandbox/staging test
  12. Policy check
  13. If approval required, wait for approval
  14. Apply remediation
  15. Watch recovery
  16. If bad, rollback
  17. Generate postmortem
  18. Store learning pattern
  19. Close card
```

## 4. Activities

```text
normalize_signals
correlate_signals
create_or_update_card
spawn_agent
collect_prometheus_metrics
collect_loki_logs
collect_tempo_traces
collect_k8s_events
collect_deployment_changes
fetch_knowledge
retrieve_similar_incidents
generate_rca
generate_fix_plan
prepare_rollback
run_sandbox_test
run_policy_check
create_approval_request
wait_for_approval
apply_remediation
watch_recovery
execute_rollback
generate_postmortem
store_learning_pattern
send_notification
write_audit_event
```

## 5. Approval handling

Temporal workflow pauses while approval is pending.

```text
approval_id = create_approval_request()
wait_for_signal("approval_decision")
if approved: continue
if rejected: move card to blocked/rejected and notify
if expired: escalate
```

## 6. Recovery watch workflow

```text
RecoveryWatchWorkflow(card_id, remediation_id)
  baseline = capture_health_baseline()
  for N minutes:
      check rollout status
      check pod readiness
      check error rate
      check latency
      check restart count
      check alert state
      if health worsens beyond threshold:
          trigger RollbackWorkflow
          return failed
  return recovered
```

## 7. Rollback workflow

```text
RollbackWorkflow(card_id, rollback_package_id)
  verify rollback package exists
  policy check rollback action
  execute rollback
  watch rollback recovery
  update card
  notify humans
  store failed remediation memory
```

## 8. Coding task workflow

```text
CodeTaskWorkflow(task_id)
  create Kanban card
  clone repo snapshot
  spawn Planner Agent
  spawn Code Agent
  spawn Test Agent
  spawn Security Agent
  spawn Reviewer Agent
  generate patch
  run tests
  run security scan
  if passed: open PR
  attach artifacts
  write summary
```

## 9. Knowledge sync workflow

```text
KnowledgeSyncWorkflow(source_id)
  fetch source through internet/proxy/offline bundle
  parse content
  clean noise
  detect platform/version
  chunk documents
  embed chunks
  extract entities and commands
  generate Q&A examples
  generate runbook candidates
  evaluate quality
  publish to knowledge pack
```

## 10. Model discovery workflow

```text
ModelDiscoveryWorkflow()
  scan common endpoints
  list Ollama tags
  list OpenAI-compatible models
  run small health prompt
  store endpoint/model
  benchmark capabilities
  update model routes
```

## 11. Retry policy

Use aggressive retry for transient telemetry/API failures.
Use limited retry for tool execution.
Never retry dangerous production mutations blindly.

Suggested:
- Read-only telemetry: 3 retries.
- Knowledge fetch: 3 retries with backoff.
- Sandbox jobs: 1 retry.
- Production apply: no automatic retry unless policy explicitly allows.
- Rollback: retry according to rollback policy, then escalate.

## 12. Workflow-to-card mapping

Every major workflow emits card events:
- started.
- evidence collected.
- hypothesis generated.
- fix planned.
- sandbox passed/failed.
- approval requested.
- remediation applied.
- recovery verified.
- rollback executed.
- postmortem ready.
- learning stored.
