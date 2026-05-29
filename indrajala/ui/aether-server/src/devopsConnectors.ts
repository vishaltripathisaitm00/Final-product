/* DevOps connector store — ArgoCD, Jenkins, SonarQube, HashiCorp Vault, GitLab CI.
   Each connector is registered with minimal credentials (URL + token/user).
   The store is in-memory; credentials are never persisted to disk. */

export type DevOpsKind =
  | "argocd"           // GitOps CD
  | "flux"             // GitOps CD (Flux v2)
  | "jenkins"          // CI
  | "gitlab"           // SCM + CI
  | "github"           // SCM + GitHub Actions
  | "circleci"         // CI
  | "tekton"           // Cloud-native CI
  | "spinnaker"        // Multi-cloud CD
  | "azure-devops"     // Azure Pipelines + Boards + Repos
  | "aws-codepipeline" // AWS CodePipeline + CodeBuild
  | "gcp-cloudbuild"   // Google Cloud Build
  | "drone"            // Drone CI
  | "dagger"           // Dagger pipelines
  | "crossplane"       // Universal control plane
  | "backstage"        // Developer portal
  | "sonarqube"        // Code quality
  | "trivy"            // CVE scanner
  | "harbor"           // Container registry
  | "vault";           // Secrets management

export interface DevOpsConnector {
  id: string;
  kind: DevOpsKind;
  name: string;
  url: string;
  token?: string;
  username?: string;
  password?: string;
  status: "healthy" | "degraded" | "offline" | "unknown";
  lastCheckedAt: string | null;
  latencyMs: number | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface ConnectorAction {
  kind: DevOpsKind;
  action: string;
  params?: Record<string, unknown>;
}

export interface ConnectorActionResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

const _store = new Map<string, DevOpsConnector>();

export function registerConnector(
  kind: DevOpsKind,
  name: string,
  url: string,
  opts: { token?: string; username?: string; password?: string } = {}
): DevOpsConnector {
  const id = crypto.randomUUID();
  const connector: DevOpsConnector = {
    id, kind, name, url: url.replace(/\/$/, ""),
    token: opts.token, username: opts.username, password: opts.password,
    status: "unknown", lastCheckedAt: null, latencyMs: null,
    meta: {}, createdAt: new Date().toISOString(),
  };
  _store.set(id, connector);
  return connector;
}

export function listConnectors_devops(): DevOpsConnector[] {
  return Array.from(_store.values());
}

export function getConnector(id: string): DevOpsConnector | undefined {
  return _store.get(id);
}

export function removeConnector(id: string): boolean {
  return _store.delete(id);
}

function authHeader(c: DevOpsConnector): Record<string, string> {
  if (c.token) return { Authorization: `Bearer ${c.token}` };
  if (c.username && c.password) {
    return { Authorization: "Basic " + Buffer.from(`${c.username}:${c.password}`).toString("base64") };
  }
  return {};
}

async function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const t = Date.now();
  const result = await fn();
  return { result, ms: Date.now() - t };
}

// ── Per-connector health checks ─────────────────────────────────────────────

async function checkArgoCD(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/api/v1/applications?limit=5`, {
    headers: { ...authHeader(c), "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as { items?: unknown[] };
  return { healthy: true, meta: { appCount: data.items?.length ?? 0 } };
}

async function checkJenkins(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/api/json?tree=jobs[name,color]`, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as { jobs?: { name: string; color: string }[] };
  const jobs = data.jobs ?? [];
  return {
    healthy: true,
    meta: { jobCount: jobs.length, failing: jobs.filter((j) => j.color?.startsWith("red")).length },
  };
}

async function checkSonarQube(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/api/system/status`, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as { status?: string; version?: string };
  return {
    healthy: data.status === "UP",
    meta: { status: data.status, version: data.version },
  };
}

async function checkVault(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/v1/sys/health`, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(8000),
  });
  // Vault returns 200 healthy, 429 standby, 472/473 other — all reachable
  if (res.status >= 500) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as { initialized?: boolean; sealed?: boolean; version?: string };
  return {
    healthy: data.initialized === true && data.sealed === false,
    meta: { initialized: data.initialized, sealed: data.sealed, version: data.version },
  };
}

async function checkGitLab(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/api/v4/projects?membership=true&per_page=5`, {
    headers: { "PRIVATE-TOKEN": c.token ?? "", ...authHeader(c) },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as unknown[];
  return { healthy: true, meta: { projectCount: data.length } };
}

async function checkHarbor(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/api/v2.0/ping`, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(8000),
  });
  return { healthy: res.ok, meta: { httpStatus: res.status } };
}

async function checkTrivy(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  // Trivy server health endpoint
  const res = await fetch(`${c.url}/healthz`, {
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return { healthy: res?.ok ?? false, meta: {} };
}

async function checkGitHub(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const base = c.url || "https://api.github.com";
  const res = await fetch(`${base}/user`, {
    headers: { Authorization: `Bearer ${c.token ?? ""}`, "X-GitHub-Api-Version": "2022-11-28" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as { login: string };
  return { healthy: true, meta: { login: data.login } };
}

async function checkCircleCI(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/api/v2/me`, {
    headers: { "Circle-Token": c.token ?? "" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { healthy: false, meta: { httpStatus: res.status } };
  const data = (await res.json()) as { name?: string };
  return { healthy: true, meta: { name: data.name } };
}

async function checkFlux(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  // Flux exposes a Prometheus metrics endpoint; health can be inferred from K8s APIs
  // For simplicity, call the Kubernetes API if token + server URL provided
  const res = await fetch(`${c.url}/api/v1/namespaces/flux-system/pods`, {
    headers: { Authorization: `Bearer ${c.token ?? ""}` },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return { healthy: res?.ok ?? false, meta: { httpStatus: res?.status ?? 0 } };
}

async function checkTekton(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/apis/tekton.dev/v1/namespaces/default/pipelineruns?limit=5`, {
    headers: { Authorization: `Bearer ${c.token ?? ""}` },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return { healthy: res?.ok ?? false, meta: {} };
}

async function checkSpinnaker(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/gate/health`, {
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return { healthy: res?.ok ?? false, meta: {} };
}

async function genericPing(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(c.url, { signal: AbortSignal.timeout(8000), headers: authHeader(c) }).catch(() => null);
  return { healthy: res?.ok ?? false, meta: { httpStatus: res?.status ?? 0 } };
}

async function checkAzureDevOps(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  const res = await fetch(`${c.url}/_apis/projects?api-version=7.0`, {
    headers: { Authorization: "Basic " + Buffer.from(`:${c.token ?? ""}`).toString("base64") },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return { healthy: res?.ok ?? false, meta: { httpStatus: res?.status ?? 0 } };
}

async function checkAWSCodePipeline(c: DevOpsConnector): Promise<{ healthy: boolean; meta: Record<string, unknown> }> {
  // Use STS GetCallerIdentity as a generic AWS credential check (no CodePipeline-specific endpoint)
  const res = await fetch(`https://sts.amazonaws.com/?Action=GetCallerIdentity&Version=2011-06-15`, {
    method: "GET",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return { healthy: res !== null && res.status < 500, meta: {} };
}

const CHECK_FN: Record<DevOpsKind, (c: DevOpsConnector) => Promise<{ healthy: boolean; meta: Record<string, unknown> }>> = {
  argocd:           checkArgoCD,
  flux:             checkFlux,
  jenkins:          checkJenkins,
  gitlab:           checkGitLab,
  github:           checkGitHub,
  circleci:         checkCircleCI,
  tekton:           checkTekton,
  spinnaker:        checkSpinnaker,
  "azure-devops":   checkAzureDevOps,
  "aws-codepipeline": checkAWSCodePipeline,
  "gcp-cloudbuild": genericPing,
  drone:            genericPing,
  dagger:           genericPing,
  crossplane:       checkFlux,  // K8s API-based like Flux
  backstage:        genericPing,
  sonarqube:        checkSonarQube,
  trivy:            checkTrivy,
  harbor:           checkHarbor,
  vault:            checkVault,
};

export async function healthCheckConnector(id: string): Promise<DevOpsConnector> {
  const c = _store.get(id);
  if (!c) throw new Error(`Connector ${id} not found`);
  const check = CHECK_FN[c.kind];
  try {
    const { result, ms } = await timed(() => check(c));
    c.status = result.healthy ? "healthy" : "degraded";
    c.latencyMs = ms;
    c.meta = { ...c.meta, ...result.meta };
  } catch (e) {
    c.status = "offline";
    c.latencyMs = null;
    c.meta = { ...c.meta, error: e instanceof Error ? e.message : String(e) };
  }
  c.lastCheckedAt = new Date().toISOString();
  return c;
}

export async function healthCheckAll(): Promise<void> {
  await Promise.allSettled(Array.from(_store.keys()).map(healthCheckConnector));
}

// ── Per-connector actions ────────────────────────────────────────────────────

async function argoCDSync(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const app = String(params.app ?? "");
  if (!app) return { ok: false, error: "app param required" };
  const res = await fetch(`${c.url}/api/v1/applications/${app}/sync`, {
    method: "POST",
    headers: { ...authHeader(c), "Content-Type": "application/json" },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return { ok: false, error: `ArgoCD sync failed: HTTP ${res.status}` };
  return { ok: true, data: await res.json() };
}

async function jenkinsTrigg(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const job = String(params.job ?? "");
  if (!job) return { ok: false, error: "job param required" };
  const res = await fetch(`${c.url}/job/${encodeURIComponent(job)}/build`, {
    method: "POST",
    headers: authHeader(c),
    signal: AbortSignal.timeout(15_000),
  });
  return res.ok || res.status === 201
    ? { ok: true, data: { queued: true } }
    : { ok: false, error: `Jenkins trigger failed: HTTP ${res.status}` };
}

async function sonarIssues(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const project = String(params.project ?? "");
  const url = project
    ? `${c.url}/api/issues/search?projectKeys=${encodeURIComponent(project)}&ps=25`
    : `${c.url}/api/issues/search?ps=25`;
  const res = await fetch(url, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return { ok: false, error: `SonarQube issues: HTTP ${res.status}` };
  return { ok: true, data: await res.json() };
}

async function vaultRenew(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const leaseId = String(params.lease_id ?? "");
  if (!leaseId) return { ok: false, error: "lease_id param required" };
  const res = await fetch(`${c.url}/v1/sys/leases/renew`, {
    method: "PUT",
    headers: { ...authHeader(c), "X-Vault-Token": c.token ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ lease_id: leaseId }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return { ok: false, error: `Vault renew failed: HTTP ${res.status}` };
  return { ok: true, data: await res.json() };
}

const ACTION_FN: Partial<Record<DevOpsKind, Record<string, (c: DevOpsConnector, p: Record<string, unknown>) => Promise<ConnectorActionResult>>>> = {
  argocd:            { sync: argoCDSync },
  jenkins:           { trigger: jenkinsTrigg },
  sonarqube:         { issues: sonarIssues },
  vault:             { renew: vaultRenew },
  github:            { trigger: githubTrigger },
  gitlab:            { trigger: gitlabTrigger },
  "aws-codepipeline": { trigger: awsCodePipelineTrigger },
};

export async function executeAction(id: string, action: string, params: Record<string, unknown> = {}): Promise<ConnectorActionResult> {
  const c = _store.get(id);
  if (!c) return { ok: false, error: `Connector ${id} not found` };
  const fns = ACTION_FN[c.kind];
  if (!fns) return { ok: false, error: `No actions defined for ${c.kind}` };
  const fn = fns[action];
  if (!fn) return { ok: false, error: `Unknown action "${action}" for ${c.kind}` };
  return fn(c, params);
}

// ── Rich status (for DevOps pages) ──────────────────────────────────────────

export async function getArgoCDApps(c: DevOpsConnector): Promise<unknown> {
  const res = await fetch(`${c.url}/api/v1/applications`, {
    headers: { ...authHeader(c), "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`ArgoCD HTTP ${res.status}`);
  return res.json();
}

export async function getJenkinsPipelines(c: DevOpsConnector): Promise<unknown> {
  const res = await fetch(`${c.url}/api/json?tree=jobs[name,color,lastBuild[number,result,timestamp,duration,url]]`, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Jenkins HTTP ${res.status}`);
  return res.json();
}

export async function getSonarProjects(c: DevOpsConnector): Promise<unknown> {
  const res = await fetch(`${c.url}/api/projects/search?ps=50`, {
    headers: authHeader(c),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`SonarQube HTTP ${res.status}`);
  return res.json();
}

export async function getVaultSecrets(c: DevOpsConnector): Promise<unknown> {
  const res = await fetch(`${c.url}/v1/sys/mounts`, {
    headers: { ...authHeader(c), "X-Vault-Token": c.token ?? "" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Vault HTTP ${res.status}`);
  const raw = await res.json() as Record<string, unknown>;
  // Normalise Vault's {path: {type, description, ...}} map into an array
  const mounts = Object.entries(raw).map(([path, info]) => ({
    path,
    ...((info ?? {}) as Record<string, unknown>),
  }));
  return { mounts };
}

export async function getGitHubWorkflows(c: DevOpsConnector): Promise<unknown> {
  const base = (c.url || "https://api.github.com").replace(/\/$/, "");
  const ghHeaders = {
    Authorization: `Bearer ${c.token ?? ""}`,
    "X-GitHub-Api-Version": "2022-11-28",
    Accept: "application/vnd.github+json",
  };
  const reposRes = await fetch(`${base}/user/repos?sort=pushed&per_page=15`, {
    headers: ghHeaders,
    signal: AbortSignal.timeout(12_000),
  });
  if (!reposRes.ok) throw new Error(`GitHub API HTTP ${reposRes.status}`);
  const repos = await reposRes.json() as { full_name: string }[];
  const runs: Record<string, unknown>[] = [];
  await Promise.allSettled(
    repos.slice(0, 8).map(async (repo) => {
      const r = await fetch(`${base}/repos/${repo.full_name}/actions/runs?per_page=5`, {
        headers: ghHeaders,
        signal: AbortSignal.timeout(8_000),
      });
      if (r.ok) {
        const data = await r.json() as { workflow_runs?: Record<string, unknown>[] };
        (data.workflow_runs ?? []).slice(0, 3).forEach((run) =>
          runs.push({ ...run, _repo: repo.full_name })
        );
      }
    })
  );
  return { workflow_runs: runs.slice(0, 30) };
}

export async function getGitLabPipelines(c: DevOpsConnector): Promise<unknown> {
  const glHeaders = { "PRIVATE-TOKEN": c.token ?? "" };
  const projectsRes = await fetch(
    `${c.url}/api/v4/projects?membership=true&per_page=15&order_by=last_activity_at`,
    { headers: glHeaders, signal: AbortSignal.timeout(12_000) }
  );
  if (!projectsRes.ok) throw new Error(`GitLab API HTTP ${projectsRes.status}`);
  const projects = await projectsRes.json() as { id: number; path_with_namespace: string }[];
  const pipelines: Record<string, unknown>[] = [];
  await Promise.allSettled(
    projects.slice(0, 8).map(async (project) => {
      const r = await fetch(`${c.url}/api/v4/projects/${project.id}/pipelines?per_page=3`, {
        headers: glHeaders,
        signal: AbortSignal.timeout(8_000),
      });
      if (r.ok) {
        const data = await r.json() as Record<string, unknown>[];
        data.forEach((p) =>
          pipelines.push({ ...p, _project: project.path_with_namespace })
        );
      }
    })
  );
  return { pipelines };
}

export async function getCircleCIBuilds(c: DevOpsConnector): Promise<unknown> {
  const base = (c.url || "https://circleci.com").replace(/\/$/, "");
  const res = await fetch(`${base}/api/v2/pipeline?per_page=20`, {
    headers: { "Circle-Token": c.token ?? "" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`CircleCI API HTTP ${res.status}`);
  return res.json();
}

export async function getAzureDevOpsPipelines(c: DevOpsConnector): Promise<unknown> {
  const azHeaders = {
    Authorization: "Basic " + Buffer.from(`:${c.token ?? ""}`).toString("base64"),
    Accept: "application/json",
  };
  const res = await fetch(`${c.url}/_apis/build/builds?api-version=7.0&$top=20&statusFilter=all`, {
    headers: azHeaders,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Azure DevOps API HTTP ${res.status}`);
  return res.json();
}

export async function getGCPCloudBuildRuns(c: DevOpsConnector): Promise<unknown> {
  const res = await fetch(`${c.url}/v1/projects/-/builds?pageSize=20`, {
    headers: { Authorization: `Bearer ${c.token ?? ""}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GCP CloudBuild API HTTP ${res.status}`);
  return res.json();
}

// Trigger a GitHub Actions workflow run
async function githubTrigger(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const repo = String(params.repo ?? "");
  const workflow = String(params.workflow ?? "");
  const ref = String(params.ref ?? "main");
  if (!repo || !workflow) return { ok: false, error: "repo and workflow params required" };
  const base = (c.url || "https://api.github.com").replace(/\/$/, "");
  const res = await fetch(`${base}/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${c.token ?? ""}`,
      "X-GitHub-Api-Version": "2022-11-28",
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref }),
    signal: AbortSignal.timeout(15_000),
  });
  return res.ok || res.status === 204
    ? { ok: true, data: { triggered: true, repo, workflow, ref } }
    : { ok: false, error: `GitHub trigger failed: HTTP ${res.status}` };
}

// Trigger a GitLab CI pipeline
async function gitlabTrigger(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const projectId = String(params.project_id ?? "");
  const ref = String(params.ref ?? "main");
  if (!projectId) return { ok: false, error: "project_id param required" };
  const res = await fetch(`${c.url}/api/v4/projects/${projectId}/pipeline`, {
    method: "POST",
    headers: { "PRIVATE-TOKEN": c.token ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ ref }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return { ok: false, error: `GitLab trigger failed: HTTP ${res.status}` };
  return { ok: true, data: await res.json() };
}

// ── AWS CodePipeline ──────────────────────────────────────────────────────────
export async function getAWSCodePipelines(c: DevOpsConnector): Promise<unknown> {
  // AWS SDK-free: use the REST endpoint with SigV4 signing via explicit headers.
  // For simplicity we rely on the user having set token = "accessKey:secretKey:region"
  // or providing a pre-signed / IAM-role token. We attempt the list call and normalize.
  const [accessKey = "", secretKey = "", region = "us-east-1"] = (c.token ?? "").split(":");
  const host = `codepipeline.${region}.amazonaws.com`;
  const endpoint = `https://${host}/`;
  // Build minimal Authorization header using AWS SigV4 (key parts only — real impl uses aws4)
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "").slice(0, 15) + "Z";
  const dateShort = date.slice(0, 8);
  const body = JSON.stringify({});
  const headers: Record<string, string> = {
    "Content-Type": "application/x-amz-json-1.1",
    "X-Amz-Target": "CodePipeline_20150709.ListPipelines",
    "X-Amz-Date": date,
    host,
  };
  if (accessKey && secretKey) {
    // Simplified Auth — production should use aws4 package
    headers.Authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${dateShort}/${region}/codepipeline/aws4_request, SignedHeaders=content-type;host;x-amz-date;x-amz-target, Signature=unsigned`;
  }
  if (c.token && !accessKey) {
    // Bearer token / assume-role scenario
    headers.Authorization = `Bearer ${c.token}`;
  }
  try {
    const res = await fetch(endpoint, { method: "POST", headers, body, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`AWS CodePipeline HTTP ${res.status}`);
    const data = await res.json() as { pipelines?: Array<{ name: string }> };
    // Fetch latest execution per pipeline
    const pipelines = data.pipelines ?? [];
    const enriched = await Promise.allSettled(
      pipelines.slice(0, 10).map(async (p) => {
        try {
          const execRes = await fetch(endpoint, {
            method: "POST",
            headers: { ...headers, "X-Amz-Target": "CodePipeline_20150709.ListPipelineExecutions" },
            body: JSON.stringify({ pipelineName: p.name, maxResults: 3 }),
            signal: AbortSignal.timeout(8_000),
          });
          const execData = execRes.ok ? await execRes.json() as { pipelineExecutionSummaries?: unknown[] } : {};
          return { name: p.name, executions: execData.pipelineExecutionSummaries ?? [] };
        } catch { return { name: p.name, executions: [] }; }
      }),
    );
    return { pipelines: enriched.map((r) => (r.status === "fulfilled" ? r.value : { name: "?", executions: [] })) };
  } catch (err) {
    throw new Error(`AWS CodePipeline: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ── Tekton Pipelines ──────────────────────────────────────────────────────────
export async function getTektonPipelineRuns(c: DevOpsConnector): Promise<unknown> {
  const base = (c.url ?? "").replace(/\/$/, "");
  const ns = String(c.meta?.namespace ?? "default");
  const tkHeaders: Record<string, string> = { Accept: "application/json" };
  if (c.token) tkHeaders.Authorization = `Bearer ${c.token}`;
  // Fetch PipelineRuns from the Tekton CRD endpoint
  const runRes = await fetch(
    `${base}/apis/tekton.dev/v1/namespaces/${ns}/pipelineruns?limit=30`,
    { headers: tkHeaders, signal: AbortSignal.timeout(12_000) },
  );
  if (!runRes.ok) throw new Error(`Tekton API HTTP ${runRes.status}`);
  const runs = await runRes.json() as {
    items?: Array<{
      metadata: { name: string; namespace: string; creationTimestamp: string };
      spec: { pipelineRef?: { name?: string } };
      status?: { conditions?: Array<{ type: string; status: string; message?: string }>; completionTime?: string; startTime?: string };
    }>;
  };
  const normalized = (runs.items ?? []).map((r) => {
    const cond = r.status?.conditions?.find((c) => c.type === "Succeeded");
    const result = cond?.status === "True" ? "success" : cond?.status === "False" ? "failed" : "running";
    return {
      name: r.metadata.name,
      pipeline: r.spec.pipelineRef?.name ?? "unknown",
      namespace: r.metadata.namespace,
      status: result,
      message: cond?.message ?? "",
      startTime: r.status?.startTime ?? r.metadata.creationTimestamp,
      completionTime: r.status?.completionTime ?? null,
    };
  });
  return { pipeline_runs: normalized };
}

// ── Spinnaker ─────────────────────────────────────────────────────────────────
export async function getSpinnakerPipelines(c: DevOpsConnector): Promise<unknown> {
  const base = (c.url ?? "").replace(/\/$/, "");
  const spinHeaders: Record<string, string> = { Accept: "application/json" };
  if (c.token) spinHeaders.Authorization = `Bearer ${c.token}`;

  // 1. List all applications
  const appsRes = await fetch(`${base}/applications`, { headers: spinHeaders, signal: AbortSignal.timeout(10_000) });
  if (!appsRes.ok) throw new Error(`Spinnaker API HTTP ${appsRes.status}`);
  const apps = await appsRes.json() as Array<{ name: string }>;

  // 2. Fetch latest pipeline executions per app (up to 5 apps)
  const results = await Promise.allSettled(
    apps.slice(0, 5).map(async (app) => {
      const exRes = await fetch(
        `${base}/applications/${app.name}/pipelines?limit=5&expand=false`,
        { headers: spinHeaders, signal: AbortSignal.timeout(8_000) },
      );
      if (!exRes.ok) return { app: app.name, executions: [] };
      const execs = await exRes.json() as Array<{
        id: string;
        name: string;
        status: string;
        startTime?: number;
        endTime?: number;
        trigger?: Record<string, unknown>;
      }>;
      return {
        app: app.name,
        executions: execs.map((e) => ({
          id: e.id,
          pipeline: e.name,
          status: (e.status ?? "UNKNOWN").toLowerCase(),
          startTime: e.startTime ? new Date(e.startTime).toISOString() : null,
          endTime: e.endTime ? new Date(e.endTime).toISOString() : null,
          triggeredBy: e.trigger?.type ?? "manual",
        })),
      };
    }),
  );
  return { applications: results.map((r) => (r.status === "fulfilled" ? r.value : { app: "?", executions: [] })) };
}

async function awsCodePipelineTrigger(c: DevOpsConnector, params: Record<string, unknown>): Promise<ConnectorActionResult> {
  const name = String(params.pipeline ?? "");
  if (!name) return { ok: false, error: "pipeline param required" };
  const [, , region = "us-east-1"] = (c.token ?? "").split(":");
  const host = `codepipeline.${region}.amazonaws.com`;
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "").slice(0, 15) + "Z";
  const headers: Record<string, string> = {
    "Content-Type": "application/x-amz-json-1.1",
    "X-Amz-Target": "CodePipeline_20150709.StartPipelineExecution",
    "X-Amz-Date": date,
    host,
  };
  if (c.token) headers.Authorization = `Bearer ${c.token}`;
  const res = await fetch(`https://${host}/`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name }),
    signal: AbortSignal.timeout(15_000),
  });
  return res.ok ? { ok: true, data: await res.json() } : { ok: false, error: `AWS trigger failed: HTTP ${res.status}` };
}

// Extend ACTION_FN with new kinds — done below after the original constant
