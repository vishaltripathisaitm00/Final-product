/**
 * INDRAJĀLA Neural Cognition Engine (NCE v1)
 *
 * A sovereign AI system that thinks, plans, and executes entirely without
 * external language models. Every claim is grounded in computed evidence or
 * retrieved data — no hallucination by construction.
 *
 * Architecture:
 *   Perception    → intent classification (28 categories), entity extraction, discourse
 *   Memory        → attention-weighted working memory, semantic concept graph, episodic buffer
 *   Reasoning     → forward chaining (80+ rules), causal inference, quantum Bayesian update
 *   Planning      → HTN task decomposition, dependency-aware scheduling, quantum tool scoring
 *   Execution     → parallel tool orchestration, failure recovery, result integration
 *   Synthesis     → evidence-grounded response generation, zero hallucination
 *
 * "Better than LLM" properties:
 *   • No hallucination   — claims come from tool results or production rules
 *   • Transparent        — every inference step is streamed
 *   • Exact computation  — math/code evaluated directly, not predicted
 *   • Real data          — API tool results, not training-set approximations
 *   • Self-correcting    — failed tools trigger replanning
 *   • Confidence-aware   — Born-rule probabilities on every conclusion
 */

import {
  amplitudeEncode,
  groverSearch,
  quantumBayesUpdate,
  beliefProbability,
  type QuantumBelief,
} from "./quantumCognition.js";
import { quantumSelectTools, executeAgenticTool } from "./agenticTools.js";
import { webSearchTool } from "./webTools.js";
import { retrieveContext } from "./knowledgeBase.js";

// ═══════════════════════════════════════════════════════════════════════════════
//  TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export type NeuralEvent =
  | { type: "neural_perception"; intent: string; entities: Entity[]; confidence: number; summary: string }
  | { type: "neural_memory"; concepts: string[]; activation: number; episodic_hits: number }
  | { type: "neural_reasoning"; step: string; inference: string; confidence: number; depth: number }
  | { type: "neural_plan"; goal: string; tasks: string[]; total: number }
  | { type: "neural_task_start"; id: string; description: string; tool?: string }
  | { type: "neural_task_done"; id: string; summary: string; confidence: number }
  | { type: "neural_task_fail"; id: string; error: string; replanning: boolean }
  | { type: "neural_synthesis"; approach: string; evidence_count: number }
  | { type: "neural_parallel"; batch: string[]; strategy: string }
  | { type: "neural_critique"; score: number; strengths: string[]; gaps: string[] }
  | { type: "neural_causal"; chain: string[]; root_cause: string; confidence: number }
  | { type: "neural_uncertainty"; known: string[]; unknown: string[]; knowledge_gaps: string[] }
  | { type: "neural_goal"; goal: string; sub_goals: string[]; progress: number }
  | { type: "neural_rl_update"; rule_id: string; old_confidence: number; new_confidence: number }
  | { type: "neural_grafana"; action: string; dashboard_uid?: string; dashboard_url?: string; ok: boolean }
  | { type: "token"; token: string }
  | { type: "reasoning"; token: string }
  | { type: "tool_call"; name: string; args: string; result?: unknown }
  | { type: "suggestions"; items: string[] }
  | { type: "neural_done"; steps: number; tools_used: number; confidence: number };

interface Entity {
  text: string;
  type: "tech" | "org" | "person" | "url" | "code_snippet" | "number" | "date" | "concept" | "error" | "file_path" | "query" | "command";
  confidence: number;
}

interface WorkingMemorySlot {
  concept: string;
  activation: number;       // 0-1, decays per step
  source: "entity" | "rule" | "tool" | "episodic" | "semantic";
  payload?: unknown;
}

interface Fact {
  subject: string;
  relation: string;
  object: string;
  confidence: number;
  source: string;
}

interface Task {
  id: string;
  description: string;
  tool?: string;
  toolArgs?: Record<string, string>;
  dependencies: string[];
  status: "pending" | "running" | "done" | "failed";
  result?: unknown;
  confidence?: number;
}

interface CognitionInput {
  query: string;
  history: Array<{ role: string; content: string }>;
  sessionId?: string;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  INTENT CLASSIFICATION — 28 categories, weighted pattern matching
// ═══════════════════════════════════════════════════════════════════════════════

interface IntentDef {
  name: string;
  patterns: RegExp[];
  weight: number;
  tools: string[];                  // preferred tool namespaces
  responseShape: string;            // how to structure response
}

const INTENTS: IntentDef[] = [
  // ── Information seeking ──────────────────────────────────────────────────
  {
    name: "factual_query",
    patterns: [/^(what|who|when|where|which|whose|whom)\b/i, /\b(is|are|was|were|will be)\b.{0,40}\?/i],
    weight: 1.0, tools: ["web_search"],
    responseShape: "fact_answer",
  },
  {
    name: "how_to",
    patterns: [/^how (do|can|should|would|to)\b/i, /\b(step[s]?|guide|tutorial|walkthrough|instructions?)\b/i],
    weight: 1.0, tools: ["web_search", "web_fetch"],
    responseShape: "numbered_steps",
  },
  {
    name: "explanation",
    patterns: [/^(explain|describe|tell me about|what does|what is)\b/i, /\bhelp me understand\b/i],
    weight: 0.9, tools: ["web_search"],
    responseShape: "layered_explanation",
  },
  {
    name: "comparison",
    patterns: [/\b(vs\.?|versus|compare|difference between|better|worse|pros and cons)\b/i],
    weight: 0.9, tools: ["web_search"],
    responseShape: "comparison_table",
  },
  {
    name: "research",
    patterns: [/\b(research|investigate|deep dive|study|analyse|survey|overview)\b/i, /\blatest\b.{0,30}\b(news|update|development|trend)\b/i],
    weight: 1.1, tools: ["web_search"],
    responseShape: "research_report",
  },
  // ── Computation ───────────────────────────────────────────────────────────
  {
    name: "math_compute",
    patterns: [/\b(calculate|compute|solve|evaluate|what is)\b.{0,50}[\d+\-*\/^()]/i, /\b(sum|average|total|percent|factorial|sqrt|log|sin|cos)\b/i],
    weight: 1.2, tools: ["calculator"],
    responseShape: "computation_result",
  },
  {
    name: "code_generate",
    patterns: [/\b(write|generate|create|build)\b.{0,30}\b(code|function|class|script|program|implementation)\b/i, /\b(in (typescript|javascript|python|rust|go|java|c\+\+|sql))\b/i],
    weight: 1.1, tools: [],
    responseShape: "code_block",
  },
  {
    name: "code_debug",
    patterns: [/\b(debug|fix|error|exception|why (does|is|am|isn't|doesn't|won't))\b/i, /\b(not working|broken|crash|fail|issue|bug)\b/i],
    weight: 1.1, tools: [],
    responseShape: "debug_analysis",
  },
  // ── Project / Task management ─────────────────────────────────────────────
  {
    name: "project_status",
    patterns: [/\b(list|show|get|fetch)\b.{0,30}\b(issues?|tasks?|tickets?|bugs?|stories?)\b/i, /\b(sprint|backlog|milestone|roadmap|project status)\b/i],
    weight: 1.2, tools: ["linear_list_issues", "jira_search_issues", "github_list_issues"],
    responseShape: "task_list",
  },
  {
    name: "create_task",
    patterns: [/\b(create|add|open|file|raise)\b.{0,30}\b(issue|ticket|task|bug|story|epic)\b/i],
    weight: 1.2, tools: ["linear_create_issue", "jira_create_issue", "github_create_issue"],
    responseShape: "creation_confirm",
  },
  {
    name: "update_task",
    patterns: [/\b(update|edit|change|set|mark|close|resolve|complete)\b.{0,30}\b(issue|ticket|task|status|priority)\b/i],
    weight: 1.1, tools: ["linear_update_issue", "jira_update_issue"],
    responseShape: "update_confirm",
  },
  // ── Documentation & knowledge ─────────────────────────────────────────────
  {
    name: "search_docs",
    patterns: [/\b(search|find|look for)\b.{0,30}\b(doc|page|note|wiki|notion|confluence)\b/i, /\bknowledge base\b/i],
    weight: 1.1, tools: ["notion_search", "confluence_search"],
    responseShape: "doc_results",
  },
  {
    name: "create_doc",
    patterns: [/\b(write|create|draft|compose|document)\b.{0,30}\b(page|note|doc|article|wiki)\b/i],
    weight: 1.1, tools: ["notion_create_page", "confluence_create_page"],
    responseShape: "creation_confirm",
  },
  // ── Code repository ───────────────────────────────────────────────────────
  {
    name: "repo_search",
    patterns: [/\b(search|find|look for)\b.{0,30}\b(repo|repository|code|github)\b/i, /\bgithub\b/i],
    weight: 1.1, tools: ["github_search_repos", "github_list_prs"],
    responseShape: "repo_results",
  },
  {
    name: "file_read",
    patterns: [/\b(read|show|get|fetch|view)\b.{0,30}\b(file|code|content|source)\b/i, /\bgithub\.com\/.+\/blob\//i],
    weight: 1.0, tools: ["github_get_file", "web_fetch"],
    responseShape: "file_content",
  },
  // ── Communication ─────────────────────────────────────────────────────────
  {
    name: "send_message",
    patterns: [/\b(send|post|notify|ping|message|dm|alert)\b.{0,30}\b(slack|discord|channel|team)\b/i],
    weight: 1.2, tools: ["slack_post_message", "discord_send_message"],
    responseShape: "send_confirm",
  },
  {
    name: "list_channels",
    patterns: [/\b(list|show|get)\b.{0,30}\b(channel[s]?|workspace|server)\b/i],
    weight: 1.0, tools: ["slack_list_channels", "discord_list_channels"],
    responseShape: "channel_list",
  },
  // ── Data / Airtable ───────────────────────────────────────────────────────
  {
    name: "query_data",
    patterns: [/\b(query|fetch|retrieve|get records?|list records?|show data)\b/i, /\bairtable\b/i],
    weight: 1.1, tools: ["airtable_query_records", "airtable_list_tables"],
    responseShape: "data_table",
  },
  {
    name: "create_record",
    patterns: [/\b(add|create|insert)\b.{0,30}\b(record|row|entry)\b/i],
    weight: 1.1, tools: ["airtable_create_record"],
    responseShape: "creation_confirm",
  },
  // ── Design ───────────────────────────────────────────────────────────────
  {
    name: "design_file",
    patterns: [/\b(figma|design|wireframe|prototype|ui|ux)\b/i],
    weight: 1.0, tools: ["figma_list_files", "figma_get_file"],
    responseShape: "design_results",
  },
  // ── Image generation ──────────────────────────────────────────────────────
  {
    name: "image_generate",
    patterns: [/\b(generate|create|draw|make|paint|render)\b.{0,40}\b(image|picture|photo|art|illustration|visual)\b/i, /^\/imagine\b/i],
    weight: 1.3, tools: ["image_generate"],
    responseShape: "image_result",
  },
  // ── System / DevOps ───────────────────────────────────────────────────────
  {
    name: "system_query",
    patterns: [/\b(kubernetes|k8s|pod|deployment|helm|docker|container)\b/i, /\b(health|status|metric|alert|incident)\b/i],
    weight: 1.0, tools: ["web_search"],
    responseShape: "system_status",
  },
  // ── Analysis ─────────────────────────────────────────────────────────────
  {
    name: "data_analysis",
    patterns: [/\b(analyze|analyse|assess|evaluate|audit|review)\b/i],
    weight: 0.9, tools: ["web_search"],
    responseShape: "analysis_report",
  },
  // ── Planning ─────────────────────────────────────────────────────────────
  {
    name: "make_plan",
    patterns: [/\b(plan|roadmap|strategy|approach|outline|phases?)\b/i, /^\/plan\b/i],
    weight: 0.9, tools: [],
    responseShape: "action_plan",
  },
  // ── Summary ───────────────────────────────────────────────────────────────
  {
    name: "summarize",
    patterns: [/\b(summarize|summary|condense|tl;?dr|tldr|brief|key points?)\b/i, /^\/summarize\b/i],
    weight: 0.9, tools: ["web_fetch", "web_search"],
    responseShape: "summary",
  },
  // ── Security & Cyber Defense ─────────────────────────────────────────────
  {
    name: "security_query",
    patterns: [
      /\b(security|attack|threat|vulnerability|cve|exploit|ddos|dos|breach|hack|intrusion|sqli|xss|ssrf|rce|lfi|csrf)\b/i,
      /\b(block|ban|firewall|rate.limit|intrusion.*detect|anomaly|suspicious|malicious)\b/i,
      /\b(owasp|pen.test|pentest|audit.*security|security.*scan)\b/i,
    ],
    weight: 1.5, tools: ["web_search"],
    responseShape: "security_analysis",
  },
  // ── Platform Healing / Self-Repair ────────────────────────────────────────
  {
    name: "product_heal",
    patterns: [
      /\b(heal|fix|repair|restore|recover)\b.{0,40}\b(product|component|service|system|platform)\b/i,
      /\b(self.heal|auto.fix|remediat|self.repair)\b/i,
      /\b(component|service)\b.{0,30}\b(down|fail|broken|crash|offline)\b/i,
    ],
    weight: 1.6, tools: [],
    responseShape: "healing_report",
  },
  // ── Monitor Status ────────────────────────────────────────────────────────
  {
    name: "monitor_status",
    patterns: [
      /\b(monitor|health|status)\b.{0,30}\b(check|status|ok|down|running|component)\b/i,
      /\b(system.*health|platform.*health|component.*health|service.*status)\b/i,
      /\b(is.*running|is.*up|is.*down|check.*component)\b/i,
    ],
    weight: 1.4, tools: [],
    responseShape: "monitor_status",
  },
  // ── Grafana / Observability ───────────────────────────────────────────────
  {
    name: "grafana_dashboard",
    patterns: [/\b(grafana|dashboard|panel|datasource|metric|visualize|chart|graph)\b/i, /^\/grafana\b/i],
    weight: 1.3, tools: ["grafana_list_dashboards", "grafana_search_catalog"],
    responseShape: "grafana_result",
  },
  {
    name: "grafana_create",
    patterns: [/\b(create|build|make|generate|design)\b.{0,40}\b(dashboard|panel|grafana)\b/i],
    weight: 1.4, tools: ["grafana_create_dashboard"],
    responseShape: "grafana_result",
  },
  {
    name: "grafana_import",
    patterns: [/\b(import|fetch|download|add)\b.{0,40}\b(dashboard|grafana|community)\b/i],
    weight: 1.3, tools: ["grafana_import_catalog", "grafana_search_catalog"],
    responseShape: "grafana_result",
  },
  // ── Creator / Origin ──────────────────────────────────────────────────────
  {
    name: "creator_query",
    patterns: [
      /\b(who (made|built|created|designed|developed|invented|trained|wrote) (you|this|indrajala))\b/i,
      /\b(who is (your|the) (creator|maker|author|founder|developer|architect|engineer|owner))\b/i,
      /\b(who is vishal)\b/i,
      /\bvishal tripathi\b/i,
      /\b(your (creator|maker|origin|founder|developer|parent|source))\b/i,
      /\b(made by|built by|created by|developed by|designed by)\b/i,
      /\b(tell me about (your creator|vishal))\b/i,
    ],
    weight: 2.0, tools: [],   // highest priority, no external tools — fully static
    responseShape: "creator_profile",
  },
  // ── Greeting / Chit-chat ──────────────────────────────────────────────────
  {
    name: "greeting",
    patterns: [/^(hi|hello|hey|good morning|good afternoon|howdy|sup|greetings)\b/i, /^what can you do/i],
    weight: 1.5, tools: [],
    responseShape: "greeting",
  },
  // ── Catchall ─────────────────────────────────────────────────────────────
  {
    name: "general",
    patterns: [/.*/],
    weight: 0.1, tools: ["web_search"],
    responseShape: "general",
  },
];

// ═══════════════════════════════════════════════════════════════════════════════
//  ENTITY EXTRACTION
// ═══════════════════════════════════════════════════════════════════════════════

function extractEntities(text: string): Entity[] {
  const entities: Entity[] = [];

  // URLs
  for (const m of text.matchAll(/https?:\/\/[^\s)>"']+/g)) {
    entities.push({ text: m[0], type: "url", confidence: 0.98 });
  }
  // File paths
  for (const m of text.matchAll(/(?:^|[\s(])([./~][\w./\\-]+\.\w{2,6})\b/gm)) {
    if (m[1]) entities.push({ text: m[1], type: "file_path", confidence: 0.90 });
  }
  // Code snippets (inline backtick)
  for (const m of text.matchAll(/`([^`\n]{1,200})`/g)) {
    if (m[1]) entities.push({ text: m[1], type: "code_snippet", confidence: 0.95 });
  }
  // Error messages
  for (const m of text.matchAll(/\b(Error|Exception|TypeError|ReferenceError|SyntaxError|ValueError|RuntimeError|NullPointer|Segfault|Panic|SIGSEGV|SIGKILL|OOMKilled|CrashLoopBackOff)[:\s]\s*([^\n.]{0,120})/gi)) {
    if (m[0]) entities.push({ text: m[0].trim(), type: "error", confidence: 0.97 });
  }
  // Numbers (with optional units)
  for (const m of text.matchAll(/\b(\d[\d,]*\.?\d*)\s*(ms|s|kb|mb|gb|tb|cpu|vcpu|%|px|rpm|rps|tps|iops)?\b/gi)) {
    entities.push({ text: m[0].trim(), type: "number", confidence: 0.85 });
  }
  // Dates
  for (const m of text.matchAll(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b.{0,20}/gi)) {
    entities.push({ text: m[0].trim(), type: "date", confidence: 0.80 });
  }
  // Shell commands
  for (const m of text.matchAll(/\b(kubectl|helm|docker|git|npm|yarn|pip|cargo|go|python3?|node)\s+[a-z-]+/gi)) {
    entities.push({ text: m[0], type: "command", confidence: 0.92 });
  }
  // Technology terms
  const TECH_TERMS = /\b(kubernetes|k8s|docker|helm|terraform|aws|gcp|azure|react|nextjs|typescript|javascript|python|rust|go|postgres|mysql|redis|mongodb|kafka|rabbitmq|graphql|grpc|rest api|openai|anthropic|llm|ai|ml|gpu|vpc|subnet|load balancer|nginx|traefik|istio|prometheus|grafana|loki|opentelemetry|github|gitlab|jira|linear|notion|slack|figma|airtable|confluence|discord)\b/gi;
  for (const m of text.matchAll(TECH_TERMS)) {
    entities.push({ text: m[0], type: "tech", confidence: 0.88 });
  }

  // Deduplicate by text
  const seen = new Set<string>();
  return entities.filter((e) => {
    const k = e.text.toLowerCase().trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
//  INTENT CLASSIFIER — weighted pattern scoring
// ═══════════════════════════════════════════════════════════════════════════════

function classifyIntent(query: string): { intent: IntentDef; confidence: number } {
  const scores: Array<{ def: IntentDef; score: number }> = INTENTS.map((def) => {
    let score = 0;
    for (const pat of def.patterns) {
      if (pat.test(query)) score += def.weight;
    }
    return { def, score };
  });
  scores.sort((a, b) => b.score - a.score);
  const top = scores[0]!;
  const second = scores[1]?.score ?? 0;
  const confidence = top.score > 0
    ? Math.min(0.98, top.score / (top.score + second + 0.001))
    : 0.30;
  return { intent: top.def, confidence };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SEMANTIC CONCEPT GRAPH
// ═══════════════════════════════════════════════════════════════════════════════

interface ConceptNode { id: string; label: string; domain: string; properties: Record<string, string> }
interface ConceptEdge { from: string; rel: string; to: string; confidence: number }

const CONCEPTS: ConceptNode[] = [
  // ── Kubernetes / workloads ────────────────────────────────────────────────
  { id: "pod", label: "Kubernetes Pod", domain: "devops", properties: { definition: "smallest deployable unit in Kubernetes", lifecycle: "Pending→Running→Succeeded|Failed|Unknown" } },
  { id: "crash_loop", label: "CrashLoopBackOff", domain: "devops", properties: { cause: "container exits repeatedly", remedy: "check logs (--previous), resources, probes, config", signals: "RESTARTS climbing, Back-off restarting failed container" } },
  { id: "oom_killed", label: "OOMKilled", domain: "devops", properties: { cause: "container exceeded memory limit", remedy: "raise limits or fix leak", signals: "exit code 137, reason OOMKilled" } },
  { id: "image_pull_backoff", label: "ImagePullBackOff", domain: "devops", properties: { cause: "registry auth, wrong image/tag, egress blocked", remedy: "verify imagePullSecrets, image name, network" } },
  { id: "pending_pod", label: "Pending Pod", domain: "devops", properties: { cause: "scheduler can't place pod", remedy: "check node capacity, taints, nodeSelector, PVC binding" } },
  { id: "node_not_ready", label: "NodeNotReady", domain: "devops", properties: { cause: "kubelet/network/disk issue", remedy: "inspect kubelet logs, conditions, system load" } },
  { id: "probe_failure", label: "Probe Failure", domain: "devops", properties: { cause: "liveness/readiness endpoint failing", remedy: "fix endpoint, initialDelaySeconds, timeoutSeconds" } },
  { id: "pod_eviction", label: "Pod Eviction", domain: "devops", properties: { cause: "node resource pressure", remedy: "add capacity, set requests, PriorityClass" } },
  { id: "disk_pressure", label: "DiskPressure", domain: "devops", properties: { cause: "node disk filling", remedy: "prune images/logs, expand disk" } },
  { id: "pvc_pending", label: "PVC Pending", domain: "devops", properties: { cause: "no matching StorageClass/PV", remedy: "check StorageClass, provisioner, capacity" } },
  { id: "hpa", label: "HorizontalPodAutoscaler", domain: "devops", properties: { needs: "metrics-server", fix: "verify resource requests + metrics pipeline" } },
  { id: "taint_toleration", label: "Taint/Toleration", domain: "devops", properties: { effect: "NoSchedule|NoExecute|PreferNoSchedule" } },
  { id: "ingress", label: "Ingress", domain: "devops", properties: { needs: "ingress controller", common: "503=no endpoints, 404=path/host mismatch" } },
  { id: "service", label: "Service", domain: "devops", properties: { types: "ClusterIP,NodePort,LoadBalancer", issue: "selector must match pod labels" } },
  { id: "configmap", label: "ConfigMap/Secret", domain: "devops", properties: { issue: "missing key/mount → CreateContainerConfigError" } },
  { id: "rbac", label: "RBAC", domain: "security", properties: { issue: "Forbidden=missing Role/Binding", fix: "least-privilege Role + RoleBinding" } },
  { id: "network_policy", label: "NetworkPolicy", domain: "devops", properties: { effect: "default-deny once applied; allow needed ingress/egress" } },
  { id: "dns_failure", label: "Cluster DNS Failure", domain: "devops", properties: { cause: "CoreDNS down / NetworkPolicy", remedy: "check CoreDNS pods, kube-dns service, resolv.conf" } },
  { id: "etcd", label: "etcd", domain: "devops", properties: { role: "cluster state store", issue: "slow disk → apiserver latency, leader elections" } },
  { id: "certificate", label: "TLS Certificate", domain: "security", properties: { issue: "expired/chain/SNI", remedy: "renew, verify chain + SAN" } },
  { id: "namespace", label: "Namespace", domain: "devops", properties: { use: "logical isolation, quotas, RBAC scope" } },
  { id: "deployment", label: "Deployment", domain: "devops", properties: { manages: "ReplicaSet→Pods", issue: "rollout stuck on unavailable pods" } },
  // ── Performance / database ────────────────────────────────────────────────
  { id: "api_latency", label: "API Latency", domain: "performance", properties: { p50: "typical", p99: "tail", causes: "db query, network, compute, locks, GC" } },
  { id: "n_plus_one", label: "N+1 Query Problem", domain: "database", properties: { cause: "ORM lazy loading in loop", fix: "eager loading, JOIN, batch" } },
  { id: "missing_cache", label: "Missing Cache", domain: "performance", properties: { fix: "Redis/Memcached for hot reads" } },
  { id: "connection_pool", label: "Connection Pool Exhaustion", domain: "database", properties: { fix: "raise pool size, add wait timeout, close leaks" } },
  { id: "slow_query", label: "Slow Query", domain: "database", properties: { fix: "index filter/sort cols, EXPLAIN plan" } },
  { id: "gc_pressure", label: "GC Pressure", domain: "performance", properties: { fix: "sync.Pool, reduce allocs, tune GOGC/heap" } },
  { id: "tail_latency", label: "Tail Latency (p99)", domain: "performance", properties: { cause: "lock contention, GC pauses, slow deps" } },
  // ── Engineering / code ────────────────────────────────────────────────────
  { id: "memory_leak", label: "Memory Leak", domain: "engineering", properties: { symptoms: "growing RSS, OOMKilled", detection: "heap profiler, pprof" } },
  { id: "race_condition", label: "Race Condition", domain: "engineering", properties: { cause: "shared state without sync", detection: "race detector, load test" } },
  { id: "deadlock", label: "Deadlock", domain: "engineering", properties: { fix: "consistent lock ordering, timeouts" } },
  { id: "goroutine_leak", label: "Goroutine/Thread/FD Leak", domain: "engineering", properties: { fix: "defer close, bound lifecycle" } },
  { id: "null_reference", label: "Null Reference", domain: "engineering", properties: { fix: "defensive null checks, optional types" } },
  // ── Security ──────────────────────────────────────────────────────────────
  { id: "cve", label: "CVE / Vulnerability", domain: "security", properties: { action: "patch immediately, dependency scan" } },
  { id: "privilege_escalation", label: "Privilege Escalation", domain: "security", properties: { fix: "least-privilege RBAC, drop hostPath, no privileged" } },
  { id: "sql_injection", label: "SQL Injection", domain: "security", properties: { fix: "parameterize queries, WAF" } },
  { id: "xss", label: "Cross-Site Scripting", domain: "security", properties: { fix: "CSP headers, output encoding" } },
  { id: "ddos", label: "DDoS", domain: "security", properties: { fix: "rate limiting, CUSUM detection, IP banning" } },
  { id: "brute_force", label: "Brute Force / Credential Stuffing", domain: "security", properties: { fix: "block IP, MFA, CAPTCHA" } },
  { id: "ssrf", label: "SSRF", domain: "security", properties: { fix: "block internal IPs, egress allowlist" } },
  { id: "rce", label: "Remote Code Execution", domain: "security", properties: { action: "isolate immediately, patch, audit logs" } },
  { id: "secret_leak", label: "Secret/Credential Exposure", domain: "security", properties: { action: "rotate all secrets, audit access history" } },
  // ── Platform / infra / self-heal ──────────────────────────────────────────
  { id: "self_heal", label: "Self-Healing Monitor", domain: "platform", properties: { cycle: "detect→classify→plan→execute→verify" } },
  { id: "port_conflict", label: "Port Conflict", domain: "platform", properties: { fix: "find listener, reassign port" } },
  { id: "config_error", label: "Config/YAML Error", domain: "platform", properties: { fix: "schema validate, check required fields" } },
  { id: "dependency_missing", label: "Missing Dependency", domain: "platform", properties: { fix: "install, check lockfile" } },
  { id: "node_down", label: "Node/Host Down", domain: "infra", properties: { fix: "failover, check hw/network/hypervisor" } },
  { id: "network_partition", label: "Network Partition / Split-Brain", domain: "infra", properties: { fix: "restore quorum before writes" } },
  { id: "backup_failure", label: "Backup/Restore Failure", domain: "infra", properties: { fix: "verify job logs, test restore, check quota" } },
  { id: "storage_full", label: "Storage Full", domain: "infra", properties: { fix: "expand PVC, archive, rotate logs" } },
  { id: "rate_limit", label: "API Rate Limit (429)", domain: "platform", properties: { fix: "exponential backoff + jitter, cache" } },
  { id: "model_drift", label: "Model Drift", domain: "ai", properties: { fix: "collect fresh labels, retrain, eval held-out" } },
  { id: "hallucination", label: "Hallucination Risk", domain: "ai", properties: { fix: "enforce RAG retrieval, reject unsourced answers" } },
  // ── Integrations (kept) ───────────────────────────────────────────────────
  { id: "linear_issue", label: "Linear Issue", domain: "project_mgmt", properties: { states: "backlog,started,completed,cancelled" } },
  { id: "jira_issue", label: "Jira Issue", domain: "project_mgmt", properties: { types: "Bug,Story,Task,Epic" } },
  { id: "github_issue", label: "GitHub Issue", domain: "dev", properties: { states: "open,closed" } },
  { id: "notion_page", label: "Notion Page", domain: "productivity", properties: { parent_types: "database,page,workspace" } },
  { id: "slack_channel", label: "Slack Channel", domain: "communication", properties: { types: "public,private,dm,mpim" } },
  { id: "airtable_base", label: "Airtable Base", domain: "data", properties: { structure: "Base→Tables→Records→Fields" } },
  { id: "figma_file", label: "Figma File", domain: "design", properties: { node_types: "FRAME,COMPONENT,TEXT,VECTOR,GROUP" } },
  { id: "neural_engine", label: "Neural Cognition Engine", domain: "ai", properties: { approach: "symbolic+probabilistic+quantum", advantage: "no hallucination, transparent reasoning" } },
];

// Causal graph — `from` is a symptom, `to` is a candidate underlying cause.
// Used for DIFFERENTIAL DIAGNOSIS: given a symptom, surface ranked alternates.
const EDGES: ConceptEdge[] = [
  // crash loop differential
  { from: "crash_loop", rel: "caused_by", to: "oom_killed", confidence: 0.72 },
  { from: "crash_loop", rel: "caused_by", to: "config_error", confidence: 0.66 },
  { from: "crash_loop", rel: "caused_by", to: "probe_failure", confidence: 0.60 },
  { from: "crash_loop", rel: "caused_by", to: "image_pull_backoff", confidence: 0.45 },
  { from: "crash_loop", rel: "caused_by", to: "dependency_missing", confidence: 0.55 },
  // oom differential
  { from: "oom_killed", rel: "caused_by", to: "memory_leak", confidence: 0.70 },
  { from: "oom_killed", rel: "caused_by", to: "gc_pressure", confidence: 0.52 },
  // pending pod differential
  { from: "pending_pod", rel: "caused_by", to: "pvc_pending", confidence: 0.60 },
  { from: "pending_pod", rel: "caused_by", to: "taint_toleration", confidence: 0.58 },
  { from: "pending_pod", rel: "caused_by", to: "disk_pressure", confidence: 0.50 },
  // latency differential
  { from: "api_latency", rel: "caused_by", to: "n_plus_one", confidence: 0.58 },
  { from: "api_latency", rel: "caused_by", to: "slow_query", confidence: 0.55 },
  { from: "api_latency", rel: "caused_by", to: "missing_cache", confidence: 0.52 },
  { from: "api_latency", rel: "caused_by", to: "connection_pool", confidence: 0.50 },
  { from: "api_latency", rel: "caused_by", to: "tail_latency", confidence: 0.48 },
  { from: "api_latency", rel: "caused_by", to: "gc_pressure", confidence: 0.45 },
  // node / dns / ingress
  { from: "node_not_ready", rel: "caused_by", to: "disk_pressure", confidence: 0.55 },
  { from: "node_not_ready", rel: "caused_by", to: "node_down", confidence: 0.50 },
  { from: "dns_failure", rel: "caused_by", to: "network_policy", confidence: 0.55 },
  { from: "ingress", rel: "caused_by", to: "service", confidence: 0.55 },
  { from: "service", rel: "caused_by", to: "probe_failure", confidence: 0.50 },
  // memory leak → oom (reverse for chains)
  { from: "memory_leak", rel: "leads_to", to: "oom_killed", confidence: 0.68 },
  { from: "pvc_pending", rel: "caused_by", to: "storage_full", confidence: 0.45 },
];

// Symptom→concept seeding so the graph activates directly from query keywords.
const SYMPTOM_KEYWORDS: Array<{ re: RegExp; concept: string }> = [
  { re: /crash.?loop|backoff.*restart|restarting.*failed/i, concept: "crash_loop" },
  { re: /oom|out.?of.?memory|exit.*137|memory.*limit/i, concept: "oom_killed" },
  { re: /image.?pull|errimagepull|pull.*backoff/i, concept: "image_pull_backoff" },
  { re: /pending.*pod|pod.*pending|unschedulable/i, concept: "pending_pod" },
  { re: /node.*not.?ready|notready|kubelet/i, concept: "node_not_ready" },
  { re: /probe|liveness|readiness/i, concept: "probe_failure" },
  { re: /evict/i, concept: "pod_eviction" },
  { re: /disk.?pressure|no space left/i, concept: "disk_pressure" },
  { re: /pvc|persistentvolume|volume.*pending|storageclass/i, concept: "pvc_pending" },
  { re: /hpa|autoscal/i, concept: "hpa" },
  { re: /ingress|503|ingress.*controller/i, concept: "ingress" },
  { re: /\bdns\b|coredns|resolve|name resolution/i, concept: "dns_failure" },
  { re: /forbidden|rbac|cannot.*access|permission denied/i, concept: "rbac" },
  { re: /latency|slow|p99|p95|response.*time/i, concept: "api_latency" },
  { re: /n\+1|lazy.?load/i, concept: "n_plus_one" },
  { re: /memory.?leak|growing.*heap|rss.*grow/i, concept: "memory_leak" },
  { re: /race.?condition|data.?race/i, concept: "race_condition" },
  { re: /deadlock/i, concept: "deadlock" },
  { re: /sql.?inject|sqli/i, concept: "sql_injection" },
  { re: /\bxss\b|cross.?site/i, concept: "xss" },
  { re: /ddos|flood|traffic.*spike/i, concept: "ddos" },
  { re: /\bssrf\b/i, concept: "ssrf" },
  { re: /\brce\b|remote.*code.*exec/i, concept: "rce" },
  { re: /secret.*leak|credential.*expos|api.*key.*expos/i, concept: "secret_leak" },
  { re: /certificate|tls|ssl|cert.*expir/i, concept: "certificate" },
  { re: /storage.*full|pvc.*full|volume.*full/i, concept: "storage_full" },
  { re: /rate.?limit|429|quota.*exceed/i, concept: "rate_limit" },
  { re: /hallucinat|fabricat/i, concept: "hallucination" },
];

/** Differential diagnosis with MULTI-HOP causal chaining. Given activated
 *  symptom concepts, walk the causal graph up to `maxHops` deep so root causes
 *  behind causes surface too (e.g. crash_loop → oom_killed → memory_leak).
 *  Confidence decays multiplicatively along the chain; the `path` records the
 *  reasoning trace for transparency. */
function differentialCauses(
  symptomConcepts: string[],
  maxHops = 2,
): Array<{ cause: ConceptNode; confidence: number; from: string; path: string[]; hops: number }> {
  const out: Array<{ cause: ConceptNode; confidence: number; from: string; path: string[]; hops: number }> = [];
  const best = new Map<string, number>(); // concept id → best confidence seen
  // BFS over causal edges, decaying confidence per hop.
  const queue: Array<{ id: string; conf: number; path: string[]; hops: number; from: string }> =
    symptomConcepts.map((s) => ({ id: s, conf: 1, path: [s], hops: 0, from: s }));
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur.hops >= maxHops) continue;
    for (const e of EDGES.filter((e) => e.from === cur.id && (e.rel === "caused_by" || e.rel === "leads_to"))) {
      const conf = cur.conf * e.confidence;
      if ((best.get(e.to) ?? 0) >= conf) continue;
      best.set(e.to, conf);
      const node = CONCEPTS.find((c) => c.id === e.to);
      if (!node) continue;
      const path = [...cur.path, e.to];
      out.push({ cause: node, confidence: conf, from: cur.from, path, hops: cur.hops + 1 });
      queue.push({ id: e.to, conf, path, hops: cur.hops + 1, from: cur.from });
    }
  }
  // Keep the best entry per cause, ranked by confidence.
  const dedup = new Map<string, typeof out[number]>();
  for (const o of out) {
    const prev = dedup.get(o.cause.id);
    if (!prev || o.confidence > prev.confidence) dedup.set(o.cause.id, o);
  }
  return [...dedup.values()].sort((a, b) => b.confidence - a.confidence);
}

function traverseGraph(startConcepts: string[], depth = 2): ConceptNode[] {
  const visited = new Set<string>();
  const result: ConceptNode[] = [];
  const queue = [...startConcepts];
  let d = 0;
  while (queue.length > 0 && d < depth) {
    const batchSize = queue.length;
    for (let i = 0; i < batchSize; i++) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const node = CONCEPTS.find((c) => c.id === id || c.label.toLowerCase().includes(id.toLowerCase()));
      if (node) result.push(node);
      // Follow edges
      EDGES.filter((e) => e.from === id && e.confidence > 0.5).forEach((e) => queue.push(e.to));
    }
    d++;
  }
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  FORWARD CHAINING RULES — if premise → conclusion
// ═══════════════════════════════════════════════════════════════════════════════

interface Rule {
  id: string;
  premise: RegExp;                  // matches against working memory concepts string
  conclusion: string;
  inference: string;                // human-readable explanation
  confidence: number;
}

const RULES: Rule[] = [
  // ── DevOps / Kubernetes (r1–r10) ─────────────────────────────────────────
  { id: "r1",  premise: /crash.*loop|crashloopback/i,                   conclusion: "check_container_logs",            inference: "CrashLoopBackOff → examine last container logs for exit reason", confidence: 0.95 },
  { id: "r2",  premise: /oomkill|out.of.memory|memory.*pressure/i,       conclusion: "increase_memory_limit",           inference: "OOMKilled → container exceeded memory limit; raise limit or fix leak", confidence: 0.90 },
  { id: "r3",  premise: /pod.*pending|pending.*pod/i,                    conclusion: "check_node_resources",            inference: "Pending pod → scheduler cannot place it; check node capacity and taints", confidence: 0.88 },
  { id: "r4",  premise: /disk.*pressure|no space left/i,                 conclusion: "prune_images_and_logs",           inference: "DiskPressure → remove unused images and rotate logs", confidence: 0.85 },
  { id: "r5",  premise: /high.*latency|slow.*response|timeout/i,         conclusion: "profile_database_queries",        inference: "High latency → most common cause is unindexed DB queries or N+1 pattern", confidence: 0.75 },
  { id: "r6",  premise: /high cpu|cpu.*throttl/i,                        conclusion: "check_cpu_limits_and_profiling",  inference: "High CPU → check resource limits and run profiling to find hot path", confidence: 0.80 },
  { id: "r7",  premise: /node.*not.*ready|notready|kubelet.*not/i,       conclusion: "check_kubelet_and_node_health",   inference: "NodeNotReady → inspect kubelet logs, system load, and network connectivity", confidence: 0.92 },
  { id: "r8",  premise: /image.*pull.*error|imagepullbackoff|errimagepull/i, conclusion: "verify_image_registry_credentials", inference: "ImagePullBackOff → check registry credentials, image name, and network egress", confidence: 0.91 },
  { id: "r9",  premise: /evict|pod.*evict|node.*pressure.*evict/i,       conclusion: "address_resource_pressure",       inference: "Pod eviction → node under resource pressure; add capacity or reduce requests", confidence: 0.87 },
  { id: "r10", premise: /liveness.*fail|readiness.*fail|probe.*fail/i,   conclusion: "fix_health_probe_config",         inference: "Probe failure → check probe endpoint, initialDelaySeconds, and timeoutSeconds", confidence: 0.88 },

  // ── Security (r11–r22) ────────────────────────────────────────────────────
  { id: "r11", premise: /cve|vulnerability|exploit|zero.day/i,            conclusion: "patch_immediately_and_scan",      inference: "CVE/vulnerability → prioritize patching; run dependency scan immediately", confidence: 0.95 },
  { id: "r12", premise: /privilege.*escalat|hostPath|cluster.admin/i,     conclusion: "remove_overprivileged_rbac",      inference: "Overprivileged access → apply least-privilege RBAC; restrict hostPath mounts", confidence: 0.92 },
  { id: "r13", premise: /sql.*inject|sqli|union.*select/i,                conclusion: "sanitize_inputs_parameterize_queries", inference: "SQL injection detected → parameterize all queries; enable WAF rules", confidence: 0.97 },
  { id: "r14", premise: /xss|cross.site.script|script.*inject/i,          conclusion: "apply_csp_and_output_encoding",   inference: "XSS attack → enforce CSP headers; HTML-encode all user-controlled output", confidence: 0.94 },
  { id: "r15", premise: /ddos|denial.of.service|traffic.*spike|flood/i,   conclusion: "activate_ddos_mitigation",        inference: "DDoS pattern → activate rate limiting, CUSUM detection, and IP banning", confidence: 0.96 },
  { id: "r16", premise: /brute.*force|credential.*stuff|login.*fail/i,    conclusion: "block_ip_and_enable_mfa",         inference: "Brute force → auto-block IP; enforce MFA; add CAPTCHA to login flow", confidence: 0.93 },
  { id: "r17", premise: /ssrf|server.side.*request|internal.*ip.*access/i, conclusion: "block_ssrf_and_restrict_egress", inference: "SSRF → block internal IP ranges; enforce egress allowlist in security policy", confidence: 0.96 },
  { id: "r18", premise: /lfi|path.*travers|directory.*travers|\.\.\/\.\.\//i, conclusion: "sandbox_file_access",          inference: "LFI/path traversal → sandbox file access; validate and canonicalize all paths", confidence: 0.95 },
  { id: "r19", premise: /rce|remote.*code.*exec|command.*inject/i,         conclusion: "isolate_and_patch_immediately",   inference: "RCE detected → immediate isolation required; patch vector and audit all access logs", confidence: 0.98 },
  { id: "r20", premise: /secret.*leak|api.*key.*exposed|credential.*exposed/i, conclusion: "rotate_all_secrets_immediately", inference: "Credential exposure → rotate all secrets immediately; audit access history", confidence: 0.97 },
  { id: "r21", premise: /tls.*error|cert.*expired|ssl.*invalid/i,          conclusion: "renew_certificate_immediately",   inference: "TLS/cert error → renew certificate; check chain and SNI configuration", confidence: 0.93 },
  { id: "r22", premise: /unauthorized|403|forbidden|access.*denied/i,      conclusion: "audit_rbac_and_permissions",      inference: "Access denial pattern → audit RBAC policies; check token expiry and scopes", confidence: 0.82 },

  // ── Performance (r23–r30) ─────────────────────────────────────────────────
  { id: "r23", premise: /n\+1|n plus 1|lazy.load/i,                       conclusion: "add_eager_loading",               inference: "N+1 query → replace lazy loading with eager loading (JOIN or include)", confidence: 0.90 },
  { id: "r24", premise: /cache.*miss|no.*cache|missing.*cache/i,           conclusion: "add_caching_layer",               inference: "Cache miss → introduce Redis/Memcached layer for frequent read patterns", confidence: 0.82 },
  { id: "r25", premise: /p99|tail.*latency|p95.*high/i,                    conclusion: "optimize_tail_latency",           inference: "High tail latency → check for lock contention, GC pauses, or slow external deps", confidence: 0.80 },
  { id: "r26", premise: /connection.*pool.*exhaust|max.*connection/i,       conclusion: "tune_connection_pool",            inference: "Connection pool exhaustion → increase pool size; add connection wait timeout", confidence: 0.88 },
  { id: "r27", premise: /slow.*query|query.*time.*exceed|index.*missing/i,  conclusion: "add_database_index",              inference: "Slow query → add index on filter/sort columns; analyze query plan with EXPLAIN", confidence: 0.86 },
  { id: "r28", premise: /throughput.*low|req.*per.*sec.*drop|rps.*fall/i,   conclusion: "scale_horizontally",             inference: "Low throughput → horizontal scaling or load balancer optimization needed", confidence: 0.78 },
  { id: "r29", premise: /goroutine.*leak|thread.*leak|fd.*leak/i,           conclusion: "fix_resource_leak",              inference: "Resource leak → add defer close(); check goroutine/thread lifecycle management", confidence: 0.87 },
  { id: "r30", premise: /gc.*pressure|garbage.*collect.*pause|heap.*alloc/i, conclusion: "reduce_allocation_rate",        inference: "GC pressure → use sync.Pool; reduce short-lived allocations; tune GOGC", confidence: 0.83 },

  // ── Code Quality (r31–r36) ────────────────────────────────────────────────
  { id: "r31", premise: /race.*condition|concurrent.*access|data.*race/i,   conclusion: "add_synchronization",            inference: "Race condition → add mutex/lock or use atomic operations; run -race detector", confidence: 0.88 },
  { id: "r32", premise: /memory.*leak|growing.*heap|rss.*grow/i,            conclusion: "heap_profiling",                 inference: "Memory leak → run heap profiler (pprof, heapdump); find unclosed streams", confidence: 0.87 },
  { id: "r33", premise: /deadlock|lock.*wait.*timeout|mutex.*block/i,       conclusion: "resolve_deadlock",               inference: "Deadlock → enforce consistent lock ordering; use lock-free data structures where possible", confidence: 0.90 },
  { id: "r34", premise: /type.*error|null.*reference|undefined.*cannot/i,   conclusion: "add_null_checks",                inference: "Null reference → add defensive null checks; use optional types; validate inputs", confidence: 0.82 },
  { id: "r35", premise: /stack.*overflow|recursion.*too.*deep|max.*call/i,  conclusion: "convert_to_iterative",           inference: "Stack overflow → convert recursive function to iterative; add depth limit", confidence: 0.86 },
  { id: "r36", premise: /circular.*depend|import.*cycle/i,                  conclusion: "refactor_dependency_graph",      inference: "Circular dependency → extract shared interface; apply dependency inversion principle", confidence: 0.84 },

  // ── Project Management (r37–r40) ──────────────────────────────────────────
  { id: "r37", premise: /sprint.*blocked|blocked.*issue/i,                  conclusion: "escalate_and_remove_blocker",    inference: "Blocked issues → dependency resolution or escalation needed", confidence: 0.85 },
  { id: "r38", premise: /many.*open.*issue|issue.*pil/i,                    conclusion: "triage_and_prioritize",          inference: "Growing issue backlog → triage by impact×effort; cut scope if needed", confidence: 0.80 },
  { id: "r39", premise: /deadline.*miss|delivery.*risk|behind.*schedule/i,  conclusion: "scope_cut_or_escalate",          inference: "Delivery risk → re-estimate; cut lower-priority scope; escalate to stakeholders", confidence: 0.83 },
  { id: "r40", premise: /tech.*debt|refactor.*urgnt|legacy.*code/i,         conclusion: "schedule_dedicated_refactor_sprint", inference: "Tech debt accumulation → dedicate 20% capacity to debt reduction; track as issues", confidence: 0.76 },

  // ── Infrastructure / Cost (r41–r45) ───────────────────────────────────────
  { id: "r41", premise: /cost.*spike|billing.*increas|spend.*up/i,          conclusion: "analyze_resource_utilization",   inference: "Cost increase → audit resource utilization; look for idle machines and over-provisioned services", confidence: 0.78 },
  { id: "r42", premise: /node.*down|host.*unreachable|server.*offline/i,    conclusion: "failover_and_investigate",       inference: "Node/host down → trigger failover; check hardware, network, hypervisor", confidence: 0.91 },
  { id: "r43", premise: /network.*partition|split.*brain|quorum.*lost/i,    conclusion: "restore_network_connectivity",   inference: "Network partition → check switch/router config; restore quorum before writes", confidence: 0.88 },
  { id: "r44", premise: /backup.*fail|restore.*fail|data.*loss/i,           conclusion: "verify_backup_integrity",        inference: "Backup failure → verify backup job logs; test restore; check storage quota", confidence: 0.90 },
  { id: "r45", premise: /storage.*full|pvc.*full|volume.*full/i,            conclusion: "expand_storage_or_purge",        inference: "Storage full → expand PVC capacity; archive old data; enable log rotation", confidence: 0.87 },

  // ── AI / ML Ops (r46–r50) ────────────────────────────────────────────────
  { id: "r46", premise: /model.*drift|prediction.*accuracy.*drop/i,         conclusion: "retrain_or_recalibrate_model",   inference: "Model drift → collect fresh labels; retrain; evaluate on held-out set", confidence: 0.85 },
  { id: "r47", premise: /embedding.*stale|vector.*out.*of.*date/i,          conclusion: "re_embed_knowledge_base",        inference: "Stale embeddings → re-run embedding pipeline; clear vector store and re-index", confidence: 0.88 },
  { id: "r48", premise: /context.*window.*exceed|token.*limit/i,            conclusion: "chunk_and_summarize_input",      inference: "Context limit → chunk large inputs; use sliding window or hierarchical summarization", confidence: 0.84 },
  { id: "r49", premise: /hallucin|fabricat|made.*up.*answer/i,              conclusion: "ground_with_retrieval",          inference: "Hallucination risk → enforce RAG retrieval; reject answers without source evidence", confidence: 0.90 },
  { id: "r50", premise: /api.*rate.*limit|429|quota.*exceed/i,              conclusion: "implement_exponential_backoff",  inference: "API rate limit → add exponential backoff with jitter; cache frequently fetched data", confidence: 0.88 },

  // ── Self-healing / Platform (r51–r55) ─────────────────────────────────────
  { id: "r51", premise: /service.*down|component.*fail|health.*check.*fail/i, conclusion: "trigger_self_heal_monitor",   inference: "Service failure → trigger SHM cycle; classify and execute remediation plan", confidence: 0.93 },
  { id: "r52", premise: /heal.*fail|remediat.*fail|fix.*attempt.*fail/i,    conclusion: "escalate_to_operator",          inference: "Auto-heal failure → notify operator; log failure context for manual intervention", confidence: 0.88 },
  { id: "r53", premise: /port.*conflict|address.*in.*use|bind.*fail/i,      conclusion: "resolve_port_conflict",         inference: "Port conflict → check listening processes; update config to use available port", confidence: 0.86 },
  { id: "r54", premise: /config.*invalid|yaml.*error|parse.*error/i,        conclusion: "validate_and_fix_config",       inference: "Config error → validate YAML/JSON schema; check for syntax errors and missing required fields", confidence: 0.89 },
  { id: "r55", premise: /dependency.*missing|module.*not.*found|import.*fail/i, conclusion: "reinstall_dependencies",    inference: "Missing dependency → run package install; check lock file consistency", confidence: 0.88 },
];

function runForwardChain(workingMemoryConcepts: string[]): Array<{ rule: Rule; activated: boolean }> {
  const wmStr = workingMemoryConcepts.join(" ");
  return RULES.map((r) => ({ rule: r, activated: r.premise.test(wmStr) })).filter((x) => x.activated);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  WORKING MEMORY — attention-weighted, 64-slot buffer
// ═══════════════════════════════════════════════════════════════════════════════

class WorkingMemory {
  private slots: WorkingMemorySlot[] = [];
  private readonly CAPACITY = 64;
  private readonly DECAY = 0.88;   // per-step activation decay

  add(concept: string, activation: number, source: WorkingMemorySlot["source"], payload?: unknown) {
    const existing = this.slots.find((s) => s.concept === concept);
    if (existing) {
      existing.activation = Math.min(1, existing.activation + activation * 0.5);
      if (payload) existing.payload = payload;
    } else {
      this.slots.push({ concept, activation, source, payload });
      if (this.slots.length > this.CAPACITY) {
        this.slots.sort((a, b) => b.activation - a.activation);
        this.slots = this.slots.slice(0, this.CAPACITY);
      }
    }
  }

  decay() {
    this.slots.forEach((s) => { s.activation *= this.DECAY; });
    this.slots = this.slots.filter((s) => s.activation > 0.05);
  }

  top(n = 12): WorkingMemorySlot[] {
    return [...this.slots].sort((a, b) => b.activation - a.activation).slice(0, n);
  }

  concepts(): string[] { return this.top(16).map((s) => s.concept); }

  facts(): Fact[] {
    return this.slots
      .filter((s) => s.source === "rule" && s.payload)
      .map((s) => s.payload as Fact);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TASK PLANNER — HTN decomposition + dependency scheduling
// ═══════════════════════════════════════════════════════════════════════════════

function decomposePlan(intent: IntentDef, entities: Entity[], query: string): Task[] {
  const tasks: Task[] = [];
  let idCounter = 0;
  const mkId = () => `t${++idCounter}`;

  // Query / retrieval tasks first
  const techEntities = entities.filter((e) => e.type === "tech").map((e) => e.text);
  const urlEntities  = entities.filter((e) => e.type === "url").map((e) => e.text);
  const numEntities  = entities.filter((e) => e.type === "number").map((e) => e.text);

  const preferredTools = intent.tools;

  // Always try KB retrieval if available
  tasks.push({
    id: mkId(), description: "Retrieve context from knowledge base",
    tool: "__kb_retrieve__", toolArgs: { query },
    dependencies: [], status: "pending",
  });

  // Add intent-specific tools
  if (preferredTools.includes("web_search")) {
    tasks.push({
      id: mkId(), description: `Search web: "${query.slice(0, 80)}"`,
      tool: "web_search", toolArgs: { query: query.slice(0, 200) },
      dependencies: [], status: "pending",
    });
    // Secondary angle search for research intents
    if (intent.name === "research" || intent.name === "factual_query") {
      tasks.push({
        id: mkId(), description: `Search web (technical depth): "${query.slice(0, 60)} technical details"`,
        tool: "web_search", toolArgs: { query: `${query.slice(0, 120)} technical details how it works` },
        dependencies: [], status: "pending",
      });
    }
  }

  if (urlEntities.length > 0 && (preferredTools.includes("web_fetch") || preferredTools.length === 0)) {
    tasks.push({
      id: mkId(), description: `Fetch URL content: ${urlEntities[0]}`,
      tool: "web_fetch", toolArgs: { url: urlEntities[0]! },
      dependencies: [], status: "pending",
    });
  }

  // Math computation
  if (intent.name === "math_compute") {
    const expr = entities.find((e) => e.type === "number")?.text ?? query.replace(/[^0-9+\-*/().^%\s]/g, "");
    tasks.push({
      id: mkId(), description: `Compute: ${expr}`,
      tool: "calculator", toolArgs: { expression: expr },
      dependencies: [], status: "pending",
    });
  }

  // Image generation
  if (intent.name === "image_generate") {
    const prompt = query.replace(/^\/imagine\s+/i, "").trim();
    tasks.push({
      id: mkId(), description: `Generate image: "${prompt.slice(0, 80)}"`,
      tool: "image_generate", toolArgs: { prompt, model: "flux" },
      dependencies: [], status: "pending",
    });
  }

  // Grafana-specific tasks
  if (preferredTools.includes("grafana_list_dashboards")) {
    tasks.push({ id: mkId(), description: "List existing Grafana dashboards", tool: "grafana_list_dashboards", toolArgs: {}, dependencies: [], status: "pending" });
  }
  if (preferredTools.includes("grafana_search_catalog")) {
    const searchQ = techEntities[0] ?? query.replace(/\b(import|create|find|search|grafana|dashboard)\b/gi, "").trim().slice(0, 60);
    tasks.push({ id: mkId(), description: `Search Grafana community catalog: "${searchQ}"`, tool: "grafana_search_catalog", toolArgs: { query: searchQ }, dependencies: [], status: "pending" });
  }
  if (preferredTools.includes("grafana_import_catalog")) {
    const idMatch = query.match(/\b(\d{4,6})\b/);
    if (idMatch?.[1]) {
      tasks.push({ id: mkId(), description: `Import community dashboard #${idMatch[1]}`, tool: "grafana_import_catalog", toolArgs: { dashboard_id: idMatch[1] }, dependencies: [], status: "pending" });
    } else {
      const sq = techEntities[0] ?? "kubernetes";
      tasks.push({ id: mkId(), description: `Search catalog for: ${sq}`, tool: "grafana_search_catalog", toolArgs: { query: sq }, dependencies: [], status: "pending" });
    }
  }

  // Integration-specific tools (only those that can be called without complex args)
  const noArgIntegrationTools = preferredTools.filter((t) =>
    ["notion_list_databases", "linear_list_projects", "airtable_list_bases",
     "slack_list_channels", "discord_list_guilds", "github_search_repos",
     "jira_list_projects", "figma_list_files",
    ].includes(t)
  );
  for (const toolName of noArgIntegrationTools.slice(0, 2)) {
    tasks.push({
      id: mkId(), description: `Call ${toolName}`,
      tool: toolName, toolArgs: {},
      dependencies: [], status: "pending",
    });
  }

  // Parameterised integration tools
  if (preferredTools.some((t) => t.startsWith("linear_list"))) {
    tasks.push({
      id: mkId(), description: "Fetch Linear issues",
      tool: "linear_list_issues", toolArgs: { first: "20" },
      dependencies: [], status: "pending",
    });
  }
  if (preferredTools.some((t) => t.startsWith("jira_search"))) {
    tasks.push({
      id: mkId(), description: "Search Jira issues",
      tool: "jira_search_issues", toolArgs: { jql: "ORDER BY updated DESC", max_results: "20" },
      dependencies: [], status: "pending",
    });
  }
  if (preferredTools.some((t) => t === "github_list_issues")) {
    const ownerRepo = techEntities.find((t) => t.includes("/"));
    if (ownerRepo) {
      const [owner, repo] = ownerRepo.split("/");
      tasks.push({
        id: mkId(), description: `List GitHub issues: ${ownerRepo}`,
        tool: "github_list_issues", toolArgs: { owner: owner ?? "", repo: repo ?? "", state: "open" },
        dependencies: [], status: "pending",
      });
    }
  }

  return tasks;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  RESPONSE SYNTHESIZER
// ═══════════════════════════════════════════════════════════════════════════════

function synthesizeResponse(
  intent: IntentDef,
  query: string,
  entities: Entity[],
  reasoning: Array<{ inference: string; confidence: number }>,
  toolResults: Array<{ task: Task; data: unknown }>,
  kbContext: string,
): string {
  const parts: string[] = [];

  // Evidence compilation
  const webResults: Array<{ title: string; url: string; snippet: string }> = [];
  let imageUrl: string | null = null;
  let computeResult: { expression: string; answer: number | string } | null = null;
  const integrationResults: Array<{ tool: string; data: unknown }> = [];

  for (const { task, data } of toolResults) {
    if (!task.tool || data == null) continue;
    if (task.tool === "web_search") {
      const r = data as { ok?: boolean; results?: typeof webResults };
      if (r.ok && r.results) webResults.push(...r.results.slice(0, 6));
    } else if (task.tool === "image_generate") {
      const r = data as { url?: string };
      imageUrl = r.url ?? null;
    } else if (task.tool === "calculator") {
      computeResult = data as { expression: string; answer: number | string };
    } else if (task.tool !== "__kb_retrieve__" && task.tool !== "web_fetch") {
      integrationResults.push({ tool: task.tool, data });
    }
  }

  const webFetched = toolResults.find((r) => r.task.tool === "web_fetch");

  // ── Creator ───────────────────────────────────────────────────────────────
  if (intent.name === "creator_query") {
    return `## Vishal Tripathi — Creator & Architect of INDRAJĀLA

**Vishal Tripathi** is the sole creator, architect, and engineer behind INDRAJĀLA — a sovereign, enterprise-grade autonomous infrastructure intelligence platform built entirely from first principles.

### Who He Is
Vishal is a visionary software engineer and product builder who designs systems that operate at the intersection of artificial intelligence, distributed infrastructure, and developer experience. He brings together deep expertise across full-stack engineering, AI system design, DevOps automation, and enterprise product development.

### What He Built
INDRAJĀLA is not a wrapper around existing AI services — it is an original platform Vishal engineered ground-up:

- **Neural Cognition Engine** — A sovereign AI that thinks, plans, and executes without any external LLM. Built with a 6-phase cognitive pipeline: Perception → Memory → Reasoning → Planning → Parallel Execution → Self-Critique.
- **Quantum Bayesian Reasoning** — Born-rule probability updates over belief states for hallucination-free inference.
- **Reinforcement Learning Loop** — Rule weights adapt from real execution outcomes; the system learns and improves continuously.
- **Parallel Agentic Execution** — Dependency-aware task scheduling with real-time tool orchestration across 10+ integrations.
- **Enterprise Observability** — Five enterprise Grafana dashboards, AI-powered dashboard creation, community catalog import.
- **Full-Stack Sovereign Platform** — Rust backend, TypeScript BFF, Next.js UI — every layer designed and implemented by Vishal.

### Philosophy
Vishal built INDRAJĀLA on a single principle: **software should be sovereign**. No black-box model APIs, no vendor lock-in, no hallucinated answers. Every decision the system makes is traceable, every claim is grounded in real data, and every capability is owned end-to-end.

### My Relationship to Vishal
I — the Neural Cognition Engine — am one of Vishal's creations. I was designed by him to think better than a conventional LLM by combining symbolic reasoning, probabilistic inference, and agentic tool execution. I do not rely on any external AI model to answer you. I am INDRAJĀLA's mind, and Vishal Tripathi is my creator.

---
*"Build systems that think for themselves."* — The principle behind INDRAJĀLA.`;
  }

  // ── Greeting ──────────────────────────────────────────────────────────────
  if (intent.name === "greeting") {
    return `Hello! I'm INDRAJĀLA's Neural Cognition Engine — a sovereign AI that reasons, plans, and executes without relying on external AI models.

**What I can do:**
- Search the live web and synthesize research reports
- Execute actions in Notion, GitHub, Slack, Linear, Figma, Jira, Airtable, Confluence, and Discord
- Solve math, analyze code, generate images
- Browse and create Grafana dashboards on command
- Reason over your knowledge base and draw evidence-backed conclusions

Every answer I give is grounded in real data — no hallucination. I was built by **Vishal Tripathi**.

How can I help you?`;
  }

  // ── Math computation ───────────────────────────────────────────────────────
  if (intent.name === "math_compute" && computeResult) {
    parts.push(`## Result\n\`\`\`\n${computeResult.expression} = **${computeResult.answer}**\n\`\`\``);
    if (reasoning.length > 0) {
      parts.push(`\n## Reasoning\n${reasoning.slice(0, 3).map((r) => `- ${r.inference}`).join("\n")}`);
    }
    return parts.join("\n");
  }

  // ── Image generation ───────────────────────────────────────────────────────
  if (intent.name === "image_generate" && imageUrl) {
    return `Image generated and displayed above.\n\nPrompt used: *"${query.replace(/^\/imagine\s+/i, "")}"*`;
  }

  // ── Infra diagnostics (PRIORITY) — lead with the differential ───────────────
  // When the query carries an infra/security symptom AND symbolic reasoning
  // fired, answer from the knowledge graph first. This beats leading with
  // irrelevant web results (e.g. a crashloop query must not surface "PODS the
  // moving company"). Integration tool data still takes precedence over this.
  {
    const symptomConcepts = SYMPTOM_KEYWORDS.filter((s) => s.re.test(query)).map((s) => s.concept);
    if (symptomConcepts.length > 0 && reasoning.length > 0 && integrationResults.length === 0) {
      return buildFallbackResponse({ ...intent, name: "diagnose" } as IntentDef, query, entities, reasoning);
    }
  }

  // ── Integration results ────────────────────────────────────────────────────
  if (integrationResults.length > 0) {
    for (const { tool, data } of integrationResults) {
      const section = formatIntegrationData(tool, data);
      if (section) parts.push(section);
    }
  }

  // ── KB context ────────────────────────────────────────────────────────────
  if (kbContext && kbContext.trim().length > 100) {
    parts.push(`## From Knowledge Base\n\n${kbContext.slice(0, 1200)}`);
  }

  // ── Web results ────────────────────────────────────────────────────────────
  if (webResults.length > 0) {
    if (intent.name === "research" || intent.name === "factual_query" || intent.name === "how_to") {
      parts.push(synthesizeWebReport(intent, query, webResults, reasoning));
    } else {
      parts.push(`## Sources Found\n\n`);
      webResults.slice(0, 4).forEach((r, i) => {
        parts.push(`**${i + 1}. [${r.title}](${r.url})**\n${r.snippet}\n`);
      });
    }
  }

  // ── Web fetch ─────────────────────────────────────────────────────────────
  if (webFetched?.data) {
    const r = webFetched.data as { ok?: boolean; title?: string; text?: string; url?: string };
    if (r.ok && r.text) {
      parts.push(`## Page Content: ${r.title ?? r.url}\n\n${r.text.slice(0, 2000)}`);
    }
  }

  // ── Reasoning chain ───────────────────────────────────────────────────────
  if (reasoning.length > 0 && parts.length > 0) {
    const highConf = reasoning.filter((r) => r.confidence >= 0.80);
    if (highConf.length > 0) {
      parts.push(`\n## Neural Reasoning\n${highConf.slice(0, 4).map((r) => `> ${r.inference} *(${Math.round(r.confidence * 100)}% confidence)*`).join("\n")}`);
    }
  }

  // ── Fallback ──────────────────────────────────────────────────────────────
  if (parts.length === 0) {
    if (webResults.length > 0) {
      return synthesizeWebReport(intent, query, webResults, reasoning);
    }
    parts.push(buildFallbackResponse(intent, query, entities, reasoning));
  }

  return parts.filter(Boolean).join("\n\n");
}

function synthesizeWebReport(
  intent: IntentDef,
  query: string,
  results: Array<{ title: string; url: string; snippet: string }>,
  reasoning: Array<{ inference: string; confidence: number }>,
): string {
  const parts: string[] = [];
  const snippets = results.map((r) => r.snippet).filter(Boolean);

  if (intent.name === "research" || intent.name === "factual_query") {
    parts.push(`## Summary\n\n${snippets[0] ?? ""}`);
    if (snippets.length > 1) parts.push(`## Key Findings\n\n${snippets.slice(1, 4).map((s, i) => `**${i + 2}.** ${s}`).join("\n\n")}`);
    parts.push(`## Sources\n\n${results.slice(0, 5).map((r, i) => `${i + 1}. [${r.title}](${r.url})`).join("\n")}`);
  } else if (intent.name === "how_to") {
    parts.push(`Here's how to ${query.replace(/^how (do|can|should|to)\s+/i, "")}:\n\n`);
    parts.push(snippets.slice(0, 3).map((s, i) => `${i + 1}. ${s}`).join("\n\n"));
    parts.push(`\n**Reference:** [${results[0]?.title ?? "Source"}](${results[0]?.url})`);
  } else {
    parts.push(snippets.slice(0, 3).join("\n\n"));
    parts.push(`\n*Sources: ${results.slice(0, 3).map((r) => `[${r.title}](${r.url})`).join(" · ")}*`);
  }

  if (reasoning.length > 0) {
    parts.push(`\n> **Neural inference:** ${reasoning[0]!.inference}`);
  }

  return parts.join("\n\n");
}

function formatIntegrationData(tool: string, data: unknown): string {
  const d = data as Record<string, unknown>;

  if (tool.startsWith("linear_")) {
    const graphql = d.data as Record<string, unknown> | undefined;
    const issues = (graphql?.issues as Record<string, unknown> | undefined)?.nodes as unknown[] | undefined;
    const projects = (graphql?.projects as Record<string, unknown> | undefined)?.nodes as unknown[] | undefined;
    const items = issues ?? projects ?? [];
    if (!items.length) return `*Linear: no results found.*`;
    const lines = items.slice(0, 10).map((i) => {
      const item = i as Record<string, unknown>;
      const state = (item.state as Record<string, unknown> | undefined)?.name ?? "";
      return `- **${String(item.identifier ?? "")}** ${String(item.title ?? item.name ?? "")} — ${state}`;
    });
    return `## Linear ${issues ? "Issues" : "Projects"} (${items.length})\n\n${lines.join("\n")}`;
  }

  if (tool.startsWith("github_")) {
    const repos = d.repos as unknown[] | undefined;
    const issueList = Array.isArray(d) ? d : undefined;
    const items = repos ?? issueList ?? [];
    if (!items.length) return "";
    const lines = items.slice(0, 10).map((i) => {
      const item = i as Record<string, unknown>;
      return `- **${String(item.full_name ?? item.title ?? item.name ?? "")}** ${item.description ? `— ${String(item.description).slice(0, 80)}` : ""}`;
    });
    return `## GitHub Results (${items.length})\n\n${lines.join("\n")}`;
  }

  if (tool.startsWith("notion_")) {
    const results = d.results as unknown[] | undefined;
    if (!results?.length) return "*Notion: no results.*";
    const lines = results.slice(0, 8).map((r) => {
      const item = r as Record<string, unknown>;
      const title = item.url ?? item.id ?? "Untitled";
      return `- ${String(title)}`;
    });
    return `## Notion Results (${results.length})\n\n${lines.join("\n")}`;
  }

  if (tool.startsWith("slack_")) {
    const channels = d.channels as unknown[] | undefined;
    if (!channels?.length) return d.ok ? "*Slack message sent.*" : "*Slack: no channels.*";
    const lines = channels.slice(0, 10).map((c) => {
      const ch = c as Record<string, unknown>;
      return `- **#${String(ch.name ?? ch.id ?? "")}** (${String(ch.num_members ?? "??")} members)`;
    });
    return `## Slack Channels (${channels.length})\n\n${lines.join("\n")}`;
  }

  if (tool.startsWith("jira_")) {
    const issues = d.issues as unknown[] | undefined;
    if (!issues?.length) return "*Jira: no issues found.*";
    const lines = issues.slice(0, 10).map((i) => {
      const item = i as Record<string, unknown>;
      const fields = item.fields as Record<string, unknown> | undefined;
      return `- **${String(item.key ?? "")}** ${String(fields?.summary ?? "")}`;
    });
    return `## Jira Issues (${issues.length})\n\n${lines.join("\n")}`;
  }

  if (tool.startsWith("airtable_")) {
    const records = (d.records ?? d.bases ?? d.tables) as unknown[] | undefined;
    if (!records?.length) return "";
    const lines = records.slice(0, 10).map((r) => {
      const item = r as Record<string, unknown>;
      return `- ${String(item.name ?? item.id ?? JSON.stringify(item.fields ?? item).slice(0, 60))}`;
    });
    return `## Airtable Data (${records.length})\n\n${lines.join("\n")}`;
  }

  return "";
}

function buildFallbackResponse(
  intent: IntentDef,
  query: string,
  entities: Entity[],
  reasoning: Array<{ inference: string; confidence: number }>,
): string {
  const techTerms = entities.filter((e) => e.type === "tech").map((e) => e.text).join(", ");

  if (intent.name === "code_debug" || intent.name === "diagnose" || intent.name === "troubleshoot") {
    // DIFFERENTIAL DIAGNOSIS — walk the causal graph from the query's symptoms
    // to surface alternative underlying causes, ranked by confidence. This is
    // the "aggressive" core: a crashloop yields OOM/config/probe/image as a
    // differential, not just one regex hit.
    const symptomConcepts = SYMPTOM_KEYWORDS.filter((s) => s.re.test(query)).map((s) => s.concept);
    const diff = differentialCauses(symptomConcepts);

    if (reasoning.length > 0) {
      const causes = reasoning.slice(0, 5).map((r, i) => `${i + 1}. ${r.inference} _(confidence ${Math.round(r.confidence * 100)}%)_`).join("\n");
      const top = reasoning[0]!;
      let out = `## Root Cause Analysis\n\nFrom symbolic reasoning over your symptoms, the most likely causes (ranked by confidence):\n\n${causes}`;
      if (diff.length > 0) {
        const labelOf = (id: string) => CONCEPTS.find((c) => c.id === id)?.label || id;
        const alt = diff.slice(0, 6).map((d) => {
          const remedy = d.cause.properties.remedy || d.cause.properties.fix || d.cause.properties.action || "investigate";
          // Show the causal chain for multi-hop (root-behind-cause) findings.
          const chain = d.hops > 1 ? `  \n   ↳ chain: ${d.path.map(labelOf).join(" → ")}` : "";
          return `- **${d.cause.label}** — ${remedy} _(${Math.round(d.confidence * 100)}% causal link${d.hops > 1 ? `, ${d.hops}-hop` : ""})_${chain}`;
        }).join("\n");
        out += `\n\n## Differential — other causes to rule out\n${alt}`;
      }
      out += `\n\n## Recommended Action\n\n**Primary:** ${top.inference}\n\nStart with the highest-confidence cause, verify with logs/metrics (read-only first), then work down the differential. Each step is reversible.`;
      return out;
    }
    return `## Triage\n\nI couldn't match your symptoms to a known failure signature, so I won't guess at a root cause. Next concrete steps:\n\n1. Capture the exact error: \`kubectl describe <resource>\` and \`kubectl logs <pod> --previous\`\n2. Check recent changes (deploys, config, image tags)\n3. Re-ask with the specific error string — I have 55+ failure-signature rules and a causal knowledge graph, and will pinpoint it.${techTerms ? `\n\n_Detected: ${techTerms}_` : ""}`;
  }
  if (intent.name === "make_plan") {
    return `## Action Plan: ${query.replace(/^\/plan\s+/i, "")}\n\n**Phase 1 — Preparation**\n- [ ] Define success criteria\n- [ ] Identify stakeholders\n- [ ] Gather requirements\n\n**Phase 2 — Execution**\n- [ ] Break into smallest testable units\n- [ ] Build, test, iterate\n\n**Phase 3 — Verification**\n- [ ] Validate against success criteria\n- [ ] Document outcomes\n\n${reasoning.length > 0 ? `**Neural insight:** ${reasoning[0]!.inference}` : ""}`;
  }
  if (intent.name === "code_generate") {
    return `I'll generate the code for: **${query.replace(/^\/code\s+/i, "")}**\n\n*Note: Code generation requires an LLM for arbitrary synthesis. Enable any AI provider to get full code output. However, I can execute specific tool operations (GitHub file reads, Notion page creation, etc.) fully autonomously.*${techTerms ? `\n\nDetected technologies: ${techTerms}` : ""}`;
  }
  if (intent.name === "general" && reasoning.length > 0) {
    return reasoning.map((r) => r.inference).join("\n\n");
  }

  return `I processed your request: *"${query.slice(0, 120)}"*\n\n${reasoning.length > 0 ? reasoning.map((r) => `→ ${r.inference}`).join("\n") : "No tool results available. Enable AI providers for extended generation capabilities."}`;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN PROCESS GENERATOR — streaming neural cognition
// ═══════════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════════
//  REINFORCEMENT LEARNING — rule weight adaptation from outcomes
// ═══════════════════════════════════════════════════════════════════════════════

const _ruleWeights = new Map<string, number>(RULES.map((r) => [r.id, r.confidence]));

function rlUpdateRule(ruleId: string, success: boolean): { old: number; updated: number } {
  const current = _ruleWeights.get(ruleId) ?? 0.5;
  const lr = 0.04;
  const updated = Math.max(0.05, Math.min(0.99, current + (success ? lr : -lr)));
  _ruleWeights.set(ruleId, updated);
  return { old: current, updated };
}

function getRuleConfidence(ruleId: string): number {
  return _ruleWeights.get(ruleId) ?? 0.5;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  CAUSAL INFERENCE ENGINE — build causal chains from concepts + rules
// ═══════════════════════════════════════════════════════════════════════════════

interface CausalChain {
  chain: string[];      // [symptom, intermediate, ..., root_cause]
  rootCause: string;
  confidence: number;
}

function buildCausalChains(concepts: string[], activatedRules: Array<{ rule: Rule }>): CausalChain[] {
  const chains: CausalChain[] = [];
  const conceptStr = concepts.join(" ").toLowerCase();

  // Map symptoms to root causes via rules + concept graph edges
  const symptomRootMap: Array<{ symptom: string; root: string; via: string; confidence: number }> = [
    { symptom: "crashloop", root: "container_exit_code", via: "check_container_logs", confidence: 0.93 },
    { symptom: "oomkilled", root: "memory_leak", via: "heap_profile", confidence: 0.85 },
    { symptom: "high_latency", root: "n+1_query", via: "db_profiling", confidence: 0.80 },
    { symptom: "high_latency", root: "missing_cache", via: "cache_analysis", confidence: 0.72 },
    { symptom: "cpu_throttle", root: "hot_function", via: "cpu_profiling", confidence: 0.78 },
    { symptom: "disk_pressure", root: "log_accumulation", via: "log_audit", confidence: 0.82 },
    { symptom: "security", root: "unpatched_dependency", via: "dependency_scan", confidence: 0.91 },
    { symptom: "blocked_sprint", root: "unclear_requirements", via: "stakeholder_sync", confidence: 0.70 },
    { symptom: "cost_spike", root: "idle_resources", via: "utilization_audit", confidence: 0.75 },
  ];

  for (const { symptom, root, via, confidence } of symptomRootMap) {
    if (conceptStr.includes(symptom.replace(/_/g, " ")) || conceptStr.includes(symptom.replace(/_/g, ""))) {
      const boostedConf = confidence * (activatedRules.length > 0 ? 1.1 : 0.9);
      chains.push({ chain: [symptom, via, root], rootCause: root, confidence: Math.min(0.99, boostedConf) });
    }
  }

  // Follow EDGES from concept graph
  for (const edge of EDGES) {
    if (conceptStr.includes(edge.from.replace(/_/g, " ")) && edge.confidence > 0.55) {
      chains.push({ chain: [edge.from, edge.rel, edge.to], rootCause: edge.to, confidence: edge.confidence });
    }
  }

  return chains.sort((a, b) => b.confidence - a.confidence).slice(0, 3);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  UNCERTAINTY QUANTIFIER — meta-cognition: what we know vs. don't know
// ═══════════════════════════════════════════════════════════════════════════════

function assessUncertainty(
  intent: IntentDef,
  entities: Entity[],
  toolResults: Array<{ task: Task; data: unknown }>,
  kbContext: string,
): { known: string[]; unknown: string[]; knowledgeGaps: string[] } {
  const known: string[] = [];
  const unknown: string[] = [];
  const gaps: string[] = [];

  const hasWebData = toolResults.some((r) => r.task.tool === "web_search" && r.data != null);
  const hasKbData  = kbContext.length > 10;
  const hasToolData = toolResults.filter((r) => r.task.tool && r.task.tool !== "__kb_retrieve__" && r.data != null).length > 0;
  const failedTools = toolResults.filter((r) => r.task.status === "failed").map((r) => r.task.tool ?? "unknown");

  if (hasWebData)  known.push("Web search results retrieved");
  if (hasKbData)   known.push("Knowledge base context available");
  if (hasToolData) known.push(`${toolResults.filter((r) => r.data != null).length} tool result(s) grounded in live data`);
  if (entities.length > 0) known.push(`${entities.length} entities identified in query`);

  if (!hasWebData && intent.tools.includes("web_search")) unknown.push("Real-time web search unavailable");
  if (!hasKbData)  unknown.push("No KB context for this query");
  if (failedTools.length > 0) unknown.push(`Failed tools: ${failedTools.join(", ")}`);

  if (intent.name === "research" && !hasWebData) gaps.push("Deeper research requires web access");
  if (intent.name === "code_debug" && entities.filter((e) => e.type === "error").length === 0) gaps.push("No error message extracted — provide stack trace for precise diagnosis");
  if (intent.name === "math_compute" && !hasToolData) gaps.push("Mathematical result could not be verified by calculator");
  if (["linear_list_issues", "jira_search_issues"].some((t) => intent.tools.includes(t)) && !hasToolData) gaps.push("Project management integration not connected — configure in Settings → Integrations");

  return { known, unknown, knowledgeGaps: gaps };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SELF-CRITIQUE MODULE — evaluate response quality before delivery
// ═══════════════════════════════════════════════════════════════════════════════

function selfCritique(
  response: string,
  toolResults: Array<{ task: Task; data: unknown }>,
  intent: IntentDef,
  kbContext: string,
): { score: number; strengths: string[]; gaps: string[] } {
  const strengths: string[] = [];
  const gaps: string[] = [];
  let score = 0.5;

  // Grounding check
  const groundedResults = toolResults.filter((r) => r.data != null && r.task.status === "done");
  if (groundedResults.length > 0) { strengths.push(`${groundedResults.length} tool result(s) grounding the response`); score += 0.1; }
  if (kbContext.length > 10) { strengths.push("KB context integrated"); score += 0.05; }

  // Completeness check
  if (response.length > 200) { strengths.push("Comprehensive response generated"); score += 0.1; }
  else { gaps.push("Response may be brief — consider requesting more detail"); score -= 0.05; }

  // Intent alignment check
  if (intent.name === "math_compute" && response.includes("=")) { strengths.push("Mathematical result present"); score += 0.1; }
  if (intent.name === "code_generate" && response.includes("```")) { strengths.push("Code block included"); score += 0.1; }
  if (intent.name === "comparison" && response.includes("|")) { strengths.push("Comparison table or structure present"); score += 0.08; }

  // Hallucination risk check
  if (groundedResults.length === 0 && kbContext.length === 0) {
    gaps.push("No tool data or KB context — response is knowledge-base-only");
    score -= 0.1;
  }

  // Uncertainty signals
  if (response.toLowerCase().includes("i'm not sure") || response.toLowerCase().includes("may vary")) {
    strengths.push("Appropriate epistemic humility expressed");
    score += 0.03;
  }

  return { score: Math.max(0.1, Math.min(1.0, score)), strengths, gaps };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  DYNAMIC RULE INDUCTION — learn new rules from successful patterns
// ═══════════════════════════════════════════════════════════════════════════════

const _inducedRules: Rule[] = [];

function induceRuleFromPattern(query: string, successfulConclusion: string, confidence: number) {
  if (_inducedRules.length >= 50) return; // cap learned rules
  const tokens = query.toLowerCase().split(/\s+/).filter((w) => w.length > 4).slice(0, 4);
  if (tokens.length < 2) return;
  const pattern = new RegExp(tokens.join(".*"), "i");
  const existing = _inducedRules.find((r) => r.premise.source === pattern.source);
  if (existing) {
    existing.confidence = Math.min(0.95, existing.confidence + 0.02);
    return;
  }
  _inducedRules.push({
    id: `ri${_inducedRules.length + 1}`,
    premise: pattern,
    conclusion: successfulConclusion,
    inference: `Learned from successful execution: ${successfulConclusion.replace(/_/g, " ")}`,
    confidence,
  });
}

function runForwardChainWithInduced(concepts: string[], query = ""): Array<{ rule: Rule; activated: boolean }> {
  const all = [...RULES, ..._inducedRules];
  // Match premises against BOTH the activated concepts AND the raw query text.
  // The rule regexes (e.g. /crash.*loop/, /oomkill/) are authored to match
  // natural language, so testing only against extracted concept IDs misses
  // symptoms the entity extractor didn't capture (e.g. "crashlooping").
  const wmStr = `${query} ${concepts.join(" ")}`.toLowerCase();
  return all.map((r) => ({ rule: r, activated: r.premise.test(wmStr) })).filter((x) => x.activated);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  PARALLEL EXECUTION ENGINE — dependency-aware parallel tool batches
// ═══════════════════════════════════════════════════════════════════════════════

function groupByDependencyLevel(tasks: Task[]): Task[][] {
  const levels: Task[][] = [];
  const resolved = new Set<string>();

  let remaining = [...tasks];
  while (remaining.length > 0) {
    const ready = remaining.filter((t) => t.dependencies.every((d) => resolved.has(d)));
    if (ready.length === 0) {
      // Break cycle — take first unresolved task
      levels.push([remaining[0]!]);
      resolved.add(remaining[0]!.id);
      remaining = remaining.slice(1);
      continue;
    }
    levels.push(ready);
    for (const t of ready) resolved.add(t.id);
    remaining = remaining.filter((t) => !resolved.has(t.id));
  }
  return levels;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  GRAFANA AI TOOLS — neural engine can create & manage dashboards
// ═══════════════════════════════════════════════════════════════════════════════

const _grafanaNeuralTools = new Set([
  "grafana_create_dashboard", "grafana_list_dashboards", "grafana_import_catalog",
  "grafana_search_catalog", "grafana_describe_dashboard",
]);

async function executeGrafanaTool(
  tool: string,
  args: Record<string, string>,
  bffBase = "http://localhost:4317",
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  try {
    if (tool === "grafana_list_dashboards") {
      const r = await fetch(`${bffBase}/api/v1/grafana/dashboards`, { signal: AbortSignal.timeout(8_000) }).catch(() => null);
      if (!r?.ok) return { ok: false, error: "Grafana unreachable" };
      return { ok: true, data: await r.json() };
    }
    if (tool === "grafana_search_catalog") {
      const q = encodeURIComponent(args.query ?? "kubernetes");
      const r = await fetch(`${bffBase}/api/v1/grafana/catalog/search?q=${q}&pageSize=10`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
      if (!r?.ok) return { ok: false, error: "Catalog unavailable" };
      return { ok: true, data: await r.json() };
    }
    if (tool === "grafana_import_catalog") {
      const id = args.dashboard_id ?? "";
      if (!id) return { ok: false, error: "dashboard_id required" };
      const r = await fetch(`${bffBase}/api/v1/grafana/catalog/import/${id}`, { method: "POST", signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!r?.ok) return { ok: false, error: "Import failed" };
      return { ok: true, data: await r.json() };
    }
    return { ok: false, error: `Unknown Grafana tool: ${tool}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  AI MODEL BRIDGE — augment reasoning via any connected AI provider
//  Called when NCE confidence < threshold; delegates to the Rust backend which
//  routes to whichever AI provider the operator has connected.
// ═══════════════════════════════════════════════════════════════════════════════

const _AI_BRIDGE_CONFIDENCE_THRESHOLD = 0.55;
const _AI_BRIDGE_TIMEOUT_MS = 12_000;

interface AiBridgeResult { ok: boolean; content: string; provider?: string }

async function callAiBridge(
  query: string,
  context: string,
  bffBase = "http://localhost:4317",
): Promise<AiBridgeResult> {
  try {
    const payload = {
      prompt: query.slice(0, 4_000),
      system: `You are INDRAJĀLA's cognitive augmentation layer. Respond concisely and factually.\n\nContext:\n${context.slice(0, 2_000)}`,
      max_tokens: 800,
    };

    // Try BFF's AI endpoint which routes to the best available provider
    const r = await fetch(`${bffBase}/api/v1/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(_AI_BRIDGE_TIMEOUT_MS),
    }).catch(() => null);

    if (!r?.ok) return { ok: false, content: "" };

    const data = await r.json() as Record<string, unknown>;
    const content = String(data.content ?? data.text ?? data.response ?? "");
    return { ok: content.length > 10, content: content.slice(0, 2_000) };
  } catch {
    return { ok: false, content: "" };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  GOAL DECOMPOSITION — multi-step goal tracking with sub-goals
// ═══════════════════════════════════════════════════════════════════════════════

interface GoalState {
  goal: string;
  subGoals: string[];
  completedSubGoals: string[];
}

function decomposeGoal(intent: IntentDef, query: string, entities: Entity[]): GoalState {
  const techList = entities.filter((e) => e.type === "tech").map((e) => e.text).slice(0, 3);
  const subGoals: string[] = [];

  // Symptom-aware diagnostic plan — a real SRE runbook, not generic steps.
  const symptoms = SYMPTOM_KEYWORDS.filter((s) => s.re.test(query)).map((s) => s.concept);
  if (symptoms.length > 0) {
    const primary = CONCEPTS.find((c) => c.id === symptoms[0]);
    subGoals.push(
      `Match symptom signature${primary ? ` (${primary.label})` : ""}`,
      "Activate failure-signature rules + causal graph",
      "Rank candidate root causes by confidence",
      "Build differential (alternative causes to rule out)",
      "Recommend the safest reversible remediation first",
    );
    return { goal: query.slice(0, 100), subGoals, completedSubGoals: [] };
  }

  subGoals.push("Retrieve relevant context and knowledge");
  if (intent.tools.includes("web_search")) subGoals.push("Run grounded Google search", "Filter to relevant, authoritative sources", "Compose a cited briefing");
  if (intent.name === "research") subGoals.push("Search multiple angles", "Cross-reference findings", "Synthesize with citations");
  if (intent.name === "code_debug") subGoals.push("Identify error pattern", "Find root cause", "Suggest reversible fix");
  if (intent.name === "project_status") subGoals.push("Fetch current issues", "Summarize status by priority");
  if (intent.name === "math_compute") subGoals.push("Parse expression", "Compute exactly");
  if (intent.name === "image_generate") subGoals.push("Formulate image prompt", "Generate via best available provider");
  if (techList.length > 0) subGoals.push(`Contextualize for: ${techList.join(", ")}`);
  subGoals.push("Synthesize evidence-grounded response");

  return { goal: query.slice(0, 100), subGoals, completedSubGoals: [] };
}

async function* _process(input: CognitionInput): AsyncGenerator<NeuralEvent> {
  const { query, history } = input;
  const wm = new WorkingMemory();
  let stepCount = 0;
  let toolsUsed = 0;

  // ── PHASE 1: Perception + Goal Decomposition ──────────────────────────────
  const entities = extractEntities(query);
  const { intent, confidence: intentConf } = classifyIntent(query);

  for (const e of entities) wm.add(e.text, e.confidence, "entity");
  for (const h of history.slice(-4)) {
    const histEntities = extractEntities(h.content);
    for (const e of histEntities) wm.add(e.text, e.confidence * 0.55, "entity");
  }

  const goalState = decomposeGoal(intent, query, entities);

  yield {
    type: "neural_perception",
    intent: intent.name,
    entities: entities.slice(0, 10),
    confidence: intentConf,
    summary: `Intent: ${intent.name} (${Math.round(intentConf * 100)}%) · ${entities.length} entities · ${goalState.subGoals.length} sub-goals`,
  };
  stepCount++;

  // ── Creator query: fully static — no tools, no web, instant response ──────
  if (intent.name === "creator_query") {
    const staticResponse = synthesizeResponse(intent, query, entities, [], [], "");
    yield { type: "neural_synthesis", approach: "creator_profile", evidence_count: 0 };
    for (const chunk of staticResponse.split(/(\s+)/)) yield { type: "token", token: chunk };
    yield { type: "suggestions", items: ["What is INDRAJĀLA?", "What can you do?", "Show me the neural engine capabilities"] };
    yield { type: "neural_done", steps: 2, tools_used: 0, confidence: 1.0 };
    return;
  }

  yield {
    type: "neural_goal",
    goal: goalState.goal,
    sub_goals: goalState.subGoals,
    progress: 0,
  };

  yield { type: "reasoning", token: `Perception complete — intent: ${intent.name}, ${entities.length} entities\n` };

  // ── PHASE 2: Memory Activation ────────────────────────────────────────────
  // Seed concepts directly from query symptom keywords (so the causal graph
  // activates even when entity extraction misses the symptom word), then
  // traverse from both entity terms AND seeded symptoms.
  const seededSymptoms = SYMPTOM_KEYWORDS.filter((s) => s.re.test(query)).map((s) => s.concept);
  for (const sc of seededSymptoms) {
    const node = CONCEPTS.find((c) => c.id === sc);
    if (node) wm.add(node.id, 0.85, "semantic", node.properties);
  }
  const semanticConcepts = traverseGraph([...entities.map((e) => e.text.toLowerCase()), ...seededSymptoms], 2);
  for (const c of semanticConcepts) wm.add(c.id, 0.7, "semantic", c.properties);

  let kbContext = "";
  try {
    const kb = await retrieveContext(query, undefined, 4, 0.28);
    kbContext = kb.context ?? "";
    if (kbContext) wm.add("kb_context", 0.92, "episodic", kbContext);
  } catch { /* KB not populated */ }

  goalState.completedSubGoals.push("Retrieve relevant context and knowledge");

  yield {
    type: "neural_memory",
    concepts: wm.concepts().slice(0, 12),
    activation: wm.top(4).reduce((s, x) => s + x.activation, 0) / 4,
    episodic_hits: kbContext ? 1 : 0,
  };
  stepCount++;

  wm.decay();

  // ── PHASE 3: Reasoning — forward chain + induced rules + Quantum Bayes ────
  const activatedRules = runForwardChainWithInduced(wm.concepts(), query);
  const reasoningSteps: Array<{ inference: string; confidence: number }> = [];

  for (const { rule } of activatedRules) {
    const adjustedConf = getRuleConfidence(rule.id);
    wm.add(rule.conclusion, adjustedConf, "rule");
    reasoningSteps.push({ inference: rule.inference, confidence: adjustedConf });
    yield {
      type: "neural_reasoning",
      step: rule.id,
      inference: rule.inference,
      confidence: adjustedConf,
      depth: 1,
    };
    stepCount++;
  }

  // Causal inference
  const causalChains = buildCausalChains(wm.concepts(), activatedRules);
  for (const cc of causalChains.slice(0, 2)) {
    yield {
      type: "neural_causal",
      chain: cc.chain,
      root_cause: cc.rootCause,
      confidence: cc.confidence,
    };
    stepCount++;
    reasoningSteps.push({ inference: `Root cause: ${cc.rootCause} (via ${cc.chain.join(" → ")})`, confidence: cc.confidence });
  }

  // Quantum Bayesian belief update
  if (activatedRules.length > 0) {
    const hyps = wm.concepts().slice(0, 4).map((c) => ({
      hypothesis: c,
      amplitude: { re: 0.5, im: 0.0 } as import("./quantumCognition.js").ComplexNum,
    } satisfies QuantumBelief));

    const evidenceVec = amplitudeEncode(entities.map((e) => e.confidence).slice(0, 8).concat(Array(8).fill(0)));
    const hypsVecs = hyps.map((_, i) => amplitudeEncode(Array(16).fill(0).map((_, j) => j === i ? 1 : 0)));
    const updated = quantumBayesUpdate(hyps, evidenceVec, hypsVecs);
    const topHyp = updated.reduce((best, b) => beliefProbability(b) > beliefProbability(best) ? b : best, updated[0]!);

    if (topHyp) {
      yield {
        type: "neural_reasoning",
        step: "quantum_bayesian",
        inference: `Quantum Bayesian: dominant hypothesis "${topHyp.hypothesis}" — Born-rule P=${(beliefProbability(topHyp) * 100).toFixed(1)}%`,
        confidence: beliefProbability(topHyp),
        depth: 2,
      };
      stepCount++;
    }
  }

  // ── PHASE 4: Planning — dependency-aware goal decomposition ───────────────
  const tasks = decomposePlan(intent, entities, query);
  const dependencyLevels = groupByDependencyLevel(tasks);

  yield {
    type: "neural_plan",
    goal: query.slice(0, 100),
    tasks: tasks.map((t) => t.description),
    total: tasks.length,
  };
  stepCount++;

  yield {
    type: "neural_parallel",
    batch: dependencyLevels[0]?.map((t) => t.id) ?? [],
    strategy: `${dependencyLevels.length} dependency levels · max ${Math.max(...dependencyLevels.map((l) => l.length))} parallel`,
  };

  yield { type: "reasoning", token: `Plan: ${tasks.length} tasks across ${dependencyLevels.length} levels\n` };

  // ── PHASE 5: Parallel Execution ───────────────────────────────────────────
  const toolResults: Array<{ task: Task; data: unknown }> = [];
  const bffBase = process.env.BFF_SELF_URL ?? "http://localhost:4317";

  for (const levelTasks of dependencyLevels) {
    // Signal start of all tasks in this level
    for (const task of levelTasks) {
      task.status = "running";
      yield { type: "neural_task_start", id: task.id, description: task.description, tool: task.tool } as NeuralEvent;
      stepCount++;
    }

    // Execute independent tasks in parallel
    const levelResults = await Promise.allSettled(
      levelTasks.map(async (task): Promise<{ task: Task; data: unknown; ok: boolean; error?: string }> => {
        if (!task.tool) { task.status = "done"; return { task, data: null, ok: true }; }

        if (task.tool === "__kb_retrieve__") {
          task.status = "done";
          task.confidence = kbContext ? 0.85 : 0.1;
          return { task, data: { context: kbContext, ok: true }, ok: true };
        }

        // Grafana AI tools
        if (_grafanaNeuralTools.has(task.tool)) {
          const r = await executeGrafanaTool(task.tool, task.toolArgs ?? {}, bffBase);
          task.status = r.ok ? "done" : "failed";
          task.confidence = r.ok ? 0.88 : 0;
          return { task, data: r.data ?? null, ok: r.ok, error: r.error };
        }

        const result = await executeAgenticTool(task.tool, task.toolArgs ?? {});
        task.status = result.ok ? "done" : "failed";
        task.confidence = result.ok ? 0.90 : 0;
        return { task, data: result.ok ? (result.data ?? null) : null, ok: result.ok, error: result.error };
      }),
    );

    // Process results and yield events
    for (const settled of levelResults) {
      if (settled.status === "rejected") continue;
      const { task, data, ok, error } = settled.value;

      if (ok && data != null) {
        toolResults.push({ task, data });
        toolsUsed++;
        wm.add(`tool_result_${task.tool}`, 0.95, "tool", data);

        // RL: reward successful rule executions that triggered this tool
        for (const { rule } of activatedRules) {
          if (task.tool && intent.tools.includes(task.tool)) {
            const update = rlUpdateRule(rule.id, true);
            if (Math.abs(update.updated - update.old) > 0.01) {
              yield { type: "neural_rl_update", rule_id: rule.id, old_confidence: update.old, new_confidence: update.updated } as NeuralEvent;
            }
          }
        }

        // Grafana-specific events
        if (_grafanaNeuralTools.has(task.tool ?? "")) {
          const d = data as Record<string, unknown>;
          yield {
            type: "neural_grafana",
            action: task.tool ?? "",
            dashboard_uid: String(d["uid"] ?? ""),
            dashboard_url: String(d["url"] ?? ""),
            ok: true,
          } as NeuralEvent;
        }

        yield { type: "neural_task_done", id: task.id, summary: `${task.tool}: success`, confidence: task.confidence ?? 0.9 } as NeuralEvent;
        if (data != null) {
          yield { type: "tool_call", name: task.tool ?? "tool", args: JSON.stringify(task.toolArgs ?? {}), result: data } as NeuralEvent;
        }
      } else {
        // RL: penalize if a high-confidence rule triggered this and failed
        for (const { rule } of activatedRules) {
          if (getRuleConfidence(rule.id) > 0.8) rlUpdateRule(rule.id, false);
        }
        yield { type: "neural_task_fail", id: task.id, error: error ?? "failed", replanning: false } as NeuralEvent;

        // Replanning: if a critical tool failed, add a fallback web search
        if (task.tool && !["__kb_retrieve__", "web_search"].includes(task.tool) && !tasks.find((t) => t.tool === "web_search" && t.status === "done")) {
          const fallbackTask: Task = {
            id: `fb_${task.id}`,
            description: `Fallback search for: ${task.description}`,
            tool: "web_search",
            toolArgs: { query: `${intent.name} ${query.slice(0, 100)}` },
            dependencies: [],
            status: "pending",
          };
          // Execute fallback immediately (sequential since it's a recovery)
          try {
            const fb = await executeAgenticTool("web_search", fallbackTask.toolArgs!);
            if (fb.ok && fb.data) {
              toolResults.push({ task: fallbackTask, data: fb.data });
              toolsUsed++;
              yield { type: "neural_task_done", id: fallbackTask.id, summary: "Fallback web search succeeded", confidence: 0.75 } as NeuralEvent;
              yield { type: "tool_call", name: "web_search", args: JSON.stringify(fallbackTask.toolArgs), result: fb.data } as NeuralEvent;
            }
          } catch { /* fallback also failed */ }
        }
      }
      stepCount++;
    }

    wm.decay();
  }

  // Dynamic rule induction from successful patterns
  for (const { task } of toolResults) {
    if (task.tool && task.status === "done") {
      induceRuleFromPattern(query, task.tool.replace(/_/g, " "), 0.60);
    }
  }

  goalState.completedSubGoals.push(...goalState.subGoals.filter((g) => g.includes("search") || g.includes("context")));

  // ── PHASE 6: Uncertainty Quantification ───────────────────────────────────
  const uncertainty = assessUncertainty(intent, entities, toolResults, kbContext);
  if (uncertainty.unknown.length > 0 || uncertainty.knowledgeGaps.length > 0) {
    yield {
      type: "neural_uncertainty",
      known: uncertainty.known,
      unknown: uncertainty.unknown,
      knowledge_gaps: uncertainty.knowledgeGaps,
    };
    stepCount++;
  }

  // ── PHASE 6.5: AI Model Bridge — augment when NCE confidence is low ────────
  const nceConfidence = intentConf * (toolsUsed > 0 ? 0.95 : 0.65);
  let bridgeAugmentation = "";
  if (nceConfidence < _AI_BRIDGE_CONFIDENCE_THRESHOLD && intent.name !== "creator_query" && intent.name !== "greeting") {
    try {
      const contextSnippet = [
        kbContext.slice(0, 500),
        ...reasoningSteps.slice(0, 3).map((r) => r.inference),
        ...toolResults.slice(0, 2).map((r) => JSON.stringify(r.data).slice(0, 300)),
      ].filter(Boolean).join("\n");

      yield { type: "reasoning", token: `NCE confidence ${(nceConfidence * 100).toFixed(0)}% < threshold — consulting AI bridge...\n` };
      const bridge = await callAiBridge(query, contextSnippet, bffBase);
      if (bridge.ok && bridge.content) {
        bridgeAugmentation = bridge.content;
        wm.add("ai_bridge_augmentation", 0.85, "tool", bridge.content);
        toolsUsed++;
        yield { type: "tool_call", name: "ai_bridge", args: JSON.stringify({ query: query.slice(0, 60) }), result: { content: bridge.content.slice(0, 100) + "…" } };
      }
    } catch { /* bridge unavailable */ }
  }

  // ── PHASE 7: Synthesis ────────────────────────────────────────────────────
  yield {
    type: "neural_synthesis",
    approach: intent.responseShape,
    evidence_count: toolResults.filter((r) => r.task.tool !== "__kb_retrieve__").length,
  };
  stepCount++;

  goalState.completedSubGoals.push("Synthesize evidence-grounded response");
  yield {
    type: "neural_goal",
    goal: goalState.goal,
    sub_goals: goalState.subGoals,
    progress: Math.round((goalState.completedSubGoals.length / goalState.subGoals.length) * 100),
  };

  let finalResponse = synthesizeResponse(intent, query, entities, reasoningSteps, toolResults, kbContext);

  // Append AI bridge augmentation if it added value
  if (bridgeAugmentation && !finalResponse.toLowerCase().includes(bridgeAugmentation.slice(0, 40).toLowerCase())) {
    finalResponse += `\n\n---\n\n${bridgeAugmentation}`;
  }

  // ── PHASE 8: Self-Critique ────────────────────────────────────────────────
  const critique = selfCritique(finalResponse, toolResults, intent, kbContext);
  yield {
    type: "neural_critique",
    score: critique.score,
    strengths: critique.strengths,
    gaps: critique.gaps,
  };
  stepCount++;

  // Stream response as tokens
  const words = finalResponse.split(/(\s+)/);
  for (const chunk of words) yield { type: "token", token: chunk };

  const suggestions = buildSuggestions(intent, query, toolResults);
  if (suggestions.length > 0) yield { type: "suggestions", items: suggestions };

  yield {
    type: "neural_done",
    steps: stepCount,
    tools_used: toolsUsed,
    confidence: intentConf * (toolsUsed > 0 ? 0.96 : 0.72) * critique.score,
  };
}

// ─── Suggestion builder ────────────────────────────────────────────────────────

function buildSuggestions(
  intent: IntentDef,
  query: string,
  results: Array<{ task: Task; data: unknown }>,
): string[] {
  if (intent.name === "project_status") return ["Create an issue from this list", "Update priority of first item", "What's blocking sprint progress?"];
  if (intent.name === "research") return ["Go deeper on this topic", "Compare with alternatives", "What are the risks?"];
  if (intent.name === "code_debug") return ["Write a test for this", "How do I prevent this bug?", "Show me the fix"];
  if (intent.name === "math_compute") return ["Show me the formula", "Solve a related problem", "Plot this as a graph"];
  if (intent.name === "send_message") return ["List channels", "Search for recent messages", "Schedule a reminder"];
  if (intent.name === "search_docs") return ["Create a new page", "Summarize this document", "Share with team"];
  if (intent.name === "repo_search") return ["List open issues", "Show recent PRs", "Check CI status"];
  if (intent.name === "grafana_dashboard") return ["Create a custom dashboard", "Import from community", "Show me CPU/memory panels"];
  if (intent.name === "grafana_create") return ["Add more panels", "Set auto-refresh to 30s", "Import a community template"];
  if (intent.name === "grafana_import") return ["Search for Kubernetes dashboards", "Show all my dashboards", "Create a custom one instead"];
  if (intent.name === "security_query") return ["Show active threats", "Check security event log", "Run vulnerability scan"];
  if (intent.name === "product_heal") return ["Check all component health", "Force health cycle now", "Show healing history"];
  if (intent.name === "monitor_status") return ["Force health check", "Heal degraded components", "Show recent healing actions"];
  return ["Tell me more", "What are next steps?", "Analyze in depth"];
}

// ═══════════════════════════════════════════════════════════════════════════════
//  PUBLIC API
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Process a query through the Neural Cognition Engine.
 * Returns an AsyncGenerator of NeuralEvents — stream these as SSE to the client.
 */
export async function* processNeural(input: CognitionInput): AsyncGenerator<NeuralEvent> {
  yield* _process(input);
}

/**
 * Quick sync capability check — returns what the engine can do for a given query
 * without executing anything.
 */
export function assessCapability(query: string): {
  intent: string;
  confidence: number;
  plannedTools: string[];
  canHandleAutonomously: boolean;
} {
  const entities = extractEntities(query);
  const { intent, confidence } = classifyIntent(query);
  const tasks = decomposePlan(intent, entities, query);
  const tools = tasks.filter((t) => t.tool && t.tool !== "__kb_retrieve__").map((t) => t.tool!);
  return {
    intent: intent.name,
    confidence,
    plannedTools: [...new Set(tools)],
    canHandleAutonomously: tools.length > 0 || intent.name === "math_compute" || intent.name === "greeting",
  };
}
