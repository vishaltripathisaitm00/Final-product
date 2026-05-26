-- Indrajala initial PostgreSQL schema
-- Use UUIDs, JSONB for flexible agent/tool payloads, and append-only audit where possible.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Tenancy and users
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    environment_mode TEXT NOT NULL DEFAULT 'hybrid_secure',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    external_subject TEXT,
    email TEXT NOT NULL,
    display_name TEXT,
    role TEXT NOT NULL DEFAULT 'viewer',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Platforms and integrations
CREATE TABLE platform_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    name TEXT NOT NULL,
    platform_type TEXT NOT NULL, -- openshift,kubernetes,rancher,tanzu,eks,aks,gke,vsphere,linux,argocd,prometheus,loki,tempo
    endpoint TEXT,
    version TEXT,
    auth_ref TEXT, -- Vault reference, never raw secret
    status TEXT NOT NULL DEFAULT 'unknown',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Signals
CREATE TABLE signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    source TEXT NOT NULL,
    source_event_id TEXT,
    signal_type TEXT NOT NULL, -- alert,metric,log,trace,k8s_event,git,cicd,command,security,cost
    severity TEXT NOT NULL DEFAULT 'unknown',
    platform_connection_id UUID REFERENCES platform_connections(id),
    cluster_name TEXT,
    namespace TEXT,
    service_name TEXT,
    resource_kind TEXT,
    resource_name TEXT,
    title TEXT,
    body TEXT,
    labels JSONB NOT NULL DEFAULT '{}',
    payload JSONB NOT NULL DEFAULT '{}',
    observed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE signal_correlations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    correlation_key TEXT NOT NULL,
    title TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    confidence NUMERIC(5,2) NOT NULL DEFAULT 0,
    signal_ids UUID[] NOT NULL DEFAULT '{}',
    evidence JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Kanban abstraction. Can map to Plane IDs.
CREATE TABLE kanban_boards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    external_board_id TEXT,
    name TEXT NOT NULL,
    board_type TEXT NOT NULL DEFAULT 'operations',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE kanban_columns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id UUID REFERENCES kanban_boards(id),
    external_column_id TEXT,
    name TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE kanban_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    board_id UUID REFERENCES kanban_boards(id),
    column_id UUID REFERENCES kanban_columns(id),
    external_card_id TEXT,
    card_type TEXT NOT NULL, -- incident,alert,remediation,code_fix,approval,rollback,postmortem,automation
    title TEXT NOT NULL,
    description TEXT,
    severity TEXT NOT NULL DEFAULT 'medium',
    priority TEXT NOT NULL DEFAULT 'p2',
    status TEXT NOT NULL DEFAULT 'created',
    autonomy_level TEXT NOT NULL DEFAULT 'L2',
    risk_score INT NOT NULL DEFAULT 0,
    affected_cluster TEXT,
    affected_namespace TEXT,
    affected_service TEXT,
    root_cause_hypothesis TEXT,
    suggested_fix TEXT,
    rollback_plan TEXT,
    acceptance_criteria JSONB NOT NULL DEFAULT '[]',
    evidence JSONB NOT NULL DEFAULT '{}',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_by TEXT NOT NULL DEFAULT 'indrajala',
    assigned_owner TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

CREATE TABLE card_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id UUID REFERENCES kanban_cards(id),
    event_type TEXT NOT NULL,
    actor_type TEXT NOT NULL, -- user,agent,system,workflow
    actor_id TEXT,
    message TEXT,
    payload JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE card_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_card_id UUID REFERENCES kanban_cards(id),
    target_card_id UUID REFERENCES kanban_cards(id),
    relation TEXT NOT NULL
);

-- Workflows
CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    temporal_workflow_id TEXT UNIQUE,
    workflow_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    input JSONB NOT NULL DEFAULT '{}',
    result JSONB NOT NULL DEFAULT '{}',
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE workflow_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID REFERENCES workflows(id),
    step_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    input JSONB NOT NULL DEFAULT '{}',
    output JSONB NOT NULL DEFAULT '{}',
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

-- Agents
CREATE TABLE agent_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    workflow_id UUID REFERENCES workflows(id),
    agent_role TEXT NOT NULL,
    agent_name TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    model_id UUID,
    parent_agent_run_id UUID,
    objective TEXT,
    input JSONB NOT NULL DEFAULT '{}',
    output JSONB NOT NULL DEFAULT '{}',
    confidence NUMERIC(5,2),
    heartbeat_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    retry_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    from_agent_run_id UUID REFERENCES agent_runs(id),
    to_agent_run_id UUID REFERENCES agent_runs(id),
    message_type TEXT NOT NULL,
    content TEXT,
    payload JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sandbox
CREATE TABLE sandbox_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    workflow_id UUID REFERENCES workflows(id),
    session_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'created',
    workspace_uri TEXT,
    network_mode TEXT NOT NULL DEFAULT 'restricted',
    isolation_runtime TEXT NOT NULL DEFAULT 'kubernetes_job',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    destroyed_at TIMESTAMPTZ
);

CREATE TABLE sandbox_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    session_id UUID REFERENCES sandbox_sessions(id),
    card_id UUID REFERENCES kanban_cards(id),
    agent_run_id UUID REFERENCES agent_runs(id),
    sandbox_type TEXT NOT NULL, -- code,shell,kubernetes,browser,terraform,ansible,test,security
    status TEXT NOT NULL DEFAULT 'queued',
    risk_level TEXT NOT NULL DEFAULT 'low',
    command TEXT,
    code TEXT,
    image TEXT,
    queue_name TEXT,
    worker_id TEXT,
    pod_name TEXT,
    namespace TEXT,
    timeout_seconds INT NOT NULL DEFAULT 300,
    input_payload JSONB NOT NULL DEFAULT '{}',
    stdout_uri TEXT,
    stderr_uri TEXT,
    artifact_uri TEXT,
    exit_code INT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    retry_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tools, approvals, remediation
CREATE TABLE tool_calls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    agent_run_id UUID REFERENCES agent_runs(id),
    tool_name TEXT NOT NULL,
    action TEXT NOT NULL,
    environment TEXT NOT NULL DEFAULT 'unknown',
    input JSONB NOT NULL DEFAULT '{}',
    output JSONB NOT NULL DEFAULT '{}',
    risk_score INT NOT NULL DEFAULT 0,
    policy_decision TEXT,
    approval_id UUID,
    status TEXT NOT NULL DEFAULT 'requested',
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    tool_call_id UUID REFERENCES tool_calls(id),
    status TEXT NOT NULL DEFAULT 'pending', -- pending,approved,rejected,expired,cancelled
    requested_by TEXT NOT NULL DEFAULT 'indrajala',
    approver_user_id UUID REFERENCES users(id),
    action_summary TEXT NOT NULL,
    reason TEXT,
    expected_impact TEXT,
    rollback_plan TEXT,
    risk_score INT NOT NULL DEFAULT 0,
    evidence JSONB NOT NULL DEFAULT '{}',
    expires_at TIMESTAMPTZ,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE remediations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    approval_id UUID REFERENCES approvals(id),
    remediation_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'planned',
    plan JSONB NOT NULL DEFAULT '{}',
    pre_state JSONB NOT NULL DEFAULT '{}',
    apply_result JSONB NOT NULL DEFAULT '{}',
    verification_result JSONB NOT NULL DEFAULT '{}',
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rollback_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    card_id UUID REFERENCES kanban_cards(id),
    remediation_id UUID REFERENCES remediations(id),
    status TEXT NOT NULL DEFAULT 'prepared',
    rollback_type TEXT NOT NULL,
    pre_state JSONB NOT NULL DEFAULT '{}',
    rollback_commands JSONB NOT NULL DEFAULT '[]',
    rollback_result JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    executed_at TIMESTAMPTZ
);

-- Models
CREATE TABLE model_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    name TEXT NOT NULL,
    provider_type TEXT NOT NULL, -- ollama,vllm,llamacpp,lmstudio,openai_compatible,litellm,cloud
    endpoint_url TEXT NOT NULL,
    auth_ref TEXT,
    privacy_level TEXT NOT NULL DEFAULT 'local_private',
    status TEXT NOT NULL DEFAULT 'unknown',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint_id UUID REFERENCES model_endpoints(id),
    model_name TEXT NOT NULL,
    display_name TEXT,
    context_window INT,
    supports_tools BOOLEAN NOT NULL DEFAULT false,
    supports_json BOOLEAN NOT NULL DEFAULT false,
    supports_vision BOOLEAN NOT NULL DEFAULT false,
    supports_embeddings BOOLEAN NOT NULL DEFAULT false,
    supports_code BOOLEAN NOT NULL DEFAULT false,
    best_for TEXT[] NOT NULL DEFAULT '{}',
    cost_level TEXT NOT NULL DEFAULT 'free_local',
    status TEXT NOT NULL DEFAULT 'available',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE model_benchmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_id UUID REFERENCES models(id),
    benchmark_type TEXT NOT NULL,
    score NUMERIC(6,2),
    latency_ms INT,
    tokens_per_second NUMERIC(8,2),
    details JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE model_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    task_type TEXT NOT NULL,
    primary_model_id UUID REFERENCES models(id),
    fallback_model_id UUID REFERENCES models(id),
    privacy_policy TEXT NOT NULL DEFAULT 'local_first',
    max_cost_level TEXT NOT NULL DEFAULT 'free_local',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Knowledge and learning
CREATE TABLE knowledge_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    source_type TEXT NOT NULL, -- url,auth_url,pdf,doc,git,confluence,sharepoint,kcs,runbook,ticket,logs
    name TEXT NOT NULL,
    uri TEXT,
    auth_ref TEXT,
    trust_level TEXT NOT NULL DEFAULT 'medium',
    platform TEXT,
    product_version TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id UUID REFERENCES knowledge_sources(id),
    title TEXT,
    content_hash TEXT,
    raw_uri TEXT,
    parsed_text TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES documents(id),
    chunk_index INT NOT NULL,
    chunk_text TEXT NOT NULL,
    embedding_ref TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    name TEXT NOT NULL,
    platform TEXT,
    version TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

CREATE TABLE success_patterns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    pattern_name TEXT NOT NULL,
    problem_signature JSONB NOT NULL DEFAULT '{}',
    action_signature JSONB NOT NULL DEFAULT '{}',
    verification JSONB NOT NULL DEFAULT '{}',
    confidence NUMERIC(5,2) NOT NULL DEFAULT 0,
    autonomy_recommendation TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE failure_patterns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    pattern_name TEXT NOT NULL,
    problem_signature JSONB NOT NULL DEFAULT '{}',
    failed_action JSONB NOT NULL DEFAULT '{}',
    failure_reason TEXT,
    blocked_future_actions JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE observed_commands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    user_id UUID REFERENCES users(id),
    platform_connection_id UUID REFERENCES platform_connections(id),
    command_text TEXT NOT NULL,
    redacted_command_text TEXT NOT NULL,
    stdout_uri TEXT,
    stderr_uri TEXT,
    risk_score INT NOT NULL DEFAULT 0,
    before_state JSONB NOT NULL DEFAULT '{}',
    after_state JSONB NOT NULL DEFAULT '{}',
    outcome TEXT NOT NULL DEFAULT 'unknown',
    observed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Audit
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id),
    actor_type TEXT NOT NULL,
    actor_id TEXT,
    event_type TEXT NOT NULL,
    resource_type TEXT,
    resource_id TEXT,
    decision TEXT,
    payload JSONB NOT NULL DEFAULT '{}',
    hash TEXT,
    previous_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_signals_tenant_observed ON signals(tenant_id, observed_at DESC);
CREATE INDEX idx_cards_tenant_status ON kanban_cards(tenant_id, status, severity);
CREATE INDEX idx_agent_runs_card ON agent_runs(card_id, status);
CREATE INDEX idx_sandbox_jobs_status ON sandbox_jobs(status, sandbox_type);
CREATE INDEX idx_tool_calls_card ON tool_calls(card_id, status);
CREATE INDEX idx_audit_tenant_created ON audit_logs(tenant_id, created_at DESC);
