import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authToken } from "@/lib/authStore";
import { getApiBase } from "@/lib/api";

const BRAINCORE_API = "/api/v1/braincore";

async function braincoreRequest<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  const headers: HeadersInit = {
    accept: "application/json",
    ...(body ? { "content-type": "application/json" } : {}),
    ...(authToken() ? { authorization: `Bearer ${authToken()}` } : {}),
  };
  const res = await fetch(`${getApiBase()}${BRAINCORE_API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const raw = await res.text().catch(() => "");
    let detail = raw;
    try {
      const parsed = JSON.parse(raw) as { detail?: string; message?: string; error?: string };
      detail = parsed.detail ?? parsed.message ?? parsed.error ?? raw;
    } catch {
    }
    throw new Error(detail || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export interface BrainCoreGenerateRequest {
  prompt: string;
  system_prompt?: string;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  use_rag?: boolean;
  conversation_history?: Array<{ role: string; content: string }>;
}

export interface BrainCoreGenerateResponse {
  text: string;
  model: string;
  sources: Array<{ name: string; relevance: string }>;
  tokens_used: number;
  inference_ms: number;
}

export interface ModelStatus {
  model_loaded: boolean;
  model_path?: string | null;
  model_file: string | null;
  model_size_mb: number | null;
  load_time_seconds: number | null;
  n_ctx: number;
  n_threads: number;
  process_memory_mb: number;
  knowledge_chunks: number;
  predictor_loaded: boolean;
  accelerator?: "cpu" | "cuda";
  n_gpu_layers?: number;
  cuda_available?: boolean;
  predictor_device?: "cpu" | "cuda";
  model_download_enabled?: boolean;
  model_bootstrap?: {
    status?: string;
    source?: string;
    path?: string;
    steps?: Array<{ source?: string; error?: string }>;
  };
  ollama_import_enabled?: boolean;
  ollama_model?: string;
}

export interface KnowledgeSource {
  id: string;
  name: string;
  source_type: string;
  chunk_count: number;
  ingested_at: string;
  size_bytes: number;
}

export interface FineTuneStatus {
  running: boolean;
  started_at?: string;
  last_run: string | null;
  result: string | null;
  entries_used?: number;
  usable_entries?: number;
  epochs?: number;
  batch_size?: number;
  device?: string;
  loss?: number;
}

export interface ConnectivityStatus {
  connected: boolean;
  mode: "connected" | "air_gapped";
  checked_at: string;
}

export interface ReportAnalysisRequest {
  source_name: string;
  source_type: string;
  content: string;
  content_base64?: boolean;
  platform_id?: string;
  platform_type?: string;
  environment?: string;
}

export interface ReportAnalysis {
  analysis_id: string;
  source_name: string;
  source_type: string;
  platform_id?: string;
  platform_type: string;
  environment: string;
  analyzed_at: string;
  report_sha256: string;
  finding_count: number;
  findings: Array<{
    id: string;
    severity: "critical" | "high" | "medium" | "low";
    category: string;
    line?: number | null;
    evidence: string;
    context?: string;
    prediction: string;
    recommended_action: string;
    approval_required: boolean;
  }>;
  prediction: {
    anomaly_score: number;
    risk_level: "critical" | "high" | "medium" | "low";
    predicted_failure_in_minutes?: number | null;
    top_contributors: string[];
  };
  remediation_plan: {
    approval_required: boolean;
    rollback_required: boolean;
    mutation_guard: string;
    steps: Array<{ name: string; type: string; approval_required: boolean; action: string; rollback?: string }>;
  };
  ai_summary?: { enabled: boolean; model?: string; summary: string };
  evidence?: Record<string, unknown>;
  execution?: Record<string, unknown>;
}

export interface AgenticWorkflowRequest {
  objective: string;
  target_platform?: string;
  environment?: string;
  artifact_type?: string;
  context?: string;
  allow_live_execution?: boolean;
  max_steps?: number;
}

export interface AgenticWorkflowResponse {
  workflow_id: string;
  created_at: string;
  model_profile: Record<string, unknown>;
  planner_output: Record<string, unknown>;
  critic_report: {
    passed: boolean;
    approval_required: boolean;
    sandbox_required: boolean;
    destructive_patterns: string[];
    findings: string[];
    required_tools: string[];
    execution_policy: string;
  };
  hitl_required: boolean;
  sandbox: Record<string, unknown>;
  execution: Record<string, unknown>;
}

export const useBrainCoreStatus = () =>
  useQuery<ModelStatus>({
    queryKey: ["braincore", "status"],
    queryFn: () => braincoreRequest<ModelStatus>("GET", "/model/status"),
    refetchInterval: 8_000,
    retry: 2,
  });

export const useConnectivityStatus = () =>
  useQuery<ConnectivityStatus>({
    queryKey: ["system", "connectivity"],
    queryFn: async () => {
      const res = await fetch(`${getApiBase()}/api/v1/system/connectivity`, {
        headers: {
          accept: "application/json",
          ...(authToken() ? { authorization: `Bearer ${authToken()}` } : {}),
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as ConnectivityStatus;
    },
    refetchInterval: 10_000,
    retry: 1,
  });

export const useKnowledgeSources = () =>
  useQuery<KnowledgeSource[]>({
    queryKey: ["braincore", "knowledge"],
    queryFn: () => braincoreRequest<KnowledgeSource[]>("GET", "/knowledge"),
    staleTime: 30_000,
  });

export const useFineTuneStatus = () =>
  useQuery<FineTuneStatus>({
    queryKey: ["braincore", "finetune", "status"],
    queryFn: () => braincoreRequest<FineTuneStatus>("GET", "/finetune/status"),
    refetchInterval: 5_000,
  });

export const useGenerateResponse = () =>
  useMutation({
    mutationFn: (request: BrainCoreGenerateRequest) =>
      braincoreRequest<BrainCoreGenerateResponse>("POST", "/generate", request),
  });

export const useIngestDocument = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: { source_name: string; source_type: string; content: string }) =>
      braincoreRequest("POST", "/ingest/document", request),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useIngestURL = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: { url: string; depth: number; max_pages: number }) =>
      braincoreRequest("POST", "/ingest/url", request),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useIngestKCS = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: { urls?: string[]; depth: number; max_pages_per_url: number }) =>
      braincoreRequest("POST", "/ingest/kcs", request),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useDeleteKnowledge = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) => braincoreRequest("DELETE", `/knowledge/${encodeURIComponent(sourceId)}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useRefreshKnowledge = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) => braincoreRequest("POST", `/knowledge/refresh/${encodeURIComponent(sourceId)}`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useTriggerFineTune = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => braincoreRequest("POST", "/finetune/trigger", {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "finetune"] }),
  });
};

export const useTriggerModelUpdate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => braincoreRequest("POST", "/model/update", {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "status"] }),
  });
};

export const useImportOllamaModel = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: { model?: string; models_path?: string; ollama_host?: string }) =>
      braincoreRequest("POST", "/model/import/ollama", request),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["braincore", "status"] }),
  });
};

export const useSubmitFeedback = () =>
  useMutation({
    mutationFn: (request: {
      original_query: string;
      ai_response: string;
      correct_response: string;
      cluster_id?: string;
    }) => braincoreRequest("POST", "/feedback", request),
  });

export const useAnalyzeReport = () =>
  useMutation({
    mutationFn: (request: ReportAnalysisRequest) =>
      braincoreRequest<ReportAnalysis>("POST", "/analyze/report", request),
  });

export const usePlanAgenticWorkflow = () =>
  useMutation({
    mutationFn: (request: AgenticWorkflowRequest) =>
      braincoreRequest<AgenticWorkflowResponse>("POST", "/agentic/plan", request),
  });

export interface AgentStartRequest {
  objective: string;
  target_platform?: string;
  environment?: string;
  provider?: string;
  model?: string;
  allow_live_execution?: boolean;
  context?: string;
}

export interface AgentStartResponse {
  session_id: string;
  objective: string;
  status: string;
}

export interface AgentSessionSummary {
  session_id: string;
  objective: string;
  status: string;
  steps: string[];
  current_step: number;
  has_report: boolean;
}

export interface AgentSessionDetail {
  session_id: string;
  objective: string;
  status: string;
  steps: string[];
  current_step: number;
  events: Array<{
    type: string;
    timestamp: string;
    content: any;
  }>;
  hitl_question: string | null;
  final_report: string | null;
}

export const useStartAgent = () =>
  useMutation({
    mutationFn: (request: AgentStartRequest) =>
      braincoreRequest<AgentStartResponse>("POST", "/agent/start", request),
  });

export const useRespondAgent = () =>
  useMutation({
    mutationFn: (request: { sessionId: string; response: string }) =>
      braincoreRequest<{ status: string }>("POST", `/agent/respond/${encodeURIComponent(request.sessionId)}`, {
        response: request.response,
      }),
  });

export const useAgentSessions = () =>
  useQuery<AgentSessionSummary[]>({
    queryKey: ["braincore", "agent", "sessions"],
    queryFn: () => braincoreRequest<AgentSessionSummary[]>("GET", "/agent/sessions"),
    refetchInterval: 5000,
  });

export const useAgentSessionDetail = (sessionId: string | null) =>
  useQuery<AgentSessionDetail>({
    queryKey: ["braincore", "agent", "session", sessionId],
    queryFn: () => braincoreRequest<AgentSessionDetail>("GET", `/agent/session/${encodeURIComponent(sessionId!)}`),
    enabled: !!sessionId,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data && ["completed", "failed"].includes(data.status)) {
        return false;
      }
      return 2000;
    },
  });

