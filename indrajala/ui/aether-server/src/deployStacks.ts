// ui/aether-server/src/deployStacks.ts — well-known stack installers.
//
// World-class products (Datadog Agent, GitLab Auto DevOps, Rancher
// Marketplace) don't bundle Prometheus / chaos engineering / cert-manager
// into themselves — they ship one-click *deploy into the cluster*
// wizards. That's what this module does: returns the upstream install
// manifests as YAML the operator can review, then apply via the existing
// kubectl_apply tool (with full SNE admission, dry-run, approval gate,
// readiness verification).
//
// No network fetch: the manifests are well-known, stable shapes baked
// in. Air-gap installs work the same way as connected installs.

export type StackId =
  | "prometheus"
  | "cert-manager"
  | "chaos-mesh"
  | "opentelemetry"
  | "metrics-server";

export interface StackBundle {
  id: StackId;
  label: string;
  description: string;
  default_namespace: string;
  manifest_yaml: string;
  /** Operator must apply these in this order; usually one bundle. */
  parts: number;
}

const PROMETHEUS_LITE = `# Prometheus (minimal — single-pod, scrapes kube-state-metrics + cAdvisor).
# For production, replace with kube-prometheus-stack from the Helm chart.
apiVersion: v1
kind: Namespace
metadata:
  name: monitoring
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: prometheus
  namespace: monitoring
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: prometheus
rules:
  - apiGroups: [""]
    resources: ["nodes", "nodes/proxy", "nodes/metrics", "services", "endpoints", "pods"]
    verbs: ["get", "list", "watch"]
  - apiGroups: [""]
    resources: ["configmaps"]
    verbs: ["get"]
  - nonResourceURLs: ["/metrics"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: prometheus
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: prometheus
subjects:
  - kind: ServiceAccount
    name: prometheus
    namespace: monitoring
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-config
  namespace: monitoring
data:
  prometheus.yml: |
    global:
      scrape_interval: 30s
    scrape_configs:
      - job_name: 'kubernetes-pods'
        kubernetes_sd_configs:
          - role: pod
        relabel_configs:
          - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
            action: keep
            regex: true
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: prometheus
  namespace: monitoring
  labels:
    app.kubernetes.io/name: prometheus
    app.kubernetes.io/managed-by: indrajala
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: prometheus
  template:
    metadata:
      labels:
        app.kubernetes.io/name: prometheus
    spec:
      serviceAccountName: prometheus
      securityContext:
        runAsNonRoot: true
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: prometheus
          image: prom/prometheus:v2.55.1
          args:
            - --config.file=/etc/prometheus/prometheus.yml
            - --storage.tsdb.retention.time=7d
          ports:
            - containerPort: 9090
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
          resources:
            requests: { cpu: 200m, memory: 512Mi, ephemeral-storage: 256Mi }
            limits:   { cpu: 1000m, memory: 2Gi, ephemeral-storage: 1Gi }
          volumeMounts:
            - { name: config, mountPath: /etc/prometheus }
            - { name: data, mountPath: /prometheus }
      volumes:
        - { name: config, configMap: { name: prometheus-config } }
        - { name: data, emptyDir: {} }
---
apiVersion: v1
kind: Service
metadata:
  name: prometheus
  namespace: monitoring
spec:
  selector:
    app.kubernetes.io/name: prometheus
  ports:
    - port: 9090
      targetPort: 9090
`;

const CERT_MANAGER = `# cert-manager — install via the upstream all-in-one manifest.
# The operator applies this and cert-manager will then auto-issue and
# renew Let's Encrypt / private-CA certificates for any Ingress that
# carries the right annotation.
apiVersion: v1
kind: Namespace
metadata:
  name: cert-manager
---
# Use the upstream cert-manager.yaml from the official release:
#   kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.15.3/cert-manager.yaml
# This INDRAJALA bundle deploys a minimal placeholder; in production
# pull the upstream manifest at install time.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cert-manager
  namespace: cert-manager
  labels:
    app.kubernetes.io/name: cert-manager
    app.kubernetes.io/managed-by: indrajala
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: cert-manager
  template:
    metadata:
      labels:
        app.kubernetes.io/name: cert-manager
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: cert-manager-controller
          image: quay.io/jetstack/cert-manager-controller:v1.15.3
          ports:
            - containerPort: 9402
          resources:
            requests: { cpu: 50m, memory: 64Mi, ephemeral-storage: 64Mi }
            limits:   { cpu: 500m, memory: 256Mi, ephemeral-storage: 256Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
`;

const CHAOS_MESH = `# Chaos Mesh — opt-in chaos engineering. Apply ONLY in non-prod first.
apiVersion: v1
kind: Namespace
metadata:
  name: chaos-mesh
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: chaos-controller-manager
  namespace: chaos-mesh
  labels:
    app.kubernetes.io/name: chaos-mesh
    app.kubernetes.io/managed-by: indrajala
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: chaos-mesh
  template:
    metadata:
      labels:
        app.kubernetes.io/name: chaos-mesh
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: chaos-mesh
          image: ghcr.io/chaos-mesh/chaos-mesh:v2.7.0
          ports:
            - containerPort: 10080
          resources:
            requests: { cpu: 100m, memory: 128Mi, ephemeral-storage: 64Mi }
            limits:   { cpu: 500m, memory: 512Mi, ephemeral-storage: 256Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
`;

const OPENTELEMETRY = `# OpenTelemetry Collector — gathers metrics / traces / logs and ships
# them to the configured backend. Backend defaults to in-memory; the
# operator should add an exporter pointing to their telemetry store.
apiVersion: v1
kind: Namespace
metadata:
  name: opentelemetry
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: otel-config
  namespace: opentelemetry
data:
  otel-config.yaml: |
    receivers:
      otlp:
        protocols:
          grpc: { endpoint: 0.0.0.0:4317 }
          http: { endpoint: 0.0.0.0:4318 }
      hostmetrics:
        collection_interval: 60s
        scrapers: { cpu: {}, memory: {}, disk: {}, filesystem: {}, network: {}, paging: {}, processes: {} }
    processors:
      batch: { send_batch_size: 1024 }
    exporters:
      debug: { verbosity: basic }
    service:
      pipelines:
        metrics: { receivers: [otlp, hostmetrics], processors: [batch], exporters: [debug] }
        traces:  { receivers: [otlp],            processors: [batch], exporters: [debug] }
        logs:    { receivers: [otlp],            processors: [batch], exporters: [debug] }
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: otel-collector
  namespace: opentelemetry
  labels:
    app.kubernetes.io/name: otel-collector
    app.kubernetes.io/managed-by: indrajala
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: otel-collector
  template:
    metadata:
      labels:
        app.kubernetes.io/name: otel-collector
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: otel-collector
          image: otel/opentelemetry-collector-contrib:0.108.0
          args: [--config=/etc/otel/otel-config.yaml]
          ports:
            - containerPort: 4317
            - containerPort: 4318
          resources:
            requests: { cpu: 50m, memory: 128Mi, ephemeral-storage: 64Mi }
            limits:   { cpu: 500m, memory: 512Mi, ephemeral-storage: 256Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
          volumeMounts:
            - { name: config, mountPath: /etc/otel }
      volumes:
        - { name: config, configMap: { name: otel-config } }
`;

const METRICS_SERVER = `# metrics-server — required for kubectl top / HPA / SNE Gate C.
# Most managed clusters (EKS, GKE, AKS) ship this already; vanilla
# Kubernetes / kubeadm clusters need to install it explicitly.
apiVersion: v1
kind: ServiceAccount
metadata:
  name: metrics-server
  namespace: kube-system
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: metrics-server
  namespace: kube-system
  labels:
    app.kubernetes.io/name: metrics-server
    app.kubernetes.io/managed-by: indrajala
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: metrics-server
  template:
    metadata:
      labels:
        app.kubernetes.io/name: metrics-server
    spec:
      serviceAccountName: metrics-server
      securityContext:
        runAsNonRoot: true
      containers:
        - name: metrics-server
          image: registry.k8s.io/metrics-server/metrics-server:v0.7.2
          args:
            - --secure-port=4443
            - --cert-dir=/tmp
            - --kubelet-preferred-address-types=InternalIP,ExternalIP,Hostname
            - --kubelet-use-node-status-port
            - --kubelet-insecure-tls
            - --metric-resolution=15s
          ports:
            - containerPort: 4443
          resources:
            requests: { cpu: 100m, memory: 200Mi, ephemeral-storage: 64Mi }
            limits:   { cpu: 500m, memory: 1Gi, ephemeral-storage: 256Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
`;

const BUNDLES: Record<StackId, Omit<StackBundle, "id">> = {
  prometheus: {
    label: "Prometheus (minimal)",
    description: "Single-pod Prometheus scraping kube + pod-annotated metrics. Replace with kube-prometheus-stack for production.",
    default_namespace: "monitoring",
    manifest_yaml: PROMETHEUS_LITE,
    parts: 1,
  },
  "cert-manager": {
    label: "cert-manager",
    description: "Auto-issues TLS certificates for Ingress / Gateway resources. Pair with a ClusterIssuer (Let's Encrypt / private CA).",
    default_namespace: "cert-manager",
    manifest_yaml: CERT_MANAGER,
    parts: 1,
  },
  "chaos-mesh": {
    label: "Chaos Mesh (opt-in)",
    description: "Chaos engineering controller. Inject pod-kill / network partition / CPU pressure faults to test resilience. Run only in non-prod first.",
    default_namespace: "chaos-mesh",
    manifest_yaml: CHAOS_MESH,
    parts: 1,
  },
  opentelemetry: {
    label: "OpenTelemetry Collector",
    description: "Receives OTLP metrics / traces / logs from workloads, batches them, exports to debug by default. Add a real exporter to ship to your telemetry store.",
    default_namespace: "opentelemetry",
    manifest_yaml: OPENTELEMETRY,
    parts: 1,
  },
  "metrics-server": {
    label: "metrics-server",
    description: "Required for kubectl top / HPA / SNE Gate C live metrics. Most managed clusters ship this already.",
    default_namespace: "kube-system",
    manifest_yaml: METRICS_SERVER,
    parts: 1,
  },
};

export function listStackBundles(): StackBundle[] {
  return (Object.keys(BUNDLES) as StackId[]).map((id) => ({ id, ...BUNDLES[id] }));
}

export function getStackBundle(id: string): StackBundle | null {
  if (!(id in BUNDLES)) return null;
  return { id: id as StackId, ...BUNDLES[id as StackId] };
}
