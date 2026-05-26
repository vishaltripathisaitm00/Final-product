// ui/aether-server/src/tools.ts — Agentic tool registry for Nārada.
//
// Phase 1: read-only kubectl list. The LLM emits a tool_call referencing
// one of these definitions; this module dispatches the execution to the
// Rust backend and returns the JSON result, which is fed back into the
// next chat completion as a `tool` message.
//
// Adding a new tool:
//   1. Append an OpenAI-style schema to TOOL_SCHEMAS.
//   2. Add the matching case in executeTool() that calls the Rust endpoint.
//   3. (Mutating tools only) gate it behind requireApproval(toolName).

import { forwardBackendJson, fetchBackendPlatforms } from "./backendClient.js";
import type { PlatformDoc } from "./types.js";
import { gitCommitSpecFolder } from "./gitTool.js";
import { lintManifest } from "./kubeLinter.js";
import { getStackBundle, listStackBundles } from "./deployStacks.js";
import { getManifestTemplate, listManifestTemplates, validateManifestYaml } from "./manifestTemplates.js";
import { webSearchTool, webFetchTool } from "./webTools.js";

export type ToolName =
  | "kubectl_list"
  | "kubectl_get"
  | "kubectl_logs"
  | "kubectl_apply"
  | "kubectl_delete"
  | "kubectl_scale"
  | "kubectl_exec"
  | "collect_diagnostics"
  | "ssh_exec"
  | "endpoint_probe"
  | "cert_scan"
  | "cost_advisor"
  | "security_scan"
  | "security_drift"
  | "anomaly_predict"
  | "git_commit"
  | "metrics_usage"
  | "gen_docs"
  | "generate_report"
  | "production_audit"
  | "healing_patch"
  | "deploy_stack"
  | "manifest_template"
  | "web_search"
  | "web_fetch";

export interface ToolDefinition {
  type: "function";
  function: {
    name: ToolName;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const TOOL_SCHEMAS: ToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "kubectl_list",
      description:
        "List Kubernetes resources of a given kind on a connected platform. " +
        "Read-only — never mutates the cluster. Use this whenever the user " +
        "asks 'how many', 'show me', 'list', 'what is running' about pods, " +
        "deployments, services, nodes, namespaces, configmaps, secrets, " +
        "ingresses, statefulsets, daemonsets, jobs, cronjobs, or PVCs.",
      parameters: {
        type: "object",
        properties: {
          platform_id: {
            type: "string",
            description:
              "The connected platform's UUID. Must be one of the platforms " +
              "listed in the system prompt's 'Connected platforms' block. " +
              "Do not invent IDs.",
          },
          kind: {
            type: "string",
            description:
              "Resource kind. Accepts short or long forms: 'pod', 'po', 'pods', " +
              "'deployment', 'deploy', 'svc', 'service', 'ns', 'namespace', " +
              "'node', 'no', 'configmap', 'cm', 'secret', 'sec', 'ingress', 'ing', " +
              "'statefulset', 'sts', 'daemonset', 'ds', 'job', 'cronjob', 'cj', " +
              "'persistentvolumeclaim', 'pvc'.",
          },
          namespace: {
            type: "string",
            description:
              "Namespace to scope the query to. Omit for cluster-scoped " +
              "resources (node, namespace) or to list across all namespaces.",
          },
          limit: {
            type: "integer",
            description: "Optional max items (default 50, hard cap 200).",
            minimum: 1,
            maximum: 200,
          },
        },
        required: ["platform_id", "kind"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manifest_template",
      description:
        "Fetch a canonical, SNE-compliant starter YAML for a Kubernetes kind. " +
        "ALWAYS call this BEFORE kubectl_apply when you do not already have a " +
        "complete manifest in hand. The returned YAML has apiVersion, kind, " +
        "metadata.name placeholder, requests/limits, non-root securityContext, " +
        "probes, and standard labels pre-baked. Fill in the REPLACE_* tokens " +
        "(at minimum: name, namespace, image with a PINNED tag) and pass the " +
        "result to kubectl_apply. Supported kinds: deployment, statefulset, " +
        "daemonset, service, ingress, configmap, secret, namespace, cronjob, " +
        "horizontalpodautoscaler, networkpolicy, poddisruptionbudget.",
      parameters: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            description:
              "Resource kind to template. Case-insensitive. Examples: " +
              "'deployment', 'service', 'ingress', 'configmap', 'cronjob'.",
          },
        },
        required: ["kind"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kubectl_apply",
      description:
        "Server-side apply a Kubernetes manifest YAML. Creates or updates " +
        "resources (Deployment, Service, ConfigMap, Secret, Ingress, etc.). " +
        "ALWAYS call this with dry_run=true the first time to preview the " +
        "change and report the diff to the operator. Only call again with " +
        "dry_run=false after the operator explicitly approves in their next " +
        "message. Requires the operator to have Admin role. If you don't " +
        "already have a complete manifest, call manifest_template(kind=...) " +
        "FIRST to get a clean SNE-compliant starter — never hand-write " +
        "structural fields like apiVersion/kind/metadata.name from memory.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string", description: "Connected platform UUID." },
          manifest_yaml: {
            type: "string",
            description:
              "Full YAML manifest. May contain multiple documents separated by '---'. " +
              "Each document must include apiVersion, kind, and metadata.name. " +
              "metadata.namespace is required for namespaced kinds.",
          },
          dry_run: {
            type: "boolean",
            description:
              "When true (DEFAULT — always prefer this on the first call), the " +
              "server validates and returns the diff but does NOT persist.",
          },
        },
        required: ["platform_id", "manifest_yaml"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kubectl_get",
      description:
        "Fetch a single Kubernetes resource by name with its complete spec, " +
        "status, labels, annotations, and metadata. Use this when the operator " +
        "asks about a specific resource (\"why is pod X failing\", \"what image " +
        "is deployment Y running\", \"show me service Z\"). Read-only.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          kind: { type: "string", description: "pod, deployment, service, configmap, secret, ingress, route, etc." },
          name: { type: "string" },
          namespace: { type: "string", description: "Required for namespaced kinds." },
        },
        required: ["platform_id", "kind", "name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kubectl_logs",
      description:
        "Tail logs from a pod (optionally a specific container). Use this for " +
        "debugging crashes, errors, slow startups. Set previous=true after a " +
        "crash to read the previous container's logs. Read-only.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          pod: { type: "string", description: "Exact pod name." },
          namespace: { type: "string" },
          container: { type: "string", description: "Container name (omit if pod has only one)." },
          tail_lines: { type: "integer", minimum: 1, maximum: 2000, description: "Default 200, max 2000." },
          previous: { type: "boolean", description: "Read previous container instance after a crash." },
        },
        required: ["platform_id", "pod", "namespace"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kubectl_scale",
      description:
        "Scale a Deployment, StatefulSet, or ReplicaSet to a target replica " +
        "count. ALWAYS dry_run=true first to preview; only call with " +
        "dry_run=false after operator approval. Requires Admin.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          kind: { type: "string", description: "deployment | statefulset | replicaset" },
          name: { type: "string" },
          namespace: { type: "string" },
          replicas: { type: "integer", minimum: 0, description: "Target replica count. 0 effectively pauses workloads." },
          dry_run: { type: "boolean" },
        },
        required: ["platform_id", "kind", "name", "namespace", "replicas"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kubectl_delete",
      description:
        "Delete a named Kubernetes resource on a connected platform. " +
        "ALWAYS call with dry_run=true first to confirm the resource exists " +
        "and the operator wants it deleted, then call with dry_run=false " +
        "only after explicit approval. Requires Admin role.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          kind: { type: "string", description: "Resource kind (pod, deployment, service, configmap, etc.)." },
          name: { type: "string", description: "Exact resource name." },
          namespace: { type: "string", description: "Required for namespaced kinds." },
          dry_run: { type: "boolean", description: "Preview-only when true." },
        },
        required: ["platform_id", "kind", "name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kubectl_exec",
      description:
        "Run a command inside a pod (or a named container) and return its " +
        "stdout, stderr, and exit code. Use this for debugging: 'curl the " +
        "health endpoint from inside the pod', 'check filesystem usage', " +
        "'cat a config file'. NOT for interactive sessions — output is " +
        "captured once after the command exits or the timeout fires. Requires Admin.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          pod: { type: "string" },
          namespace: { type: "string" },
          container: { type: "string", description: "Container name (omit if pod has only one)." },
          command: {
            type: "array",
            items: { type: "string" },
            description: "Command + args, e.g. [\"sh\",\"-c\",\"df -h | head\"].",
          },
          timeout_seconds: { type: "integer", minimum: 1, maximum: 120 },
        },
        required: ["platform_id", "pod", "namespace", "command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "collect_diagnostics",
      description:
        "Snapshot the cluster's current state into one report: nodes, namespaces, " +
        "pods (with a separate 'failed_pods' shortlist of anything not Running/Succeeded), " +
        "recent events, and on OpenShift the ClusterOperator status. Use this when " +
        "the operator asks for 'must-gather', 'sosreport', 'diagnostics', or 'gather " +
        "everything'. Fast, API-only, read-only.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          namespaces: {
            type: "array",
            items: { type: "string" },
            description: "Optional namespace allow-list. Empty/omitted = cluster-wide.",
          },
          per_kind_limit: { type: "integer", minimum: 10, maximum: 1000, description: "Default 200." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "endpoint_probe",
      description:
        "SNE §4 Gate B — probe an HTTP(S) URL and assert 2xx within budget. " +
        "Use this after applying a Service / Ingress / Route to verify the " +
        "endpoint is actually reachable, not just that the apply returned 200. " +
        "Retries with backoff. Self-signed certs are accepted.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string" },
          allow_redirect: { type: "boolean" },
          timeout_seconds: { type: "integer", minimum: 1, maximum: 30 },
          retries: { type: "integer", minimum: 1, maximum: 30 },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cert_scan",
      description:
        "SNE §5.2 — Certificate Lifecycle Manager. Enumerates kubernetes.io/tls " +
        "Secrets on the platform (cluster-wide or one namespace), parses each " +
        "cert's expiry, and returns the inventory bucketed by criticality " +
        "(<7d critical, <30d warning, ≥30d ok).",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          namespace: { type: "string", description: "Omit for cluster-wide scan." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "security_scan",
      description:
        "SNE §4 Gate E — Security posture scan over running Pods. Returns " +
        "per-pod findings: privileged containers, hostPath/hostNetwork/hostPID, " +
        "missing securityContext, run-as-root risk, mutable image tags, missing " +
        "resource declarations. Each pod gets a posture score 0–100; cluster " +
        "average is in summary.cluster_posture_score.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          namespace: { type: "string", description: "Omit to scan cluster-wide." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "security_drift",
      description:
        "SNE §5.4 — Security drift detector. Diffs the current pod security " +
        "findings against the stored baseline; returns new findings since " +
        "baseline. Set set_baseline=true to capture the current state as the " +
        "new baseline (use after intentional hardening changes).",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          namespace: { type: "string" },
          set_baseline: { type: "boolean", description: "Overwrite baseline with current scan." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "metrics_usage",
      description:
        "SNE §4 Gate C — live CPU/memory usage from the cluster's metrics-server " +
        "(metrics.k8s.io API). Returns per-pod or per-node actual consumption. " +
        "When metrics-server is not installed, the response has " +
        "metrics_server_present:false with a warning — fall back to declared requests.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          kind: { type: "string", enum: ["pod", "node"], description: "Default 'pod'." },
          namespace: { type: "string", description: "Pod kind only; omit for cluster-wide." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "gen_docs",
      description:
        "SNE §7.2 — Zero-Drift Documentation generator. Fetches live cluster " +
        "state for the named workload and returns a Markdown README + RUNBOOK. " +
        "Use this when the operator asks for documentation, README, or runbook " +
        "for a deployed resource.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          kind: { type: "string", description: "deployment, statefulset, daemonset, etc." },
          name: { type: "string" },
          namespace: { type: "string" },
        },
        required: ["platform_id", "kind", "name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_report",
      description:
        "INDRAJALA documentation engine — generate a full report or design " +
        "document (HLD, compliance audit, capacity plan, incident post-mortem, " +
        "architecture overview) as a downloadable file. Use this when the operator " +
        "asks to 'generate', 'create', or 'build' a report or document from a " +
        "natural-language goal. For documenting a single existing workload as a " +
        "README/runbook, use gen_docs instead.",
      parameters: {
        type: "object",
        properties: {
          goal: {
            type: "string",
            description:
              "The documentation request in natural language, e.g. " +
              "'HLD for the production cluster' or 'compliance audit for the last 24h'.",
          },
          format: {
            type: "string",
            enum: ["pdf", "docx", "html", "markdown"],
            description: "Output format. Defaults to pdf.",
          },
        },
        required: ["goal"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "deploy_stack",
      description:
        "Return the install manifest YAML for a well-known cluster stack: " +
        "prometheus / cert-manager / chaos-mesh / opentelemetry / metrics-server. " +
        "The LLM should ALWAYS pass the result through kubectl_apply with " +
        "dry_run=true first so the operator can review. Use this when the " +
        "operator asks for 'install prometheus', 'deploy metrics-server', " +
        "'set up chaos mesh', etc.",
      parameters: {
        type: "object",
        properties: {
          stack: {
            type: "string",
            enum: ["prometheus", "cert-manager", "chaos-mesh", "opentelemetry", "metrics-server"],
          },
        },
        required: ["stack"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "production_audit",
      description:
        "SNE — production-readiness scorecard. Fans out to security_scan, " +
        "cert_scan, and anomaly trends; returns a single verdict " +
        "(READY / READY_WITH_CAVEATS / NOT_READY) plus a numerical " +
        "overall_score. Use this after a major change or before promoting " +
        "a cluster to production.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          namespace: { type: "string", description: "Optional scope to one namespace." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "healing_patch",
      description:
        "SNE §3 — Deterministic healing-patch generator. Consumes a " +
        "self_correction error_class (IMAGE_PULL / CRASH_LOOP / OOM_KILLED / " +
        "CONFIG_ERROR / CONTAINER_INIT / IMAGE_NAME / PENDING) and returns " +
        "an apply-ready strategic-merge patch YAML. Always dry-run apply " +
        "the returned patch before approving.",
      parameters: {
        type: "object",
        properties: {
          error_class: { type: "string" },
          workload_kind: { type: "string", description: "deployment / statefulset / etc." },
          workload_name: { type: "string" },
          namespace: { type: "string" },
          container: { type: "string", description: "Container name to patch. Defaults to all." },
          memory_factor: { type: "number", description: "OOM bump factor. Default 2.0." },
        },
        required: ["error_class", "workload_kind", "workload_name", "namespace"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_commit",
      description:
        "SNE §7 — GitOps. Snapshots the spec folder (every AI-work entry: " +
        "question / answer / tool_calls / DAG / manifest) into git. Initializes " +
        "the repo on first call. Optionally pushes to a remote if `push:true` " +
        "and a `remote_url` is provided. When `open_pr:true` and the `gh` CLI " +
        "is on PATH against a GitHub remote, opens a Pull Request automatically.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string", description: "Commit message. Default: '[SNE] auto-commit <ISO>'." },
          push: { type: "boolean", description: "When true, push to origin after commit." },
          remote_url: { type: "string", description: "Remote URL to set as 'origin' before pushing." },
          branch: { type: "string", description: "Default 'main'." },
          open_pr: { type: "boolean", description: "Open a PR via `gh` after pushing (requires gh + GitHub remote)." },
          pr_base: { type: "string", description: "PR base branch. Default 'main'." },
          pr_body: { type: "string", description: "PR description body. Default: auto-generated." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "anomaly_predict",
      description:
        "SNE §5.1 — Anomaly prediction. Runs least-squares regression on " +
        "the platform's history samples (CPU / memory / etc.) and projects " +
        "whether each metric is on track to breach a threshold within the " +
        "given horizon. Returns per-metric level (ok / warning / high / critical) " +
        "and projected hours-to-breach.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          metrics: { type: "array", items: { type: "string" }, description: "Default: cpu_usage_pct, memory_usage_pct." },
          threshold: { type: "number", description: "Default 90." },
          horizon_hours: { type: "integer", description: "Default 72." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cost_advisor",
      description:
        "SNE §5.3 — Cost Optimization Advisor. Walks Deployments + StatefulSets " +
        "and surfaces over/under-provisioning vs node allocatable. Per-workload " +
        "recommendation: 'set_requests' (none declared), 'idle_candidate' (very low), " +
        "'limit_too_high' (limit > 4x request), or 'ok'.",
      parameters: {
        type: "object",
        properties: {
          platform_id: { type: "string" },
          namespace: { type: "string", description: "Omit to scan cluster-wide." },
        },
        required: ["platform_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ssh_exec",
      description:
        "Run a shell command on a remote host over SSH. Use this for node-level " +
        "operations the kube API can't reach (collect sosreport, check journald, " +
        "inspect kubelet logs, run iptables -L). Requires Admin. The operator must " +
        "provide host/username/credentials in their question — never invent them.",
      parameters: {
        type: "object",
        properties: {
          host: { type: "string" },
          port: { type: "integer", minimum: 1, maximum: 65535, description: "Default 22." },
          username: { type: "string" },
          password: { type: "string", description: "Use exactly one of password / private_key_pem." },
          private_key_pem: { type: "string", description: "Full PEM body including BEGIN/END lines." },
          passphrase: { type: "string", description: "Passphrase for private_key_pem if encrypted." },
          command: { type: "string", description: "Shell command to run, e.g. 'sos report --batch -o kubernetes'." },
          node_id: { type: "string", description: "Logical identifier for idempotency caching. Default = host." },
          timeout_seconds: { type: "integer", minimum: 1, maximum: 300 },
        },
        required: ["host", "username", "command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the public web for an operator-supplied query. Uses Tavily " +
        "or Brave when an API key is configured, otherwise DuckDuckGo " +
        "instant answers. Returns structured `{provider, results: " +
        "[{title, url, snippet}]}`. Read-only. Outbound calls go through " +
        "the egress allowlist; cloud-metadata and private IP ranges are " +
        "blocked. Use this when the operator asks 'what's the latest', " +
        "'how do I' for things outside cluster state.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search terms." },
          limit: { type: "integer", minimum: 1, maximum: 20, description: "Max results (default 5)." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description:
        "Fetch a single URL and return its readable text plus extracted " +
        "links. Strips scripts, styles, iframes, and SVG before serving " +
        "the body to the model — no executable content reaches the agent. " +
        "Outbound goes through the egress allowlist; SSRF / cloud-metadata " +
        "endpoints are blocked. Read-only. Use for inspecting a runbook, " +
        "spec, blog post, or API doc the operator pointed you to.",
      parameters: {
        type: "object",
        properties: {
          url:       { type: "string", description: "Absolute http(s) URL." },
          max_chars: { type: "integer", minimum: 500, maximum: 20000, description: "Cap on text returned (default 6000)." },
        },
        required: ["url"],
      },
    },
  },
];

export interface ToolCallResult {
  /** JSON-serialized result that the LLM will see as the tool message. */
  content: string;
  /** True if execution failed before reaching the backend. */
  client_error: boolean;
}

/**
 * Dispatch a single tool call to the Rust backend.
 *
 * The bearer token is the user's session token — Rust verifies it via
 * `require_role` before executing. So tool execution inherits the
 * operator's authorization, not a service identity.
 */
const MUTATING_TOOL_NAMES: ReadonlySet<string> = new Set([
  "kubectl_apply", "kubectl_delete", "kubectl_scale", "kubectl_exec", "ssh_exec",
]);

// ─── Placeholder-argument detection ─────────────────────────────────────
//
// LLMs frequently fall back to placeholder strings ("pod_name", "your-pod",
// "<name>", "REPLACE_NAME", etc.) when they don't know the real value but
// still want to satisfy a required parameter. The result is a 404 cascade
// that eats the iteration budget. We catch those strings BEFORE forwarding
// to Rust and feed back a structured error telling the model to call
// kubectl_list first to discover real names.

const PLACEHOLDER_TOKENS = new Set([
  "name", "pod_name", "podname", "pod-name", "your-pod", "your_pod",
  "pod1", "pod_1", "example-pod", "example_pod", "examplepod", "test-pod",
  "service_name", "service-name", "your-service", "deployment_name",
  "deployment-name", "your-deployment", "container_name", "container-name",
  "your-container", "ns_name", "namespace_name", "your-namespace",
  "your_namespace", "example-namespace", "example_namespace",
  "node_name", "node-name", "your-node", "image_name", "image-name",
  "configmap_name", "secret_name", "ingress_name", "route_name",
  "resource_name", "object_name", "placeholder", "example", "todo",
  "todo_name", "fixme", "xxx", "yyy", "zzz", "foo", "bar", "baz",
  "name_here", "name-here", "the-name", "the_name", "thename",
]);

const PLACEHOLDER_PATTERNS = [
  /^<.*>$/,                    // <name>, <pod-name>
  /^\[.*\]$/,                  // [name]
  /^\{.*\}$/,                  // {name}
  /^replace[_-]/i,             // REPLACE_NAME, replace-me
  /^example[_-]/i,             // example-pod
  /^your[_-]/i,                // your-pod, your-namespace
  /^my[_-]/i,                  // my-pod (still suspicious as a tool arg)
  /^todo[_-]?/i,               // TODO, todo-name
  /^placeholder/i,             // placeholder, placeholder-name
  /^(insert|enter|put)[_-]/i,  // INSERT_NAME
  /^name[_-]?of[_-]/i,         // name_of_pod
  /^the[_-](pod|service|deployment|namespace|container)$/i,
];

function isPlaceholderValue(v: unknown): boolean {
  if (typeof v !== "string") return false;
  const trimmed = v.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_TOKENS.has(lower)) return true;
  for (const p of PLACEHOLDER_PATTERNS) if (p.test(trimmed)) return true;
  return false;
}

interface PlaceholderViolation {
  field: string;
  value: string;
  hint: string;
}

/** Returns a list of placeholder violations for a tool's args, or [] if clean. */
function detectPlaceholderArgs(name: string, args: unknown): PlaceholderViolation[] {
  const a = (args ?? {}) as Record<string, unknown>;
  const v: PlaceholderViolation[] = [];

  // Per-tool fields we care about. Only checks fields the model has to fill
  // with a *concrete* identifier — never something like a free-text command.
  const fields: Record<string, string[]> = {
    kubectl_get: ["name", "namespace"],
    kubectl_logs: ["pod", "namespace", "container"],
    kubectl_exec: ["pod", "namespace", "container"],
    kubectl_delete: ["name", "namespace"],
    kubectl_scale: ["name", "namespace"],
    kubectl_list: ["namespace"],
  };
  const watch = fields[name];
  if (!watch) return v;

  for (const f of watch) {
    const val = a[f];
    if (isPlaceholderValue(val)) {
      v.push({
        field: f,
        value: String(val),
        hint:
          f === "name" || f === "pod"
            ? "Call kubectl_list first with the right kind + namespace to discover the real resource name, then re-invoke this tool with the actual name."
            : f === "namespace"
              ? "Use the exact namespace string the operator gave you (or omit it for cluster-wide queries). Do not invent a name."
              : "Replace this placeholder with the real value from a prior tool result.",
      });
    }
  }
  return v;
}

export type PermissionMode = "plan" | "auto" | "full_access";

/** Mutation gating driven by the operator-chosen permission mode.
 *
 *  - "plan":        every mutation is force-coerced into a dry-run by the
 *                   caller before this guard runs; here we ALSO refuse any
 *                   non-dry-run attempt as a belt-and-braces.
 *  - "auto":        approval keyword required to apply real mutations
 *                   (default behaviour — Claude-Code "default" mode).
 *  - "full_access": approval keyword check bypassed. The model can apply
 *                   mutations autonomously. Server-side SNE constitutional
 *                   invariants still apply (no mutable tags, requests+limits,
 *                   non-root securityContext, etc.) — `full_access` only
 *                   removes the human-in-the-loop step, not the safety checks.
 */
function blockUnauthorizedMutation(
  name: string,
  args: unknown,
  lastUserMessage?: string,
  mode: PermissionMode = "auto",
): string | null {
  if (!MUTATING_TOOL_NAMES.has(name)) return null;
  const argsObj = args as Record<string, unknown> | null;
  const dryRun = argsObj?.dry_run === true;

  if (mode === "full_access") {
    // Operator opted in to autonomous execution. SNE invariants stay enforced
    // server-side — this only removes the in-chat approval gate.
    return null;
  }

  if (dryRun) return null;

  if (mode === "plan") {
    return "Plan mode is active — real mutations are not permitted. The model must keep dry_run=true. Switch to Auto or Full Access mode if you intend to apply changes.";
  }

  const text = (lastUserMessage ?? "").trim().toLowerCase();
  if (!text) {
    return "Mutation blocked: no operator message recorded. Run with dry_run=true first.";
  }
  const STRONG = /(approve\s+(and|&)\s+(apply|deploy|run|execute)|i\s+approve|approved\s*[—-]?\s*proceed|proceed\s+with\s+(apply|deploy))/;
  if (STRONG.test(text)) return null;

  // Lead-with-approval check: the message must START with one of these
  // (allowing a couple of leading words at most).
  const LEAD = /^(yes|ok(ay)?|sure|go\s*ahead|do\s*it|approve(d)?|apply(\s+it)?|confirm(ed)?|proceed|run\s*it|execute(\s+it)?|scale\s*it|delete\s*it|ship\s*it)\b/;
  if (LEAD.test(text)) return null;

  // Short messages can be a one-word approval mid-sentence.
  if (text.length <= 24 && /\b(yes|approve|approved|go|do\s*it)\b/.test(text)) return null;

  return "Mutation blocked: the operator's last message did not clearly approve this action. Phrases like 'yes', 'approve and apply', 'go ahead' at the START of their reply authorise the real run, OR switch to Full Access mode to let Nārada apply autonomously. Run with dry_run=true again and let the operator review.";
}

/**
 * Snap a model-supplied `platform_id` to a real connected platform.
 *
 * Every kubectl tool requires a 36-char platform UUID. Small / cloud
 * models cannot reliably copy a UUID — a single wrong character makes
 * the backend return `platform_not_found`, which then derails the whole
 * turn. Here we resolve whatever the model passed against the actual
 * connected-platforms list: an exact match is kept; anything else snaps
 * to the sole connected platform (or the first, if several). The model
 * never has to get the UUID right.
 */
async function resolvePlatformId(
  args: Record<string, unknown>,
  userToken: string | undefined,
): Promise<Record<string, unknown>> {
  if (typeof args.platform_id !== "string") return args;
  let platforms: PlatformDoc[] = [];
  try {
    platforms = (await fetchBackendPlatforms(userToken)) ?? [];
  } catch {
    return args; // platform lookup failed — leave the call untouched
  }
  const first = platforms[0];
  if (!first) return args;
  const given = args.platform_id.trim();
  if (platforms.some((p) => p.id === given)) return args; // already valid
  // The model mangled the UUID (or passed a stale one). Snap to the only
  // connected platform — or the first, when more than one is connected.
  return { ...args, platform_id: first.id };
}

export async function executeTool(
  name: string,
  args: unknown,
  userToken: string | undefined,
  lastUserMessage?: string,
  permissionMode: PermissionMode = "auto",
): Promise<ToolCallResult> {
  // Plan mode safety net: force-coerce every mutating call to dry_run=true
  // even if the model emitted dry_run=false. The guard below still runs as
  // a redundant check.
  if (permissionMode === "plan" && MUTATING_TOOL_NAMES.has(name)) {
    const aObj = (args ?? {}) as Record<string, unknown>;
    args = { ...aObj, dry_run: true };
  }

  // Correct a mangled / stale platform_id before any guard or dispatch
  // reads it — turns a guaranteed platform_not_found into a clean call.
  if (args && typeof args === "object" && "platform_id" in (args as object)) {
    args = await resolvePlatformId(args as Record<string, unknown>, userToken);
  }

  const guard = blockUnauthorizedMutation(name, args, lastUserMessage, permissionMode);
  if (guard) {
    return { content: JSON.stringify({ error: "approval_required", detail: guard, permission_mode: permissionMode }), client_error: true };
  }

  // Placeholder guard — refuse calls where the model passed a generic
  // placeholder ("pod_name", "<name>", "your-pod") instead of a concrete
  // identifier discovered from a prior tool call. For namespaced lookups
  // (kubectl_get / kubectl_logs / kubectl_exec) we also pre-emptively run
  // kubectl_list for the same kind+namespace so the next iteration has
  // real names to choose from — turns a guaranteed 404 spiral into a
  // single-call recovery.
  const placeholderViolations = detectPlaceholderArgs(name, args);
  if (placeholderViolations.length > 0) {
    const a = (args ?? {}) as Record<string, unknown>;
    const platformId = typeof a.platform_id === "string" ? a.platform_id : "";
    const namespace = typeof a.namespace === "string" && !isPlaceholderValue(a.namespace) ? a.namespace : undefined;
    let kind: string | undefined;
    if (name === "kubectl_get" || name === "kubectl_delete" || name === "kubectl_scale") {
      kind = typeof a.kind === "string" ? a.kind : undefined;
    } else if (name === "kubectl_logs" || name === "kubectl_exec") {
      kind = "pod";
    }

    let discovery: unknown = undefined;
    if (platformId && kind) {
      try {
        const listArgs: Record<string, unknown> = { platform_id: platformId, kind };
        if (namespace) listArgs.namespace = namespace;
        const listed = await forwardBackendJson("/api/v1/tools/kubectl/list", "POST", listArgs, userToken);
        discovery = listed;
      } catch {
        // Discovery is advisory — never block the structured error itself.
      }
    }

    return {
      content: JSON.stringify({
        error: "placeholder_argument",
        tool: name,
        violations: placeholderViolations,
        discovered_resources: discovery,
        next_action:
          "You passed a placeholder string instead of a real resource name. " +
          (discovery
            ? "I pre-ran kubectl_list for you — the `discovered_resources` field above lists the actual resources in scope. Pick the correct name from that list and call this tool again with the real value."
            : "Call kubectl_list with the matching kind + namespace to discover real names, then call this tool again with the actual name. Never pass 'pod_name', '<name>', 'your-pod', or similar placeholders."),
      }),
      client_error: true,
    };
  }
  try {
    const route =
      name === "kubectl_list"   ? "/api/v1/tools/kubectl/list"
      : name === "kubectl_get"    ? "/api/v1/tools/kubectl/get"
      : name === "kubectl_logs"   ? "/api/v1/tools/kubectl/logs"
      : name === "kubectl_apply"  ? "/api/v1/tools/kubectl/apply"
      : name === "kubectl_delete" ? "/api/v1/tools/kubectl/delete"
      : name === "kubectl_scale"  ? "/api/v1/tools/kubectl/scale"
      : name === "kubectl_exec"   ? "/api/v1/tools/kubectl/exec"
      : name === "collect_diagnostics" ? "/api/v1/tools/diagnostics/collect"
      : name === "ssh_exec"        ? "/api/v1/tools/ssh/exec"
      : name === "endpoint_probe"  ? "/api/v1/tools/endpoint/probe"
      : name === "cert_scan"       ? "/api/v1/tools/certs/scan"
      : name === "cost_advisor"    ? "/api/v1/tools/cost/advisor"
      : name === "security_scan"   ? "/api/v1/tools/security/scan"
      : name === "security_drift"  ? "/api/v1/tools/security/drift"
      : name === "anomaly_predict" ? "/api/v1/tools/anomaly/predict"
      : name === "metrics_usage"   ? "/api/v1/tools/metrics/usage"
      : name === "gen_docs"        ? "/api/v1/tools/docs/generate"
      : name === "generate_report" ? "/api/v1/docs/generate-from-chat"
      : name === "production_audit" ? "/api/v1/tools/audit/production"
      : name === "healing_patch"   ? "/api/v1/tools/healing/patch"
      : null;
    if (route) {
      // SNE §1.5 — static policy gate. Lint the manifest in the BFF
      // BEFORE forwarding to Rust. Critical / high findings get attached
      // to the response so the LLM (and operator) see them.
      let lintReport: unknown = undefined;
      if (name === "kubectl_apply") {
        const argsObj = (args ?? {}) as Record<string, unknown>;
        const manifest = typeof argsObj.manifest_yaml === "string"
          ? argsObj.manifest_yaml
          : typeof argsObj.manifest === "string" ? argsObj.manifest : "";

        // Deterministic structural validation BEFORE Rust forward.
        // Stops the "model dropped apiVersion/kind/metadata.name" failure
        // class at the BFF; returns a structured complaint with a clean
        // SNE-compliant template the model can copy from on retry.
        const validation = validateManifestYaml(manifest);
        if (!validation.ok) {
          return {
            content: JSON.stringify({
              error: "manifest_invalid",
              reason: validation.reason,
              doc_index: validation.doc_index,
              missing_fields: validation.missing_fields,
              hint: validation.hint,
              suggested_template: validation.suggested_template,
              next_action:
                "Re-emit kubectl_apply with a manifest_yaml that includes all three of " +
                "apiVersion, kind, metadata.name (plus metadata.namespace for namespaced kinds). " +
                "Prefer calling manifest_template(kind=...) first if you need a starter.",
            }),
            client_error: true,
          };
        }

        if (manifest) {
          try {
            const lr = await lintManifest(manifest);
            if (lr.available) {
              const significant = lr.findings.filter((f) => f.severity === "critical" || f.severity === "high");
              lintReport = {
                kube_linter_available: true,
                total_findings: lr.raw_count,
                blocking_findings: significant.slice(0, 12),
                advisory_findings: lr.findings.filter((f) => f.severity !== "critical" && f.severity !== "high").slice(0, 8),
              };
            }
          } catch { /* lint is advisory — never block */ }
        }
      }
      // Mutating cluster ops (apply / delete / scale / exec) genuinely
      // take longer than a read — a real apply round-trips to the cluster
      // API server. Give the kubectl bridge a generous 90s timeout so it
      // never aborts into a false "no_response". forwardBackendJson now
      // returns a structured { error, detail, hint } on any transport
      // failure, so the model always gets the REAL reason.
      const result = await forwardBackendJson(
        route, "POST", args as Record<string, unknown>, userToken, true, 90_000,
      );
      const merged = lintReport && result && typeof result === "object"
        ? { ...(result as Record<string, unknown>), kube_linter: lintReport }
        : result;
      const mergedIsError = typeof (merged as Record<string, unknown>)?.error === "string";
      return { content: JSON.stringify(merged), client_error: mergedIsError };
    }
    // git_commit runs in the BFF process (calls the host `git` binary).
    if (name === "git_commit") {
      const result = await gitCommitSpecFolder((args as Record<string, unknown>) ?? {});
      return { content: JSON.stringify(result), client_error: !result.ok };
    }
    // manifest_template is BFF-local — returns canonical SNE-compliant
    // starter YAML so the model never has to hand-write apiVersion / kind /
    // metadata.name from memory. Eliminates the "missing required fields"
    // failure class entirely.
    if (name === "manifest_template") {
      const a = (args ?? {}) as Record<string, unknown>;
      const kind = typeof a.kind === "string" ? a.kind : "";
      if (!kind) {
        return {
          content: JSON.stringify({
            error: "missing_kind",
            available: listManifestTemplates(),
            hint: "Call manifest_template again with kind='deployment' (or another supported kind).",
          }),
          client_error: true,
        };
      }
      const tpl = getManifestTemplate(kind);
      if (!tpl) {
        return {
          content: JSON.stringify({
            error: "unknown_kind",
            requested: kind,
            available: listManifestTemplates(),
            hint: "Pick one of the available kinds. Names are case-insensitive.",
          }),
          client_error: true,
        };
      }
      return {
        content: JSON.stringify({
          ok: true,
          kind: tpl.kind,
          apiVersion: tpl.apiVersion,
          description: tpl.description,
          required_fields: tpl.required_fields,
          manifest_yaml: tpl.yaml,
          next_action:
            "Replace every REPLACE_* placeholder with concrete values " +
            "(name, namespace, pinned image tag, etc.), then pass the result " +
            "to kubectl_apply with dry_run=true.",
        }),
        client_error: false,
      };
    }
    // deploy_stack is BFF-local — returns the install YAML for the LLM
    // to feed back through kubectl_apply.
    if (name === "deploy_stack") {
      const a = (args ?? {}) as Record<string, unknown>;
      const id = typeof a.stack === "string" ? a.stack : "";
      const bundle = getStackBundle(id);
      if (!bundle) {
        return {
          content: JSON.stringify({ error: "unknown_stack", available: listStackBundles().map((b) => b.id) }),
          client_error: true,
        };
      }
      return { content: JSON.stringify(bundle), client_error: false };
    }
    // web_search — read-only public web query, gated by SecurityPolicy.
    if (name === "web_search") {
      const a = (args ?? {}) as { query?: string; limit?: number };
      const result = await webSearchTool({ query: a.query ?? "", limit: a.limit });
      return { content: JSON.stringify(result), client_error: !result.ok };
    }
    // web_fetch — read-only URL fetch, gated by egress allowlist + SSRF
    // guard + size clamp + secret redaction.
    if (name === "web_fetch") {
      const a = (args ?? {}) as { url?: string; max_chars?: number };
      const result = await webFetchTool({ url: a.url ?? "", max_chars: a.max_chars });
      return { content: JSON.stringify(result), client_error: !result.ok };
    }
    return {
      content: JSON.stringify({ error: "unknown_tool", name }),
      client_error: true,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: JSON.stringify({ error: "tool_execution_failed", name, detail: message }),
      client_error: true,
    };
  }
}

/**
 * Render the connected platforms list as a system-prompt fragment.
 * The LLM uses this to pick the correct `platform_id` when calling tools.
 */
export function platformsContextBlock(platforms: Array<{ id: string; name: string; type: string; status: string }>): string {
  if (!platforms.length) {
    return "No platforms are currently connected. Tool calls will fail until the operator connects a Kubernetes/OpenShift cluster.";
  }
  const lines = platforms.map((p) => `  • id=${p.id}  name="${p.name}"  type=${p.type}  status=${p.status}`);
  return `Connected platforms (use the id when calling tools):\n${lines.join("\n")}`;
}
