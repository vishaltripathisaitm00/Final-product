// ui/aether-server/src/manifestTemplates.ts
//
// Canonical, SNE-compliant starter YAML for common Kubernetes kinds.
// The agentic loop calls `manifest_template` to fetch one of these
// instead of generating the structure from scratch — eliminates the
// "missing apiVersion/kind/metadata.name" class of failure entirely.
//
// Each template is built to pass the §0 invariants on first apply:
// non-root securityContext, requests+limits, pinned image, standard
// labels. The model fills in `name`, `namespace`, container image
// (with a real tag), ports, and any app-specific tweaks.

export type ManifestKind =
  | "deployment"
  | "statefulset"
  | "daemonset"
  | "service"
  | "ingress"
  | "configmap"
  | "secret"
  | "namespace"
  | "cronjob"
  | "horizontalpodautoscaler"
  | "networkpolicy"
  | "poddisruptionbudget"
  | "serviceaccount";

export interface ManifestTemplate {
  kind: ManifestKind;
  apiVersion: string;
  description: string;
  required_fields: string[];
  yaml: string;
}

const T: Record<ManifestKind, Omit<ManifestTemplate, "kind">> = {
  deployment: {
    apiVersion: "apps/v1",
    description: "Stateless workload. SNE-compliant: non-root, RO root FS, requests/limits, probes, standard labels.",
    required_fields: ["metadata.name", "metadata.namespace", "spec.template.spec.containers[0].image"],
    yaml: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
  labels:
    app.kubernetes.io/name: REPLACE_NAME
    app.kubernetes.io/managed-by: indrajala
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: REPLACE_NAME
  template:
    metadata:
      labels:
        app.kubernetes.io/name: REPLACE_NAME
    spec:
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: REPLACE_NAME
          image: REPLACE_IMAGE_WITH_PINNED_TAG  # e.g. nginx:1.27.4 — NEVER :latest
          ports:
            - containerPort: 80
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
              ephemeral-storage: 64Mi
            limits:
              cpu: 500m
              memory: 512Mi
              ephemeral-storage: 256Mi
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities:
              drop: ["ALL"]
          livenessProbe:
            tcpSocket:
              port: 80
            initialDelaySeconds: 5
            periodSeconds: 10
          readinessProbe:
            tcpSocket:
              port: 80
            initialDelaySeconds: 5
            periodSeconds: 10
`,
  },
  statefulset: {
    apiVersion: "apps/v1",
    description: "Stateful workload with stable network identity + per-pod PVCs.",
    required_fields: ["metadata.name", "metadata.namespace", "spec.serviceName"],
    yaml: `apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
  labels:
    app.kubernetes.io/name: REPLACE_NAME
    app.kubernetes.io/managed-by: indrajala
spec:
  serviceName: REPLACE_NAME
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: REPLACE_NAME
  template:
    metadata:
      labels:
        app.kubernetes.io/name: REPLACE_NAME
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: REPLACE_NAME
          image: REPLACE_IMAGE_WITH_PINNED_TAG
          resources:
            requests: { cpu: 100m, memory: 128Mi, ephemeral-storage: 64Mi }
            limits:   { cpu: 500m, memory: 512Mi, ephemeral-storage: 256Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
`,
  },
  daemonset: {
    apiVersion: "apps/v1",
    description: "One pod per node — typically for log shippers / metrics agents.",
    required_fields: ["metadata.name", "metadata.namespace"],
    yaml: `apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
  labels:
    app.kubernetes.io/name: REPLACE_NAME
    app.kubernetes.io/managed-by: indrajala
spec:
  selector:
    matchLabels:
      app.kubernetes.io/name: REPLACE_NAME
  template:
    metadata:
      labels:
        app.kubernetes.io/name: REPLACE_NAME
    spec:
      containers:
        - name: REPLACE_NAME
          image: REPLACE_IMAGE_WITH_PINNED_TAG
          resources:
            requests: { cpu: 50m, memory: 64Mi, ephemeral-storage: 64Mi }
            limits:   { cpu: 200m, memory: 256Mi, ephemeral-storage: 128Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            runAsNonRoot: true
            capabilities: { drop: ["ALL"] }
`,
  },
  service: {
    apiVersion: "v1",
    description: "ClusterIP service — exposes a workload inside the cluster on a stable VIP.",
    required_fields: ["metadata.name", "metadata.namespace", "spec.selector"],
    yaml: `apiVersion: v1
kind: Service
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
  labels:
    app.kubernetes.io/name: REPLACE_NAME
    app.kubernetes.io/managed-by: indrajala
spec:
  type: ClusterIP
  selector:
    app.kubernetes.io/name: REPLACE_TARGET_WORKLOAD_NAME
  ports:
    - name: http
      port: 80
      targetPort: 80
      protocol: TCP
`,
  },
  ingress: {
    apiVersion: "networking.k8s.io/v1",
    description: "L7 routing. Requires an Ingress controller (nginx-ingress, traefik, etc.).",
    required_fields: ["metadata.name", "metadata.namespace", "spec.rules"],
    yaml: `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
  labels:
    app.kubernetes.io/managed-by: indrajala
spec:
  rules:
    - host: REPLACE_HOSTNAME  # e.g. app.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: REPLACE_SERVICE_NAME
                port: { number: 80 }
`,
  },
  configmap: {
    apiVersion: "v1",
    description: "Plaintext key/value configuration.",
    required_fields: ["metadata.name", "metadata.namespace"],
    yaml: `apiVersion: v1
kind: ConfigMap
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
data:
  REPLACE_KEY: REPLACE_VALUE
`,
  },
  secret: {
    apiVersion: "v1",
    description: "Secret reference. The operator must supply real values out-of-band — NEVER paste plaintext credentials.",
    required_fields: ["metadata.name", "metadata.namespace"],
    yaml: `apiVersion: v1
kind: Secret
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
type: Opaque
# stringData is forbidden by SNE invariant 0.5 — reference an existing
# Secret created by SealedSecrets / ExternalSecrets / Vault CSI instead.
`,
  },
  namespace: {
    apiVersion: "v1",
    description: "Isolation boundary. Auto-paired with a default-deny NetworkPolicy by SNE §0.4.",
    required_fields: ["metadata.name"],
    yaml: `apiVersion: v1
kind: Namespace
metadata:
  name: REPLACE_NAME
  labels:
    app.kubernetes.io/managed-by: indrajala
`,
  },
  cronjob: {
    apiVersion: "batch/v1",
    description: "Time-scheduled batch workload.",
    required_fields: ["metadata.name", "metadata.namespace", "spec.schedule"],
    yaml: `apiVersion: batch/v1
kind: CronJob
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
spec:
  schedule: "*/15 * * * *"  # every 15 min
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: REPLACE_NAME
              image: REPLACE_IMAGE_WITH_PINNED_TAG
              command: ["REPLACE_COMMAND"]
              resources:
                requests: { cpu: 50m, memory: 64Mi, ephemeral-storage: 64Mi }
                limits:   { cpu: 200m, memory: 256Mi, ephemeral-storage: 128Mi }
              securityContext:
                allowPrivilegeEscalation: false
                readOnlyRootFilesystem: true
                runAsNonRoot: true
                capabilities: { drop: ["ALL"] }
`,
  },
  horizontalpodautoscaler: {
    apiVersion: "autoscaling/v2",
    description: "Scales a Deployment / StatefulSet between minReplicas and maxReplicas based on CPU / memory.",
    required_fields: ["metadata.name", "metadata.namespace", "spec.scaleTargetRef.name"],
    yaml: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: REPLACE_TARGET_DEPLOYMENT
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
`,
  },
  networkpolicy: {
    apiVersion: "networking.k8s.io/v1",
    description: "Default-deny ingress+egress. Edit `ingress`/`egress` to open specific flows.",
    required_fields: ["metadata.name", "metadata.namespace"],
    yaml: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
  ingress: []
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
      ports:
        - { protocol: UDP, port: 53 }
        - { protocol: TCP, port: 53 }
`,
  },
  poddisruptionbudget: {
    apiVersion: "policy/v1",
    description: "Caps simultaneous voluntary pod disruptions for an HA workload.",
    required_fields: ["metadata.name", "metadata.namespace", "spec.selector"],
    yaml: `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
spec:
  minAvailable: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: REPLACE_TARGET_WORKLOAD_NAME
`,
  },
  serviceaccount: {
    apiVersion: "v1",
    description: "ServiceAccount for workload identity and SCC binding.",
    required_fields: ["metadata.name", "metadata.namespace"],
    yaml: `apiVersion: v1
kind: ServiceAccount
metadata:
  name: REPLACE_NAME
  namespace: REPLACE_NAMESPACE
  labels:
    app.kubernetes.io/name: REPLACE_NAME
    app.kubernetes.io/managed-by: indrajala
`,
  },
};

export function listManifestTemplates(): Array<{ kind: ManifestKind; apiVersion: string; description: string }> {
  return (Object.keys(T) as ManifestKind[]).map((k) => ({ kind: k, apiVersion: T[k].apiVersion, description: T[k].description }));
}

export function getManifestTemplate(kind: string): ManifestTemplate | null {
  const normal = kind.toLowerCase().replace(/[^a-z]/g, "") as ManifestKind;
  if (!(normal in T)) return null;
  return { kind: normal, ...T[normal] };
}

// ─── Validation ─────────────────────────────────────────────────────────
//
// Run BEFORE forwarding kubectl_apply to Rust. Returns either ok=true OR
// a structured complaint with the exact missing fields and a remediation
// snippet so the LLM can resubmit on the next iteration.

export interface ManifestValidation {
  ok: boolean;
  reason?: string;
  missing_fields?: string[];
  doc_index?: number;
  suggested_template?: string;
  hint?: string;
}

export function validateManifestYaml(yamlText: string): ManifestValidation {
  if (!yamlText || !yamlText.trim()) {
    return {
      ok: false,
      reason: "manifest_empty",
      hint: "Pass a non-empty YAML string. To get a starter, call `manifest_template` with the target kind.",
    };
  }
  // Lightweight per-document scan — full YAML parse happens in Rust.
  const docs = yamlText.split(/^---\s*$/m).map((d) => d.trim()).filter(Boolean);
  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i]!;
    const apiVersion = doc.match(/^\s*apiVersion\s*:\s*(\S.*)$/m)?.[1]?.trim();
    const kind = doc.match(/^\s*kind\s*:\s*(\S.*)$/m)?.[1]?.trim();
    const name = doc.match(/^\s*name\s*:\s*(\S.*)$/m)?.[1]?.trim();
    const missing: string[] = [];
    if (!apiVersion) missing.push("apiVersion");
    if (!kind) missing.push("kind");
    if (!name) missing.push("metadata.name");
    if (missing.length > 0) {
      const hintKind = kind ?? "deployment";
      const tpl = getManifestTemplate(hintKind);
      return {
        ok: false,
        reason: "manifest_missing_required_fields",
        doc_index: i,
        missing_fields: missing,
        suggested_template: tpl?.yaml,
        hint: `Doc ${i + 1} is missing: ${missing.join(", ")}. Call manifest_template(kind="${hintKind}") to get a clean starter, fill in REPLACE_* placeholders, and retry. NEVER apply a manifest without all three of apiVersion/kind/metadata.name.`,
      };
    }
  }
  return { ok: true };
}
