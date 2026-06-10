/* ───────────────────────────────────────────────────────────────────────────
 * Counterfactual / Causal-Intervention Engine — the neural engine's real edge.
 * ───────────────────────────────────────────────────────────────────────────
 * Frontier LLMs reason backward from symptoms well, but they CANNOT reliably
 * predict the forward cascade of a specific infra action ("if I drain node-3,
 * what fails?") — that requires a deterministic causal model of operations.
 *
 * This engine encodes operator interventions → their downstream effects, with
 * severity, confidence, reversibility, and mitigation. Given a "what-if" it
 * returns a ranked impact forecast, flags IRREVERSIBLE actions, and proposes a
 * safe execution order. Pure-symbolic, no LLM, no hallucination.
 * ─────────────────────────────────────────────────────────────────────────── */

export type Severity = "info" | "low" | "medium" | "high" | "critical";

export interface Effect {
  effect: string;
  severity: Severity;
  confidence: number;       // 0..1
  mitigation: string;
  reversible: boolean;
}
export interface Intervention {
  id: string;
  match: RegExp;
  action: string;
  reversible: boolean;
  effects: Effect[];
  safeOrder?: string[];     // recommended pre-steps
}

const E = (effect: string, severity: Severity, confidence: number, mitigation: string, reversible = true): Effect =>
  ({ effect, severity, confidence, mitigation, reversible });

export const INTERVENTIONS: Intervention[] = [
  {
    id: "drain_node", match: /\b(drain|cordon)\s+(a\s+|the\s+)?node|drain\s+node|node.*drain/i,
    action: "Drain / cordon a node", reversible: true,
    safeOrder: ["Check remaining cluster capacity can fit the evicted pods", "Cordon first, then drain with --ignore-daemonsets", "Respect PodDisruptionBudgets"],
    effects: [
      E("All pods on the node are evicted and rescheduled", "high", 0.97, "Ensure other nodes have free CPU/memory before draining", true),
      E("Stateful pods (PVC-bound) may take minutes to reattach volumes elsewhere", "medium", 0.8, "Verify the StorageClass supports cross-node attach (RWX or re-bind)", true),
      E("Brief unavailability for single-replica workloads", "high", 0.75, "Scale critical Deployments to ≥2 replicas across nodes first", true),
      E("If capacity is insufficient, evicted pods go Pending → outage", "critical", 0.6, "Add a node or scale down non-critical workloads before draining", true),
      E("PodDisruptionBudget can block the drain (stuck)", "low", 0.5, "Check `kubectl get pdb -A`; relax temporarily if needed", true),
    ],
  },
  {
    id: "delete_namespace", match: /\bdelete\s+(the\s+)?namespace|namespace.*delete|kubectl delete ns/i,
    action: "Delete a namespace", reversible: false,
    safeOrder: ["Back up all resources: `kubectl get all,cm,secret,pvc -n <ns> -o yaml > backup.yaml`", "Confirm no PVCs hold data you need", "Double-check the namespace name"],
    effects: [
      E("EVERY resource in the namespace is destroyed (deployments, services, configmaps, secrets)", "critical", 0.99, "Export a full backup first — there is no undo", false),
      E("Bound PVCs (and their data) are deleted if reclaimPolicy=Delete", "critical", 0.85, "Set reclaimPolicy=Retain or snapshot volumes BEFORE deleting", false),
      E("Dependent services in other namespaces lose their endpoints", "high", 0.7, "Map cross-namespace dependencies first", true),
      E("Finalizers can leave the namespace stuck in Terminating", "low", 0.4, "Remove stuck finalizers manually if it hangs", true),
    ],
  },
  {
    id: "delete_pvc", match: /\bdelete\s+(the\s+)?(pvc|persistentvolumeclaim|volume|pv)\b|pvc.*delete/i,
    action: "Delete a PVC / volume", reversible: false,
    effects: [
      E("Underlying data is permanently lost if reclaimPolicy=Delete", "critical", 0.95, "Snapshot the volume first; or set reclaimPolicy=Retain", false),
      E("Pods mounting the PVC will fail to start / crash", "high", 0.9, "Stop or reschedule the consuming workloads first", true),
    ],
  },
  {
    id: "scale_zero", match: /\bscale\s+(down\s+)?(to\s+)?0\b|scale.*zero|kubectl scale.*--replicas=0/i,
    action: "Scale a workload to zero", reversible: true,
    effects: [
      E("The service becomes fully unavailable (no pods)", "high", 0.95, "Confirm nothing depends on it during the window", true),
      E("In-flight requests fail; queues/backlogs build up", "medium", 0.7, "Drain traffic at the ingress/LB first", true),
      E("HPA may immediately scale it back up if min>0", "low", 0.5, "Also set HPA minReplicas=0 or pause the HPA", true),
    ],
  },
  {
    id: "delete_deployment", match: /\bdelete\s+(the\s+)?(deployment|deploy|statefulset|daemonset)\b/i,
    action: "Delete a workload", reversible: true,
    effects: [
      E("All its pods terminate → the service goes down", "high", 0.95, "Keep the manifest (`kubectl get deploy X -o yaml`) to redeploy", true),
      E("Dependent services error until it's restored", "high", 0.75, "Notify/redirect dependents; redeploy from stored manifest", true),
    ],
  },
  {
    id: "apply_netpol", match: /\b(apply|add|create)\s+(a\s+)?network\s?policy|networkpolicy/i,
    action: "Apply a NetworkPolicy", reversible: true,
    effects: [
      E("Once ANY NetworkPolicy selects a pod, all non-allowed traffic is DENIED by default", "high", 0.9, "Explicitly allow existing required ingress/egress (incl. DNS to kube-system)", true),
      E("DNS resolution can break if egress to CoreDNS isn't allowed", "high", 0.7, "Add an egress rule to UDP/TCP 53 → kube-system", true),
    ],
  },
  {
    id: "upgrade_cluster", match: /\b(upgrade|update)\s+(the\s+)?(cluster|control.?plane|kubernetes|ocp|openshift|k8s)\b/i,
    action: "Upgrade the cluster / control plane", reversible: false,
    safeOrder: ["Back up etcd", "Read the version skew + deprecation notes", "Upgrade control plane before workers, one minor at a time"],
    effects: [
      E("Deprecated APIs may break workloads still using them", "high", 0.8, "Scan manifests for removed apiVersions before upgrading", true),
      E("Control-plane↔worker version skew during the rollout", "medium", 0.7, "Keep skew within ±1 minor; upgrade workers promptly", true),
      E("Rollback of a completed control-plane upgrade is often NOT supported", "critical", 0.85, "Snapshot etcd; validate in a staging cluster first", false),
    ],
  },
  {
    id: "restart_workload", match: /\b(restart|rollout restart|bounce|recreate)\s+(the\s+)?(pod|deployment|service|app|workload)/i,
    action: "Restart a workload", reversible: true,
    effects: [
      E("Brief unavailability for single-replica workloads during the restart", "medium", 0.7, "Use a RollingUpdate strategy with ≥2 replicas for zero-downtime", true),
      E("Connections are dropped; clients must reconnect", "low", 0.6, "Ensure clients retry; drain gracefully (terminationGracePeriod)", true),
    ],
  },
];

const SEV_RANK: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };

export interface CounterfactualForecast {
  matched: boolean;
  action?: string;
  reversible?: boolean;
  effects: Effect[];
  irreversible: Effect[];
  safeOrder?: string[];
  topRisk?: Effect;
}

/** Detect an intervention in the query and forecast its cascade. */
export function forecastIntervention(query: string): CounterfactualForecast {
  const hit = INTERVENTIONS.find((i) => i.match.test(query));
  if (!hit) return { matched: false, effects: [], irreversible: [] };
  const effects = [...hit.effects].sort(
    (a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity] || b.confidence - a.confidence,
  );
  return {
    matched: true,
    action: hit.action,
    reversible: hit.reversible,
    effects,
    irreversible: effects.filter((e) => !e.reversible),
    safeOrder: hit.safeOrder,
    topRisk: effects[0],
  };
}

/** Detect whether a prompt is asking a "what-if" / impact question. */
export function isCounterfactualQuery(query: string): boolean {
  return /\b(what (if|happens|will happen)|if i|if we|impact of|consequence|cascade|blast radius|safe to|risk of|before i|should i)\b/i.test(query)
    && INTERVENTIONS.some((i) => i.match.test(query));
}

/** Render a markdown impact briefing from a forecast. */
export function renderForecast(query: string, f: CounterfactualForecast): string {
  if (!f.matched || !f.action) return "";
  const sev = (s: Severity) => ({ critical: "🔴", high: "🟠", medium: "🟡", low: "🟢", info: "⚪" }[s]);
  const lines = f.effects.map((e) =>
    `- ${sev(e.severity)} **${e.effect}** _(${Math.round(e.confidence * 100)}% likely${e.reversible ? "" : " · IRREVERSIBLE"})_\n  ↳ *Mitigation:* ${e.mitigation}`,
  ).join("\n");
  let out = `## Impact Forecast — ${f.action}\n\n`;
  if (!f.reversible || f.irreversible.length) {
    out += `> ⚠️ **This action has IRREVERSIBLE effects.** ${f.irreversible.map((e) => e.effect).join("; ") || "Proceed only with backups."}\n\n`;
  }
  out += `**Predicted cascade (ranked by severity):**\n${lines}\n`;
  if (f.safeOrder?.length) {
    out += `\n## Safe execution order\n${f.safeOrder.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n`;
  }
  out += `\n_Forecast by the sovereign causal-intervention engine — deterministic, no LLM, grounded in operational cause→effect. Verify against your live cluster before acting._`;
  return out;
}
