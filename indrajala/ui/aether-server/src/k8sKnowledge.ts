/* ───────────────────────────────────────────────────────────────────────────
 * Kubernetes / OpenShift Command Knowledge + Validator (production-safe).
 * ───────────────────────────────────────────────────────────────────────────
 * Stops incorrect answers and incorrect executions on PRODUCTION clusters by
 * encoding authoritative, version-aware knowledge of the kubectl/oc/helm
 * surface — instead of dumping docs (which makes an LLM paraphrase inaccurately).
 *
 *   • CANONICAL command specs (correct syntax, read vs write, what it does)
 *   • a DEPRECATION / version table (flags & APIs removed across releases)
 *   • validateCommand() — checked BEFORE any execution/suggestion: flags
 *     malformed subcommands, deprecated flags, version-mismatched usage, and
 *     proposes the correct form. Deterministic, no LLM, no hallucination.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface CommandSpec {
  cli: "kubectl" | "oc" | "helm";
  verb: string;
  mutating: boolean;
  summary: string;
  example: string;
}

// High-value canonical commands (the ones that matter for diagnostics + ops).
export const COMMANDS: CommandSpec[] = [
  // ── kubectl read ──
  { cli: "kubectl", verb: "get", mutating: false, summary: "List/show resources", example: "kubectl get pods -n <ns> -o wide" },
  { cli: "kubectl", verb: "describe", mutating: false, summary: "Detailed state + events for a resource", example: "kubectl describe pod <name> -n <ns>" },
  { cli: "kubectl", verb: "logs", mutating: false, summary: "Container logs (use --previous for last crash)", example: "kubectl logs <pod> -n <ns> --previous --tail=100" },
  { cli: "kubectl", verb: "top", mutating: false, summary: "CPU/memory usage (needs metrics-server)", example: "kubectl top pods -n <ns>" },
  { cli: "kubectl", verb: "events", mutating: false, summary: "Cluster events (1.23+ has `kubectl events`)", example: "kubectl get events -n <ns> --sort-by=.lastTimestamp" },
  { cli: "kubectl", verb: "explain", mutating: false, summary: "Schema/docs for a resource field", example: "kubectl explain deployment.spec.strategy" },
  { cli: "kubectl", verb: "auth", mutating: false, summary: "RBAC check", example: "kubectl auth can-i delete pods -n <ns>" },
  { cli: "kubectl", verb: "api-resources", mutating: false, summary: "List resource types + apiVersions", example: "kubectl api-resources --verbs=list" },
  { cli: "kubectl", verb: "diff", mutating: false, summary: "Preview what an apply would change", example: "kubectl diff -f manifest.yaml" },
  { cli: "kubectl", verb: "rollout", mutating: false, summary: "status/history (read); restart/undo (write)", example: "kubectl rollout status deploy/<name> -n <ns>" },
  // ── kubectl write (approval-gated) ──
  { cli: "kubectl", verb: "apply", mutating: true, summary: "Create/update from manifest — always --dry-run=server first", example: "kubectl apply -f manifest.yaml --dry-run=server" },
  { cli: "kubectl", verb: "scale", mutating: true, summary: "Change replica count", example: "kubectl scale deploy/<name> --replicas=3 -n <ns>" },
  { cli: "kubectl", verb: "delete", mutating: true, summary: "DESTROY a resource — irreversible for namespaces/PVCs", example: "kubectl delete pod <name> -n <ns>" },
  { cli: "kubectl", verb: "patch", mutating: true, summary: "Strategic-merge a field", example: "kubectl patch deploy/<name> -p '{...}' -n <ns>" },
  { cli: "kubectl", verb: "exec", mutating: true, summary: "Run a command in a container (can mutate)", example: "kubectl exec -it <pod> -n <ns> -- sh" },
  { cli: "kubectl", verb: "cordon", mutating: true, summary: "Mark node unschedulable", example: "kubectl cordon <node>" },
  { cli: "kubectl", verb: "drain", mutating: true, summary: "Evict pods off a node", example: "kubectl drain <node> --ignore-daemonsets --delete-emptydir-data" },
  // ── oc (OpenShift) ──
  { cli: "oc", verb: "get", mutating: false, summary: "Same as kubectl get + OpenShift types (route, dc, bc, is)", example: "oc get route -n <ns>" },
  { cli: "oc", verb: "adm", mutating: false, summary: "Cluster admin diagnostics (top, node-logs, inspect)", example: "oc adm top nodes" },
  { cli: "oc", verb: "status", mutating: false, summary: "Project overview", example: "oc status -n <ns>" },
  { cli: "oc", verb: "whoami", mutating: false, summary: "Current user/context", example: "oc whoami" },
  { cli: "oc", verb: "new-app", mutating: true, summary: "Create an app from image/source", example: "oc new-app <image> -n <ns>" },
  { cli: "oc", verb: "rollout", mutating: false, summary: "DeploymentConfig rollout status/history", example: "oc rollout status dc/<name> -n <ns>" },
  // ── helm ──
  { cli: "helm", verb: "list", mutating: false, summary: "List releases", example: "helm list -A" },
  { cli: "helm", verb: "template", mutating: false, summary: "Render a chart locally (no cluster write)", example: "helm template <release> <chart>" },
  { cli: "helm", verb: "upgrade", mutating: true, summary: "Upgrade a release — use --dry-run first", example: "helm upgrade <release> <chart> --dry-run" },
];

// Deprecations / removals — the #1 cause of "command worked last year, fails now".
interface Deprecation { pattern: RegExp; removedIn?: string; since?: string; message: string; replacement: string }
export const DEPRECATIONS: Deprecation[] = [
  { pattern: /kubectl\s+run\b[^|]*--generator/i, removedIn: "1.18", message: "`kubectl run --generator` was removed in k8s 1.18.", replacement: "Use `kubectl create deployment` or `kubectl run <name> --image=<img>` (creates a bare pod)." },
  { pattern: /\s--export\b/i, removedIn: "1.18", message: "`--export` was removed in k8s 1.18.", replacement: "Use `kubectl get <res> -o yaml` and strip status manually, or `kubectl get <res> -o yaml --show-managed-fields=false`." },
  { pattern: /kubectl\s+(get|describe)\s+(psp|podsecuritypolic)/i, removedIn: "1.25", message: "PodSecurityPolicy (PSP) was removed in k8s 1.25.", replacement: "Use Pod Security Admission (`kubectl label ns <ns> pod-security.kubernetes.io/enforce=restricted`)." },
  { pattern: /apiVersion:\s*extensions\/v1beta1/i, removedIn: "1.16", message: "extensions/v1beta1 (Deployment/DaemonSet/Ingress) was removed in k8s 1.16.", replacement: "Use apps/v1 (workloads) and networking.k8s.io/v1 (Ingress)." },
  { pattern: /apiVersion:\s*networking\.k8s\.io\/v1beta1/i, removedIn: "1.22", message: "networking.k8s.io/v1beta1 Ingress was removed in k8s 1.22.", replacement: "Use networking.k8s.io/v1 (note: `pathType` is now required)." },
  { pattern: /kubectl\s+rolling-update\b/i, removedIn: "1.18", message: "`kubectl rolling-update` was removed.", replacement: "Use `kubectl rollout restart deploy/<name>` or update the Deployment image." },
  { pattern: /--zero-or-empty|--cascade=true\b/i, since: "1.20", message: "`--cascade=true` boolean form is deprecated.", replacement: "Use `--cascade=background` (default) or `--cascade=foreground`/`orphan`." },
  { pattern: /oc\s+adm\s+manage-node\b/i, since: "4.x", message: "`oc adm manage-node` is deprecated in modern OpenShift.", replacement: "Use `oc adm cordon/drain/uncordon <node>`." },
];

const KNOWN_VERBS = new Set(COMMANDS.map((c) => `${c.cli} ${c.verb}`));

export interface CommandValidation {
  ok: boolean;
  mutating: boolean;
  issues: Array<{ severity: "error" | "warning"; message: string; fix?: string }>;
  spec?: CommandSpec;
}

/** Validate a kubectl/oc/helm command BEFORE it runs. Version optional (e.g. "1.29"). */
export function validateCommand(command: string, clusterVersion?: string): CommandValidation {
  const cmd = command.trim();
  const issues: CommandValidation["issues"] = [];
  const m = cmd.match(/^(?:sudo\s+|KUBECONFIG=\S+\s+)*\b(kubectl|oc|k|helm)\s+([a-z][a-z-]*)/i);
  const cli = (m?.[1] === "k" ? "kubectl" : m?.[1]?.toLowerCase()) as CommandSpec["cli"] | undefined;
  const verb = m?.[2]?.toLowerCase();
  const spec = cli && verb ? COMMANDS.find((c) => c.cli === cli && c.verb === verb) : undefined;

  // Deprecations (highest signal — version-removed usage).
  for (const d of DEPRECATIONS) {
    if (d.pattern.test(cmd)) {
      const verMsg = d.removedIn && clusterVersion && cmpVer(clusterVersion, d.removedIn) >= 0
        ? ` Your cluster (v${clusterVersion}) is ≥ ${d.removedIn} — this WILL fail.`
        : d.removedIn ? ` (removed in ${d.removedIn})` : "";
      issues.push({ severity: d.removedIn ? "error" : "warning", message: d.message + verMsg, fix: d.replacement });
    }
  }

  if (cli && verb && !spec && !KNOWN_VERBS.has(`${cli} ${verb}`)) {
    // Unknown subcommand → suggest the closest known one.
    const near = COMMANDS.filter((c) => c.cli === cli).map((c) => c.verb).filter((v) => v.startsWith(verb[0]!));
    issues.push({ severity: "warning", message: `'${cli} ${verb}' isn't a recognized canonical command.`, fix: near.length ? `Did you mean: ${near.map((v) => `${cli} ${v}`).join(", ")}?` : undefined });
  }

  return { ok: !issues.some((i) => i.severity === "error"), mutating: spec?.mutating ?? /\b(apply|delete|scale|patch|create|edit|set|replace|exec|drain|cordon|annotate|label|taint|rollout\s+(restart|undo)|new-app|upgrade|install)\b/i.test(cmd), issues, spec };
}

/** Compare semver-ish "1.29" / "1.29.3" → -1/0/1. */
function cmpVer(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map(Number);
  const pb = b.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Look up authoritative info for answering "how do I …" / "what does X do". */
export function lookupCommand(query: string): CommandSpec[] {
  const q = query.toLowerCase();
  return COMMANDS.filter((c) => q.includes(c.verb) || q.includes(c.cli) || c.summary.toLowerCase().split(/\W+/).some((w) => w.length > 3 && q.includes(w))).slice(0, 6);
}
