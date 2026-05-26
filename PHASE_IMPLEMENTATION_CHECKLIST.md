# Indrajala Implementation Checklist — Complete Phase by Phase

## ✅ Phase 1: Foundation (DONE)
- [x] Rust workspace with 80+ crates
- [x] Core domain models (ops_models.rs, agent_models.rs)
- [x] API layer with handlers (web crate)
- [x] Database migrations
- [x] Error handling and logging

## ✅ Phase 2: Orchestrator Core (DONE)
- [x] Agent trait (agent_models.rs)
- [x] Agent registry
- [x] Tool trait
- [x] Intent router (HIGH PRIORITY)
- [x] Agent router (HIGH PRIORITY)
- [x] Workflow engine (HIGH PRIORITY)
- [x] Prompt builder (HIGH PRIORITY)
- [x] Response style engine (partial in core/src/response_style.rs)

## ✅ Phase 4: Safety Engine (JUST COMPLETED)
- [x] Risk classifier (L0-L5)
- [x] Policy enforcement (requires_approval rules)
- [x] Forbidden command blocker
- [x] Redaction engine
- [x] Audit trail

## ✅ Phase 8: Approval Engine (JUST COMPLETED)
- [x] Approval request creation
- [x] Approval workflow (Pending → Approved/Rejected → Executed)
- [x] Approval store
- [x] Status tracking

## NEXT (DO IN THIS ORDER)

### 1. CREATE API HANDLERS (TODAY)
- Create /api/v1/safety/* endpoints for policy evaluation
- Create /api/v1/approvals/* endpoints for approval workflow
- Create /api/v1/audit/* endpoints for audit trails
- Test all endpoints

### 2. INTEGRATE ORCHESTRATOR (TODAY)
- Integrate SafetyEngine into request flow
- Integrate ApprovalEngine into execution gate
- Add RedactionEngine before response
- Add audit logging to every action

### 3. BUILD INTENT ROUTER (TODAY/TOMORROW)
- ML-based or regex-based intent classification
- Map message → Intent enum
- Tests for all intent types

### 4. IMPLEMENT TOOLS (TOMORROW)
- All Kubernetes read-only tools (20+)
- Observability tools (Prometheus, Loki, etc.)
- CI/CD tools (GitHub, ArgoCD, Helm)
- Tool input validation
- Tool output parsing

### 5. BUILD RESPONSE STYLES (TOMORROW)
- Beginner, DevOps, SRE, IncidentCommander, Executive, Developer, Security, CommandsOnly
- Evidence injection
- Risk/rollback formatting

### 6. MEMORY & RAG (NEXT WEEK)
- User preferences
- Team preferences
- Service memory
- RAG search

### 7. SELF-HEALING (NEXT WEEK)
- 10 healing workflows
- Recovery verification

### 8. SELF-EVOLUTION (NEXT WEEK)
- Learning candidates
- Improvement suggestions

## EXECUTION RULES (FROM MASTER PROMPT)

1. **Modular** — Don't build one monolithic chatbot
2. **Strong typing** — Rust + serde for all contracts
3. **Safety first** — All actions through SafetyEngine
4. **Never expose secrets** — RedactionEngine mandatory
5. **No auto-destructive** — L3+ requires approval
6. **Every tool audited** — Log user, intent, tool, input, output, risk, approval
7. **Evidence-grounded** — Low confidence = state it clearly
8. **Risk + approval + rollback** — Production remediation needs all three
9. **No silent changes** — Human review for policy/prompt/auto-heal changes
10. **No fake success** — Clear failures with next steps
11. **All tested** — Unit + integration + policy + simulation + e2e
12. **Observable** — Tracing, metrics, logs, dashboards

## API ENDPOINTS NEEDED (TODAY)

```
POST   /api/v1/safety/evaluate        — Evaluate action against policy
POST   /api/v1/safety/redact          — Redact secrets from text

POST   /api/v1/approvals              — Create approval request
GET    /api/v1/approvals/pending      — List pending approvals
POST   /api/v1/approvals/{id}/approve — Approve a request
POST   /api/v1/approvals/{id}/reject  — Reject a request

GET    /api/v1/audit                  — List audit entries
GET    /api/v1/audit/{id}             — Get specific audit entry
```

## CRITICAL: NO SKIPPING

These must be perfect before moving forward:
1. Safety engine tests pass (policy rules correct)
2. Approval engine tests pass (workflow correct)
3. API handlers work
4. Audit trail complete
5. Redaction works (no secrets in logs/responses)

Then test the full flow:
```
User message → Intent detection → Agent selection → Context collection
→ Tool execution → Safety check → Approval gate → Response generation
→ Audit logging
```

---
Last Updated: NOW
