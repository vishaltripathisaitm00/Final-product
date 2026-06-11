/* ───────────────────────────────────────────────────────────────────────────
 * Autonomous Investigation Playbooks — surpass-frontier sandbox capability.
 * ───────────────────────────────────────────────────────────────────────────
 * No frontier AI (ChatGPT/Claude/Gemini) can run diagnostics against YOUR real
 * cluster — they're sandboxed away from it. This runs a curated sequence of
 * READ-ONLY commands for a class of problem, collects the real output, and
 * hands a structured evidence bundle to the diagnostic synthesizer. Sovereign,
 * deterministic, grounded — an SRE runbook the agent executes autonomously.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface PlaybookStep { label: string; command: string }
export interface Playbook { id: string; title: string; match: RegExp; steps: (subject: string) => PlaybookStep[] }

// Extract a likely resource name / namespace from the prompt.
export function targetFrom(prompt: string): { name?: string; ns?: string } {
  const nsM = prompt.match(/\b(?:in\s+(?:the\s+)?)?namespace\s+["']?([a-z0-9][a-z0-9-]{1,40})["']?/i)
    || prompt.match(/\bns\s+["']?([a-z0-9][a-z0-9-]{1,40})["']?/i);
  const nameM = prompt.match(/\b(pod|deployment|deploy|node|service|svc|pvc|statefulset)\s+["']?([a-z0-9][a-z0-9.-]{1,60})["']?/i)
    || prompt.match(/\b([a-z0-9][a-z0-9-]*-[a-z0-9]{4,10}(?:-[a-z0-9]{4,6})?)\b/);
  return { name: nameM?.[2] ?? nameM?.[1], ns: nsM?.[1] };
}

const nsFlag = (ns?: string) => (ns ? `-n ${ns}` : "-A");

export const PLAYBOOKS: Playbook[] = [
  {
    id: "pod_failure",
    title: "Pod failure investigation",
    match: /\b(pod|container|workload)s?\b.*\b(fail|crash|crashloop|error|not\s+(running|ready|starting)|restart|pending|stuck|broken|unhealthy|oom)\b|\b(investigate|diagnose|debug|why).*\bpod/i,
    steps: (s) => {
      const t = targetFrom(s);
      const ns = nsFlag(t.ns);
      return [
        { label: "Unhealthy pods", command: `kubectl get pods ${ns} --field-selector=status.phase!=Running,status.phase!=Succeeded -o wide` },
        { label: "Recent warning events", command: `kubectl get events ${ns} --field-selector=type=Warning --sort-by=.lastTimestamp` },
        ...(t.name ? [
          { label: `Describe ${t.name}`, command: `kubectl describe pod ${t.name} ${t.ns ? `-n ${t.ns}` : ""}` },
          { label: `Previous logs ${t.name}`, command: `kubectl logs ${t.name} ${t.ns ? `-n ${t.ns}` : ""} --previous --tail=40` },
        ] : []),
      ];
    },
  },
  {
    id: "node_health",
    title: "Node health investigation",
    match: /\bnode|kubelet|notready|node.*pressure|node.*down\b.*\b(investigate|diagnose|why|fail|not\s*ready|pressure|down|unhealthy)\b|\b(investigate|diagnose).*node/i,
    steps: (s) => {
      const t = targetFrom(s);
      return [
        { label: "Node status", command: `kubectl get nodes -o wide` },
        { label: "Node resource pressure", command: `kubectl top nodes` },
        ...(t.name ? [
          { label: `Describe ${t.name}`, command: `kubectl describe node ${t.name}` },
        ] : [{ label: "NotReady conditions", command: `kubectl get nodes -o wide` }]),
        { label: "Node-related events", command: `kubectl get events -A --field-selector=type=Warning --sort-by=.lastTimestamp` },
      ];
    },
  },
  {
    id: "networking",
    title: "Networking / DNS investigation",
    match: /\b(dns|coredns|network|connectivity|ingress|service|endpoint|unreachable|timeout|connection\s+refused|resolve)\b.*\b(investigate|diagnose|why|fail|broken|down|not\s+working)\b/i,
    steps: () => [
      { label: "CoreDNS pods", command: `kubectl get pods -n kube-system -l k8s-app=kube-dns -o wide` },
      { label: "Services without endpoints", command: `kubectl get endpoints -A` },
      { label: "Ingress / routes", command: `kubectl get ingress -A` },
      { label: "NetworkPolicies", command: `kubectl get networkpolicy -A` },
    ],
  },
  {
    id: "storage",
    title: "Storage / volume investigation",
    match: /\b(pvc|volume|storage|persistentvolume|mount|disk)\b.*\b(investigate|diagnose|why|fail|pending|stuck|full|bound|broken)\b/i,
    steps: (s) => {
      const ns = nsFlag(targetFrom(s).ns);
      return [
        { label: "PVCs", command: `kubectl get pvc ${ns}` },
        { label: "PersistentVolumes", command: `kubectl get pv` },
        { label: "StorageClasses", command: `kubectl get storageclass` },
        { label: "Volume events", command: `kubectl get events ${ns} --field-selector=type=Warning --sort-by=.lastTimestamp` },
      ];
    },
  },
  {
    id: "cluster_overview",
    title: "Cluster health overview",
    match: /\b(investigate|diagnose|check|assess|audit|overview|health\s+check|whole\s+cluster|everything)\b.*\b(cluster|environment|platform|infra)\b|\bcluster\s+(health|status|overview)\b/i,
    steps: () => [
      { label: "Nodes", command: `kubectl get nodes -o wide` },
      { label: "Unhealthy pods (all ns)", command: `kubectl get pods -A --field-selector=status.phase!=Running,status.phase!=Succeeded` },
      { label: "Recent warnings", command: `kubectl get events -A --field-selector=type=Warning --sort-by=.lastTimestamp` },
      { label: "Resource usage", command: `kubectl top nodes` },
    ],
  },
];

export function detectPlaybook(prompt: string): Playbook | null {
  if (prompt.length > 280) return null;
  return PLAYBOOKS.find((p) => p.match.test(prompt)) ?? null;
}

/** Render the collected evidence into a structured diagnostic report. */
export function renderInvestigation(
  title: string,
  results: Array<{ label: string; command: string; ok: boolean; output: string }>,
): string {
  const anyData = results.some((r) => r.ok && r.output.trim());
  let out = `## 🔬 Autonomous Investigation — ${title}\n\n`;
  out += `I ran ${results.length} read-only diagnostics against your live cluster:\n\n`;
  for (const r of results) {
    const body = (r.output || "").trim().slice(0, 1400);
    out += `### ${r.ok ? "✓" : "⚠️"} ${r.label}\n\`\`\`\n$ ${r.command}\n${body || (r.ok ? "(no matching resources — clean)" : "command failed / unavailable")}\n\`\`\`\n\n`;
  }
  if (!anyData) {
    out += `_No live cluster data returned — verify the cluster is reachable (\`crc status\` / kubeconfig). I will not guess._\n`;
  } else {
    out += `**Next:** review the evidence above. Ask me to propose a fix and I'll generate an approval-gated, rollback-ready remediation plan — never an unguarded mutation.\n`;
  }
  return out;
}
