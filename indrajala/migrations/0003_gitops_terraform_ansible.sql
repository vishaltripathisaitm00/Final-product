
BEGIN;

CREATE TABLE gitops_repositories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    repository_url TEXT NOT NULL,
    branch VARCHAR(255) DEFAULT 'main',
    sync_interval_seconds INT DEFAULT 300,
    auto_sync BOOLEAN DEFAULT TRUE,
    webhook_enabled BOOLEAN DEFAULT TRUE,
    webhook_secret VARCHAR(255),
    last_sync_at TIMESTAMPTZ,
    last_sync_status VARCHAR(50), -- success, failed, pending
    last_sync_error TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, platform_id, repository_url)
);

CREATE TABLE gitops_sync_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    repository_id UUID NOT NULL REFERENCES gitops_repositories(id) ON DELETE CASCADE,
    sync_type VARCHAR(50), -- auto, manual, webhook
    status VARCHAR(50), -- pending, running, success, failed
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    commit_hash VARCHAR(255),
    commit_message TEXT,
    triggered_by UUID REFERENCES users(id),
    error_message TEXT,
    resources_created INT DEFAULT 0,
    resources_updated INT DEFAULT 0,
    resources_deleted INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE terraform_state_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    state_name VARCHAR(255) NOT NULL,
    terraform_version VARCHAR(20),
    serial INT,
    lineage VARCHAR(255),
    state_json JSONB, -- Full Terraform state (encrypted at rest)
    state_lock_id VARCHAR(255),
    state_lock_info JSONB,
    state_lock_acquired_at TIMESTAMPTZ,
    last_updated_at TIMESTAMPTZ DEFAULT NOW(),
    last_updated_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, platform_id, state_name)
);

CREATE TABLE terraform_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    state_snapshot_id UUID NOT NULL REFERENCES terraform_state_snapshots(id) ON DELETE CASCADE,
    run_type VARCHAR(50), -- plan, apply, destroy
    status VARCHAR(50), -- pending, planning, planned, applying, applied, failed, cancelled
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    triggered_by UUID REFERENCES users(id),
    plan_output TEXT,
    apply_output TEXT,
    error_message TEXT,
    approval_required BOOLEAN DEFAULT TRUE,
    approval_id UUID REFERENCES approvals(id),
    resource_changes JSONB, -- { "create": {...}, "update": {...}, "delete": {...} }
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE ansible_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    playbook_name VARCHAR(255) NOT NULL,
    playbook_version VARCHAR(50),
    status VARCHAR(50), -- pending, running, success, failed, cancelled
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    triggered_by UUID REFERENCES users(id),
    target_hosts TEXT[], -- hosts that were targeted
    inventory_source VARCHAR(100), -- static, dynamic, kubernetes
    extra_vars JSONB,
    stdout TEXT,
    stderr TEXT,
    return_code INT,
    task_count INT,
    task_success INT DEFAULT 0,
    task_failed INT DEFAULT 0,
    task_skipped INT DEFAULT 0,
    approval_required BOOLEAN DEFAULT TRUE,
    approval_id UUID REFERENCES approvals(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE ansible_playbooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    playbook_content TEXT NOT NULL, -- YAML content
    version VARCHAR(50) DEFAULT '1.0',
    requires_approval BOOLEAN DEFAULT TRUE,
    tags VARCHAR(255)[], -- organizational tags
    parameters JSONB, -- input parameters schema
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, name, version)
);

CREATE TABLE infrastructure_drift (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    scan_type VARCHAR(50), -- terraform, gitops, manual
    scan_started_at TIMESTAMPTZ DEFAULT NOW(),
    scan_completed_at TIMESTAMPTZ,
    status VARCHAR(50), -- pending, scanning, completed, failed
    expected_state JSONB, -- What should be deployed
    actual_state JSONB, -- What's actually deployed
    drift_items JSONB, -- Array of differences
    drift_count INT DEFAULT 0,
    remediation_status VARCHAR(50), -- none, pending, applied, failed
    remediation_approval_id UUID REFERENCES approvals(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_gitops_repos_workspace ON gitops_repositories(workspace_id);
CREATE INDEX idx_gitops_repos_platform ON gitops_repositories(platform_id);
CREATE INDEX idx_gitops_sync_runs_repo ON gitops_sync_runs(repository_id);
CREATE INDEX idx_gitops_sync_runs_status ON gitops_sync_runs(status);
CREATE INDEX idx_gitops_sync_runs_created ON gitops_sync_runs(created_at DESC);

CREATE INDEX idx_terraform_state_snapshots_workspace ON terraform_state_snapshots(workspace_id);
CREATE INDEX idx_terraform_state_snapshots_platform ON terraform_state_snapshots(platform_id);
CREATE INDEX idx_terraform_runs_state_snapshot ON terraform_runs(state_snapshot_id);
CREATE INDEX idx_terraform_runs_status ON terraform_runs(status);
CREATE INDEX idx_terraform_runs_completed ON terraform_runs(completed_at DESC);

CREATE INDEX idx_ansible_executions_workspace ON ansible_executions(workspace_id);
CREATE INDEX idx_ansible_executions_platform ON ansible_executions(platform_id);
CREATE INDEX idx_ansible_executions_status ON ansible_executions(status);
CREATE INDEX idx_ansible_executions_completed ON ansible_executions(completed_at DESC);

CREATE INDEX idx_ansible_playbooks_workspace ON ansible_playbooks(workspace_id);
CREATE INDEX idx_ansible_playbooks_tags ON ansible_playbooks USING GIN(tags);

CREATE INDEX idx_infrastructure_drift_workspace ON infrastructure_drift(workspace_id);
CREATE INDEX idx_infrastructure_drift_platform ON infrastructure_drift(platform_id);
CREATE INDEX idx_infrastructure_drift_status ON infrastructure_drift(status);

COMMIT;
