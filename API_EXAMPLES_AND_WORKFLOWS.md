# Indrajala Neural Engine — API Examples & Complete Workflows

## Safety & Governance Engine API

### 1. Evaluate Policy

**Request:**
```json
POST /api/v1/safety/evaluate
{
  "action": "scale-deployment",
  "environment": "prod",
  "is_read_only": false,
  "confidence": 0.85
}
```

**Response (L2 Low-Risk, Requires Approval):**
```json
{
  "allowed": true,
  "requires_approval": true,
  "risk_level": "L2-LowRiskProd",
  "reason": "Action 'scale-deployment' classified as L2-LowRiskProd",
  "confidence": 0.85,
  "blast_radius": "service-level (all replicas)",
  "rollback_available": true,
  "request_id": "550e8400-e29b-41d4-a716-446655440000"
}
```

### 2. Classify Risk

**Request:**
```json
POST /api/v1/safety/classify-risk
{
  "action": "delete-namespace",
  "target_environment": "prod",
  "is_read_only": false
}
```

**Response (L5 Forbidden):**
```json
{
  "risk_level": "L5-CriticalForbidden",
  "description": "FORBIDDEN - This operation cannot be executed",
  "requires_approval": true
}
```

### 3. Redact Secrets

**Request:**
```json
POST /api/v1/safety/redact
{
  "text": "The API token is ntn_abcdefghijklmnopqrstuvwx and password=super_secret123"
}
```

**Response:**
```json
{
  "original_length": 95,
  "redacted_text": "The API token=[REDACTED] and password=[REDACTED]",
  "redacted_length": 48,
  "secrets_found": 2
}
```

---

## Approval Workflow API

### 1. Create Approval Request

**Request:**
```json
POST /api/v1/approvals
{
  "tenant_id": "org-123",
  "requested_by": "ops-user@company.com",
  "action": "rollback-deployment",
  "risk_level": "L3",
  "environment": "prod",
  "command": "kubectl rollout undo deployment/payment-api",
  "evidence": [
    "Pod crash rate: 50% in last 5min",
    "Error logs: OOMKilled on memory allocation",
    "Metrics: CPU spiked to 90%"
  ],
  "rollback": "kubectl rollout undo deployment/payment-api --to-revision=2",
  "target_cluster": "prod-us-east-1",
  "target_namespace": "payments",
  "blast_radius": "all payment-api instances"
}
```

**Response:**
```json
{
  "id": "84d35ef8-9c2e-43e5-a0e3-6e7a2b8c5d9f",
  "tenant_id": "org-123",
  "requested_by": "ops-user@company.com",
  "action": "rollback-deployment",
  "risk_level": "L3-MediumRiskProd",
  "environment": "prod",
  "status": "pending",
  "created_at": "2026-05-25T23:55:48.991Z",
  "expires_at": "2026-05-26T23:55:48.991Z",
  "command": "kubectl rollout undo deployment/payment-api",
  "evidence": [
    "Pod crash rate: 50% in last 5min",
    "Error logs: OOMKilled on memory allocation",
    "Metrics: CPU spiked to 90%"
  ],
  "rollback": "kubectl rollout undo deployment/payment-api --to-revision=2",
  "blast_radius": "all payment-api instances"
}
```

### 2. List Pending Approvals

**Request:**
```json
POST /api/v1/approvals/pending
{
  "tenant_id": "org-123",
  "limit": 10
}
```

**Response:**
```json
{
  "total": 3,
  "approvals": [
    {
      "id": "84d35ef8-9c2e-43e5-a0e3-6e7a2b8c5d9f",
      "tenant_id": "org-123",
      "requested_by": "ops-user@company.com",
      "action": "rollback-deployment",
      "risk_level": "L3-MediumRiskProd",
      "environment": "prod",
      "status": "pending",
      "created_at": "2026-05-25T23:55:48.991Z",
      "expires_at": "2026-05-26T23:55:48.991Z",
      "command": "kubectl rollout undo deployment/payment-api",
      "evidence": [...],
      "rollback": "...",
      "blast_radius": "all payment-api instances"
    },
    ...
  ]
}
```

### 3. Approve Request

**Request:**
```json
POST /api/v1/approvals/84d35ef8-9c2e-43e5-a0e3-6e7a2b8c5d9f/approve
{
  "approver": "sre-manager@company.com"
}
```

**Response:**
```json
{
  "id": "84d35ef8-9c2e-43e5-a0e3-6e7a2b8c5d9f",
  "status": "approved",
  "approved_by": "sre-manager@company.com",
  "approved_at": "2026-05-25T23:56:30.123Z",
  ...
}
```

### 4. Reject Request

**Request:**
```json
POST /api/v1/approvals/84d35ef8-9c2e-43e5-a0e3-6e7a2b8c5d9f/reject
{
  "reason": "Insufficient evidence. Need more data on root cause before rollback."
}
```

**Response:**
```json
{
  "id": "84d35ef8-9c2e-43e5-a0e3-6e7a2b8c5d9f",
  "status": "rejected",
  "rejection_reason": "Insufficient evidence. Need more data on root cause before rollback.",
  ...
}
```

---

## Complete Request Flow Example

### Scenario: "payment-service is down in prod, check and tell me what to do"

```
1. USER MESSAGE
   ↓
   POST /api/v1/ai/respond
   {
     "user_id": "ops-user@company.com",
     "tenant_id": "org-123",
     "message": "payment-service is down in prod, check and tell me what to do",
     "cluster": "prod-us-east-1",
     "namespace": "payments",
     "environment": "prod"
   }

2. INTENT DETECTION
   Intent detected: "Remediate" (high confidence)
   ↓

3. AGENT SELECTION
   Agent selected: SRE Agent (handles production incidents)
   ↓

4. CONTEXT COLLECTION (Read-only tools)
   - get_pods → Found 3 payment-api pods, 1 CrashLoopBackOff
   - describe_pod → Pod: "payment-api-xyz", Error: "OOMKilled"
   - get_logs → Memory allocation failed
   - query_prometheus → Memory usage: 94% (above limit)
   - query_alertmanager → Alert: HighMemoryUsage firing
   ↓

5. SAFETY CHECK #1 (Read-only phase)
   POST /api/v1/safety/evaluate
   {
     "action": "get-pods",
     "environment": "prod",
     "is_read_only": true,
     "confidence": 1.0
   }
   → Response: allowed=true, requires_approval=false
   ✅ All read-only checks pass
   ↓

6. DIAGNOSIS WITH EVIDENCE
   Root cause: OOMKilled (pod memory exceeded limit)
   Confidence: 95% (logs + metrics agree)
   Evidence collected:
   - Pod events: OOMKilled
   - Logs: "java.lang.OutOfMemoryError"
   - Metrics: Memory spike to 94%
   - Past incidents: Similar issue 2 months ago
   ↓

7. RECOMMENDATIONS
   Safe checks first:
   - Check deployment resource limits
   - Check node memory availability
   - Check for memory leaks in logs
   ↓

8. GENERATE SUGGESTED ACTIONS
   Action 1: Increase memory limit
     Command: kubectl set resources deployment/payment-api -c payment-api --requests memory=2Gi --limits memory=4Gi
     Risk: L2-LowRiskProd (safe with HA replicas)
     Approval required: YES (production change)
   
   Action 2: Restart pod (with caution)
     Command: kubectl delete pod payment-api-xyz
     Risk: L1-SafeNonProd (in dev) but L3-MediumRiskProd (in prod)
     Approval required: YES (production change)
   ↓

9. SAFETY CHECK #2 (Before any action)
   POST /api/v1/safety/evaluate
   {
     "action": "increase-memory-limit",
     "environment": "prod",
     "is_read_only": false,
     "confidence": 0.95
   }
   → Response: allowed=true, requires_approval=true, risk=L2
   ✅ Action allowed but requires approval
   ↓

10. CREATE APPROVAL REQUEST
    POST /api/v1/approvals
    {
      "tenant_id": "org-123",
      "requested_by": "ops-user@company.com",
      "action": "increase-memory-limit",
      "risk_level": "L2",
      "environment": "prod",
      "command": "kubectl set resources deployment/payment-api -c payment-api --requests memory=2Gi --limits memory=4Gi",
      "evidence": [
        "Pod OOMKilled (memory exceeded limit 3Gi)",
        "Memory spike to 94% before crash",
        "Similar incident 2 months ago, resolved by increasing limits",
        "High confidence: 95% (logs + metrics + past incident)"
      ],
      "rollback": "kubectl set resources deployment/payment-api -c payment-api --requests memory=1Gi --limits memory=3Gi",
      "blast_radius": "all payment-api instances (with HA rollout)"
    }
    → Response: approval_id=84d35ef8-...
    ↓

11. RETURN ANSWER TO USER
    Response:
    {
      "summary": "payment-api is down due to OOMKilled - memory limit exceeded",
      "likely_cause": "Service memory leak or traffic spike causing memory exhaustion",
      "confidence": "High (95%)",
      "evidence": [
        "Pod status: OOMKilled",
        "Memory usage: 94% of 3Gi limit",
        "Root cause: Memory allocation failed"
      ],
      "safe_checks": [
        "✓ Checked deployment limits",
        "✓ Verified node memory available",
        "✓ Searched logs for memory leaks"
      ],
      "recommended_fix": "Increase memory limit from 3Gi to 4Gi",
      "risk": "L2-LowRiskProd",
      "approval_required": true,
      "approval_id": "84d35ef8-...",
      "rollback": "Can revert to previous limit if needed",
      "approval_card": {
        "action": "Increase memory limit",
        "target": "deployment/payment-api",
        "risk_level": "L2",
        "evidence": [...],
        "blast_radius": "all payment-api instances",
        "buttons": ["Approve", "Reject", "Request More Info"]
      }
    }
    ↓

12. HUMAN APPROVAL
    SRE clicks "Approve"
    POST /api/v1/approvals/84d35ef8-.../approve
    {
      "approver": "sre-manager@company.com"
    }
    ↓

13. EXECUTE ACTION
    Tool runtime executes:
    kubectl set resources deployment/payment-api -c payment-api --requests memory=2Gi --limits memory=4Gi
    ✓ Success
    ↓

14. VERIFY RECOVERY
    - Query pods again → All payment-api pods now Running
    - Query metrics → Memory usage stable at 60%
    - Query alertmanager → Alert cleared
    ✓ Service recovered
    ↓

15. GENERATE RCA & LEARNING
    RCA Draft:
    - Incident: payment-api OOMKilled
    - Root cause: Insufficient memory limit
    - Fix applied: Increased limit 3Gi → 4Gi
    - Resolution time: 3 minutes
    - Prevention: Monitor memory trends, set alerts at 75% threshold
    
    Learning candidate:
    - "When pod OOMKilled in prod with sufficient node memory,
       increase pod limit by 33% and monitor for 24h"
    - Confidence: High
    - Ready for approval to add to playbook
    ↓

16. AUDIT LOG
    Entry created:
    {
      "user_id": "ops-user@company.com",
      "action": "increase-memory-limit",
      "tool": "kubectl",
      "risk_level": "L2",
      "approved": true,
      "approval_id": "84d35ef8-...",
      "result": "success",
      "duration_seconds": 180,
      "evidence": [...]
    }
```

---

## Risk Level Matrix

| Risk | Environment | Requires Approval? | Examples |
|------|-------------|-----------------|----------|
| L0 | Any | ❌ No | get-pods, describe-pod, get-logs, get-metrics |
| L1 | Dev/Test/Stage | ❌ No | restart-pod, scale-deployment, create-ticket |
| L1 | Prod | ✅ Yes | Same actions but in production |
| L2 | Prod | ✅ Yes | Scale within pre-approved limits, restart with HA |
| L3 | Any | ✅ Yes | Rollout-restart, patch-config, change-HPA |
| L4 | Any | ✅ Yes | Drain-node, modify-firewall, modify-storage |
| L5 | Any | 🚫 BLOCKED | delete-namespace, delete-pvc, wipe-database |

---

## Implementation Checklist

- [x] Safety engine with L0-L5 classification
- [x] Approval workflow with full lifecycle
- [x] Redaction engine for secrets
- [x] Audit trail structures
- [x] API handlers for all endpoints
- [x] Database schema ready
- [x] Workspace and focused route tests passing
- [x] Intent router
- [x] Agent router
- [x] Workflow engine
- [x] Kubernetes tools
- [x] Full integration test coverage for V2/safety/backend mutation routes

---

**Reference: Master Prompt Section 11 (Approval Engine), Section 10 (Safety Engine)**
