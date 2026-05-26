# Indrajala Deployment and Helm Plan

## 1. Namespaces

```text
indrajala-system       core API, neural engine, workers
indrajala-sandbox      sandbox jobs and runner pods
indrajala-observability prometheus/loki/tempo/grafana/otel if bundled
indrajala-security     opa/vault/keycloak if bundled
indrajala-data         postgres/redis/qdrant/minio for dev or small install
```

In production, managed PostgreSQL/Object Storage/Keycloak/Vault may be external.

## 2. Helm chart layout

```text
charts/indrajala/
├── Chart.yaml
├── values.yaml
├── templates/
│   ├── api-server-deployment.yaml
│   ├── neural-engine-deployment.yaml
│   ├── agent-control-plane-deployment.yaml
│   ├── workflow-worker-deployment.yaml
│   ├── sandbox-manager-deployment.yaml
│   ├── sandbox-worker-code-deployment.yaml
│   ├── sandbox-worker-test-deployment.yaml
│   ├── sandbox-worker-k8s-deployment.yaml
│   ├── sandbox-worker-browser-deployment.yaml
│   ├── sandbox-worker-security-deployment.yaml
│   ├── services.yaml
│   ├── ingress.yaml
│   ├── serviceaccounts.yaml
│   ├── roles.yaml
│   ├── rolebindings.yaml
│   ├── networkpolicies.yaml
│   ├── configmaps.yaml
│   ├── secrets.yaml
│   ├── keda-scaledobjects.yaml
│   └── pdb.yaml
```

## 3. Component replicas

Initial production defaults:

```yaml
apiServer:
  replicas: 3
neuralEngine:
  replicas: 2
agentControlPlane:
  replicas: 2
workflowWorkers:
  replicas: 3
sandboxManager:
  replicas: 2
policyEngine:
  replicas: 2
modelRouter:
  replicas: 2
```

Sandbox workers:

```yaml
sandboxWorkers:
  code:
    minReplicas: 0
    maxReplicas: 100
  test:
    minReplicas: 0
    maxReplicas: 200
  k8s:
    minReplicas: 1
    maxReplicas: 50
  browser:
    minReplicas: 0
    maxReplicas: 30
  security:
    minReplicas: 0
    maxReplicas: 100
```

## 4. KEDA scaling

Scale by queue length:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: sandbox-worker-code
spec:
  scaleTargetRef:
    name: sandbox-worker-code
  minReplicaCount: 0
  maxReplicaCount: 100
  triggers:
    - type: redis
      metadata:
        address: redis.indrajala-data.svc.cluster.local:6379
        listName: sandbox.code
        listLength: "5"
```

Use NATS/Kafka/Redis/Temporal queues depending on final design.

## 5. Service accounts

```text
indrajala-api-sa
indrajala-neural-engine-sa
indrajala-sandbox-readonly-sa
indrajala-sandbox-diagnostic-sa
indrajala-sandbox-staging-remediate-sa
indrajala-prod-remediate-sa
```

Production write service account must be tightly scoped and approval-gated.

## 6. RBAC model

Read-only:
- get/list/watch pods, deployments, events, services, routes, configmaps metadata.
- logs access.

Diagnostic:
- read-only plus exec only in explicitly allowed diagnostic pods if needed.

Staging remediation:
- patch/restart/scale in staging namespaces.

Production remediation:
- only approved resource kinds and namespaces.
- no namespace/project deletion.
- no secrets read except approved context.

## 7. NetworkPolicies

Default deny in sandbox namespace.
Allow only:
- API server to required services.
- Sandbox k8s runner to cluster API.
- Browser runner to proxy/internet allowlist.
- Workers to artifact store and control plane.

## 8. Secrets

Use Vault for:
- kubeconfigs.
- cloud credentials.
- Git tokens.
- model API keys.
- proxy credentials.

Kubernetes secrets should contain only bootstrap references where possible.

## 9. Observability

Every service emits OpenTelemetry traces/metrics/logs.

Dashboards:
- Agent run latency.
- Sandbox queue depth.
- Sandbox failures.
- Tool-call risk distribution.
- Approval wait time.
- Remediation success rate.
- Rollback count.
- Model cost/latency.
- RAG retrieval quality.

## 10. Deployment stages

Local dev:
- docker-compose.
- local PostgreSQL/Redis/Qdrant/MinIO.
- Ollama.

Single cluster dev:
- Helm install core.
- KEDA optional.
- local models optional.

Enterprise:
- HA API.
- external PostgreSQL.
- external Vault/Keycloak if available.
- gVisor/Kata sandbox runtime.
- Argo CD integration.
- disconnected/proxy knowledge sync.

## 11. Upgrade and rollback

Indrajala itself should be deployed through GitOps.
Use Argo CD for:
- Indrajala core upgrades.
- rollback of Indrajala services.
- environment promotion.

## 12. Resource quotas

Per tenant/project:
- max parallel agent runs.
- max sandbox jobs.
- max CPU/memory.
- max model tokens.
- max external fetches.
- max knowledge indexing jobs.
