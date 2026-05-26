
CREATE TABLE conversations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title           VARCHAR(255),
    platform_context UUID REFERENCES platforms(id),
    provider        VARCHAR(50) NOT NULL DEFAULT 'openai',
    model           VARCHAR(100) NOT NULL DEFAULT 'gpt-4o',
    token_count     INTEGER NOT NULL DEFAULT 0,
    is_pinned       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role            VARCHAR(20) NOT NULL,
    content         TEXT,
    tool_calls      JSONB,
    tool_results    JSONB,
    attachments     JSONB NOT NULL DEFAULT '[]',
    confidence      FLOAT,
    tokens_used     INTEGER,
    execution_plan  JSONB,
    approval_id     UUID,
    voice_transcript BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE narada_attachments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id      UUID REFERENCES messages(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    filename        VARCHAR(500) NOT NULL,
    content_type    VARCHAR(100) NOT NULL,
    size_bytes      BIGINT NOT NULL,
    storage_path    VARCHAR(1000) NOT NULL,
    checksum        VARCHAR(128) NOT NULL,
    parsed_type     VARCHAR(50),
    parsed_data     JSONB,
    archive_contents JSONB,
    processed       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE knowledge_nodes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(500) NOT NULL,
    category        VARCHAR(100) NOT NULL,
    content         TEXT NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}',
    relationships   JSONB NOT NULL DEFAULT '[]',
    source          VARCHAR(200),
    source_url      VARCHAR(500),
    embedding       JSONB,                           -- Self-contained 1536-dim float array; no pgvector server dependency
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE approvals (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    operation       VARCHAR(100) NOT NULL,
    resource_type   VARCHAR(100) NOT NULL,
    resource_id     UUID,
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    risk_level      VARCHAR(20) NOT NULL DEFAULT 'medium',
    required_layers approval_layer[] NOT NULL,
    completed_layers approval_layer[] NOT NULL DEFAULT '{}',
    status          approval_status NOT NULL DEFAULT 'pending',
    impact_severity VARCHAR(20),
    estimated_downtime_secs INTEGER,
    data_loss_risk  BOOLEAN NOT NULL DEFAULT FALSE,
    rollback_possible BOOLEAN NOT NULL DEFAULT TRUE,
    estimated_duration_secs INTEGER,
    rollback_plan   JSONB,
    response        approval_response,
    modifications   JSONB,
    deferred_until  TIMESTAMPTZ,
    expires_at      TIMESTAMPTZ NOT NULL,
    payload         JSONB NOT NULL DEFAULT '{}',
    dry_run_result  JSONB,
    requested_by    UUID NOT NULL REFERENCES users(id),
    approved_by     UUID REFERENCES users(id),
    rejected_by     UUID REFERENCES users(id),
    rejection_reason TEXT,
    required_approvers UUID[] NOT NULL DEFAULT '{}',
    completed_approvers UUID[] NOT NULL DEFAULT '{}',
    idempotency_key VARCHAR(255) UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE approval_steps (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    approval_id     UUID NOT NULL REFERENCES approvals(id) ON DELETE CASCADE,
    layer           approval_layer NOT NULL,
    status          VARCHAR(50) NOT NULL DEFAULT 'pending',
    completed_by    UUID REFERENCES users(id),
    evidence        JSONB,
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE execution_plans (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id     UUID REFERENCES platforms(id),
    conversation_id UUID REFERENCES conversations(id),
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    goal            TEXT,
    steps           JSONB NOT NULL DEFAULT '[]',
    dry_run_result  JSONB,
    status          job_status NOT NULL DEFAULT 'queued',
    approval_id     UUID REFERENCES approvals(id),
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    created_by      UUID REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE execution_steps (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id         UUID NOT NULL REFERENCES execution_plans(id) ON DELETE CASCADE,
    step_number     INTEGER NOT NULL,
    title           VARCHAR(500) NOT NULL,
    action_type     VARCHAR(100) NOT NULL,
    action_payload  JSONB NOT NULL,
    status          job_status NOT NULL DEFAULT 'queued',
    output          TEXT,
    error           TEXT,
    approval_required BOOLEAN NOT NULL DEFAULT FALSE,
    approval_id     UUID REFERENCES approvals(id),
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    rollback_action JSONB,
    idempotency_key VARCHAR(255)
);


CREATE TABLE gitops_syncs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id     UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repo_url        VARCHAR(500) NOT NULL,
    branch          VARCHAR(100) NOT NULL DEFAULT 'main',
    path            VARCHAR(500) NOT NULL DEFAULT '/',
    last_commit     VARCHAR(64),
    last_sync_at    TIMESTAMPTZ,
    sync_status     VARCHAR(50) NOT NULL DEFAULT 'unknown',
    sync_errors     JSONB NOT NULL DEFAULT '[]',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE terraform_states (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    backend_type    VARCHAR(50) NOT NULL,
    backend_config  JSONB NOT NULL,
    lock_id         VARCHAR(255),
    locked_at       TIMESTAMPTZ,
    locked_by       UUID REFERENCES users(id),
    last_plan_at    TIMESTAMPTZ,
    last_apply_at   TIMESTAMPTZ,
    resource_count  INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    url             VARCHAR(1000) NOT NULL,
    secret          VARCHAR(255),
    verify_ssl      BOOLEAN NOT NULL DEFAULT TRUE,
    events          TEXT[] NOT NULL DEFAULT '{}',
    headers         JSONB NOT NULL DEFAULT '{}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    retry_count     INTEGER NOT NULL DEFAULT 0,
    last_delivery_at TIMESTAMPTZ,
    last_status_code INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE incoming_webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    endpoint_token  VARCHAR(255) UNIQUE NOT NULL,
    signing_secret  VARCHAR(255) NOT NULL,
    source          VARCHAR(100),
    action          VARCHAR(100),
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE webhook_deliveries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_id      UUID NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
    event           VARCHAR(100) NOT NULL,
    payload         JSONB NOT NULL,
    status_code     INTEGER,
    response_body   TEXT,
    duration_ms     INTEGER,
    attempt         INTEGER NOT NULL DEFAULT 1,
    delivered_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE integrations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    type            VARCHAR(50) NOT NULL,
    name            VARCHAR(255),
    config          BYTEA NOT NULL,
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    last_test_at    TIMESTAMPTZ,
    last_test_ok    BOOLEAN,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE api_keys (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    prefix          VARCHAR(10) NOT NULL,
    key_hash        VARCHAR(255) UNIQUE NOT NULL,
    scopes          TEXT[] NOT NULL DEFAULT '{}',
    expires_at      TIMESTAMPTZ,
    last_used_at    TIMESTAMPTZ,
    last_used_ip    INET,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    session_id      UUID REFERENCES sessions(id) ON DELETE SET NULL,
    action          VARCHAR(100) NOT NULL,
    resource_type   VARCHAR(100) NOT NULL,
    resource_id     UUID,
    resource_name   VARCHAR(255),
    outcome         VARCHAR(20) NOT NULL,
    ip_address      INET,
    user_agent      TEXT,
    request_id      VARCHAR(100),
    diff            JSONB,
    metadata        JSONB NOT NULL DEFAULT '{}',
    previous_hash   VARCHAR(128),
    hash            VARCHAR(128) UNIQUE NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE background_jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    job_type        VARCHAR(100) NOT NULL,
    payload         JSONB NOT NULL DEFAULT '{}',
    status          job_status NOT NULL DEFAULT 'queued',
    priority        INTEGER NOT NULL DEFAULT 5,
    attempts        INTEGER NOT NULL DEFAULT 0,
    max_attempts    INTEGER NOT NULL DEFAULT 5,
    last_error      TEXT,
    scheduled_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    dead_lettered_at TIMESTAMPTZ,
    dead_letter_reason TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE secrets_rotation (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    secret_type     VARCHAR(50) NOT NULL,
    rotated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    rotated_by      UUID REFERENCES users(id),
    old_version_expires_at TIMESTAMPTZ NOT NULL,
    notes           TEXT
);

CREATE TABLE plugins (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(100) UNIQUE NOT NULL,
    version         VARCHAR(50) NOT NULL,
    platform_types  platform_type[] NOT NULL DEFAULT '{}',
    entrypoint      VARCHAR(500) NOT NULL,
    config_schema   JSONB NOT NULL DEFAULT '{}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    verified        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE INDEX idx_conversations_user      ON conversations(user_id);
CREATE INDEX idx_messages_conversation   ON messages(conversation_id);
CREATE INDEX idx_approvals_workspace     ON approvals(workspace_id);
CREATE INDEX idx_approvals_status        ON approvals(status);
CREATE INDEX idx_approvals_expires       ON approvals(expires_at);
CREATE INDEX idx_audit_workspace         ON audit_logs(workspace_id);
CREATE INDEX idx_audit_created           ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_user              ON audit_logs(user_id);
CREATE INDEX idx_jobs_status_priority    ON background_jobs(status, priority, scheduled_at);
CREATE INDEX idx_jobs_type               ON background_jobs(job_type);
CREATE INDEX idx_knowledge_category      ON knowledge_nodes(workspace_id, category);
CREATE INDEX idx_knowledge_embedding      ON knowledge_nodes USING gin (embedding) WHERE embedding IS NOT NULL;
CREATE INDEX idx_audit_action_trgm       ON audit_logs USING gin(action gin_trgm_ops);
