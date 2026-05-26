# Indrajala Secure Execution Fabric

## 1. Purpose

The sandbox protects real systems from model errors, unsafe commands, malicious inputs, prompt injection, runaway code, and risky automation.

Every agent action that runs code, commands, tests, browsers, Kubernetes actions, Terraform, Ansible, or scripts must pass through the Secure Execution Fabric.

## 2. Architecture

```text
Agent Swarm
  ↓
Tool Gateway / Sandbox Manager
  ↓
Policy Shield + Risk Scorer
  ↓
Sandbox Scheduler
  ↓
Queue / Temporal Task Queue
  ↓
KEDA-scaled Worker Pools
  ├── code-runner
  ├── test-runner
  ├── shell-runner
  ├── k8s-readonly-runner
  ├── browser-runner
  ├── security-runner
  ├── terraform-runner
  └── ansible-runner
  ↓
Kubernetes Jobs / gVisor / Kata / Firecracker
  ↓
Artifacts + Logs + Audit
```

## 3. Sandbox types

| Type | Purpose | Default network |
|---|---|---|
| code | Run generated code snippets | no_network |
| test | Build/test repo patches | restricted |
| shell | Safe shell diagnostics | restricted |
| kubernetes | Read-only or approved cluster commands | cluster_api_only |
| browser | Internet/proxy browsing | internet_or_proxy_only |
| terraform | terraform validate/plan/apply with approval | restricted |
| ansible | ansible --check/apply with approval | restricted |
| security | trivy/falco/static scans | restricted |

## 4. Isolation levels

MVP:
- Kubernetes Jobs.
- Docker containers for local dev.
- No host mounts.
- No Docker socket mount.
- Read-only root filesystem where possible.
- CPU/memory/time limits.

Production:
- gVisor or Kata Containers.
- NetworkPolicy per sandbox namespace.
- Separate service accounts.
- Vault short-lived credentials.
- Per-tenant namespaces.

High-security:
- Firecracker microVM worker pools.
- No persistent writable storage.
- Strong egress allowlists.

## 5. Worker pools

```text
sandbox-worker-code      min 0 max 100
sandbox-worker-test      min 0 max 200
sandbox-worker-browser   min 0 max 30
sandbox-worker-k8s       min 1 max 50
sandbox-worker-security  min 0 max 100
sandbox-worker-terraform min 0 max 30
sandbox-worker-ansible   min 0 max 30
```

Use KEDA to scale based on queue depth.

## 6. Kubernetes Job template

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: indrajala-sandbox-{{job_id}}
  namespace: indrajala-sandbox
  labels:
    app: indrajala
    component: sandbox-job
    tenant: "{{tenant_id}}"
spec:
  backoffLimit: 1
  ttlSecondsAfterFinished: 600
  template:
    spec:
      restartPolicy: Never
      serviceAccountName: indrajala-sandbox-readonly
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: runner
          image: indrajala/sandbox-runner:latest
          imagePullPolicy: IfNotPresent
          env:
            - name: JOB_ID
              value: "{{job_id}}"
            - name: SANDBOX_TYPE
              value: "{{sandbox_type}}"
          resources:
            requests:
              cpu: "500m"
              memory: "512Mi"
            limits:
              cpu: "2"
              memory: "2Gi"
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
```

## 7. Command allow/block rules

Allowed read commands:
```text
ls, cat, grep, awk, sed, jq
kubectl get/describe/logs
oc get/describe/logs
helm template
terraform fmt/validate/plan
ansible-playbook --check
```

Blocked:
```text
rm -rf /
mkfs
dd
shutdown/reboot
curl | bash
wget | sh
chmod -R 777
kubectl delete namespace
oc delete project
terraform apply without approval
ansible-playbook apply without approval
kubectl/oc patch production without approval
```

## 8. Network modes

```text
no_network
internet_only
proxy_only
cluster_api_only
internal_readonly
internal_limited
full_internal_approval
```

Default:
- Code execution: no_network.
- Browser: proxy_only or internet_only.
- Kubernetes diagnostics: cluster_api_only.
- Production actions: cluster_api_only + approval.

## 9. Workspace model

```text
/workspace
  /input        read-only
  /repo         writable copy for this agent only
  /artifacts    output reports, diffs, logs
  /tmp          ephemeral
```

Never share writable workspace between agents.

For coding tasks:
1. Clone repo or checkout snapshot.
2. Create branch per task.
3. Agent writes patch.
4. Test agent applies patch in separate sandbox.
5. Reviewer reviews diff.
6. Supervisor creates PR.

## 10. Output capture

Capture:
- stdout.
- stderr.
- exit code.
- resource usage.
- artifacts.
- test reports.
- generated patches.
- security reports.

Store logs/artifacts in MinIO/S3. Store references in PostgreSQL.

## 11. Sandbox lifecycle

```text
queued
scheduled
starting
running
completed
failed
timeout
cancelled
cleaned
```

Always clean workspace after TTL unless retention policy says otherwise.

## 12. Required checks before real execution

Before production apply:
- Policy decision.
- Risk score.
- Approval status.
- Dry-run/sandbox result.
- Rollback package prepared.
- Health baseline captured.
- Change window checked.
- Blast radius calculated.
