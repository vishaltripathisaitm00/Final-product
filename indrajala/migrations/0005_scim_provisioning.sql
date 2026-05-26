
BEGIN;

CREATE TABLE scim_configurations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    enabled BOOLEAN DEFAULT FALSE,
    endpoint_url TEXT NOT NULL,
    authentication_method VARCHAR(50), -- bearer, oauth2, basic
    bearer_token VARCHAR(1024),
    oauth2_config JSONB, -- { client_id, client_secret, token_url, redirect_uri }
    provisioning_rules JSONB, -- { auto_create_users, auto_update_groups, etc. }
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id)
);

CREATE TABLE scim_user_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    indrajala_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    scim_user_id VARCHAR(255) NOT NULL, -- Remote SCIM user ID
    scim_external_id VARCHAR(255),
    email_synced_from_scim BOOLEAN DEFAULT FALSE,
    display_name_synced BOOLEAN DEFAULT FALSE,
    groups_synced_from_scim BOOLEAN DEFAULT FALSE,
    active BOOLEAN DEFAULT TRUE,
    last_sync_at TIMESTAMPTZ,
    last_sync_action VARCHAR(50), -- created, updated, deleted
    conflict_resolution VARCHAR(50), -- local_wins, remote_wins, manual
    last_error TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, scim_user_id)
);

CREATE TABLE scim_group_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    scim_group_id VARCHAR(255) NOT NULL,
    scim_group_name VARCHAR(255),
    group_display_name VARCHAR(255),
    group_description TEXT,
    member_count INT DEFAULT 0,
    members_synced_at TIMESTAMPTZ,
    last_sync_at TIMESTAMPTZ,
    last_sync_action VARCHAR(50), -- created, updated, deleted
    local_rbac_role VARCHAR(50), -- Maps SCIM group to INDRAJĀLA role (Admin, Viewer, etc.)
    active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, scim_group_id)
);

CREATE TABLE scim_group_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_mapping_id UUID NOT NULL REFERENCES scim_group_mappings(id) ON DELETE CASCADE,
    user_mapping_id UUID NOT NULL REFERENCES scim_user_mappings(id) ON DELETE CASCADE,
    scim_member_id VARCHAR(255),
    scim_member_ref TEXT, -- URL reference in SCIM
    joined_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE scim_sync_operations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    operation_type VARCHAR(50), -- create, replace, delete, patch
    resource_type VARCHAR(50), -- User, Group
    resource_id VARCHAR(255),
    direction VARCHAR(50), -- inbound (SCIM→INDRAJĀLA), outbound (INDRAJĀLA→SCIM)
    status VARCHAR(50), -- pending, success, conflict, failed
    payload_sent JSONB,
    response_received JSONB,
    http_status INT,
    error_message TEXT,
    retry_count INT DEFAULT 0,
    retry_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE scim_permission_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    policy_name VARCHAR(255),
    scim_group_id VARCHAR(255),
    permissions_json JSONB, -- Granular permissions
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE scim_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    event_type VARCHAR(50), -- user.create, user.update, group.delete, etc.
    resource_type VARCHAR(50), -- User, Group
    resource_id VARCHAR(255),
    event_payload JSONB,
    processed BOOLEAN DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    processing_error TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE scim_reconciliation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_name VARCHAR(255),
    reconciliation_type VARCHAR(50), -- full, incremental, group_only, user_only
    schedule VARCHAR(100), -- cron expression
    last_run_at TIMESTAMPTZ,
    last_run_duration_ms INT,
    last_run_status VARCHAR(50), -- success, partial, failed
    last_run_error TEXT,
    users_checked INT DEFAULT 0,
    users_created INT DEFAULT 0,
    users_updated INT DEFAULT 0,
    users_deleted INT DEFAULT 0,
    conflicts_found INT DEFAULT 0,
    next_run_scheduled TIMESTAMPTZ,
    enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_scim_configs_workspace ON scim_configurations(workspace_id);
CREATE INDEX idx_scim_configs_enabled ON scim_configurations(enabled) WHERE enabled = TRUE;

CREATE INDEX idx_scim_user_mappings_workspace ON scim_user_mappings(workspace_id);
CREATE INDEX idx_scim_user_mappings_indrajala_user ON scim_user_mappings(indrajala_user_id);
CREATE INDEX idx_scim_user_mappings_scim_id ON scim_user_mappings(scim_user_id);
CREATE INDEX idx_scim_user_mappings_active ON scim_user_mappings(active) WHERE active = TRUE;

CREATE INDEX idx_scim_group_mappings_workspace ON scim_group_mappings(workspace_id);
CREATE INDEX idx_scim_group_mappings_scim_id ON scim_group_mappings(scim_group_id);
CREATE INDEX idx_scim_group_mappings_local_role ON scim_group_mappings(local_rbac_role);

CREATE INDEX idx_scim_group_members_group ON scim_group_members(group_mapping_id);
CREATE INDEX idx_scim_group_members_user ON scim_group_members(user_mapping_id);

CREATE INDEX idx_scim_sync_ops_workspace ON scim_sync_operations(workspace_id);
CREATE INDEX idx_scim_sync_ops_type ON scim_sync_operations(operation_type);
CREATE INDEX idx_scim_sync_ops_status ON scim_sync_operations(status);
CREATE INDEX idx_scim_sync_ops_created ON scim_sync_operations(created_at DESC);

CREATE INDEX idx_scim_permission_policies_workspace ON scim_permission_policies(workspace_id);
CREATE INDEX idx_scim_permission_policies_group ON scim_permission_policies(scim_group_id);

CREATE INDEX idx_scim_webhook_events_workspace ON scim_webhook_events(workspace_id);
CREATE INDEX idx_scim_webhook_events_type ON scim_webhook_events(event_type);
CREATE INDEX idx_scim_webhook_events_processed ON scim_webhook_events(processed);
CREATE INDEX idx_scim_webhook_events_created ON scim_webhook_events(created_at DESC);

CREATE INDEX idx_scim_reconciliation_workspace ON scim_reconciliation_jobs(workspace_id);
CREATE INDEX idx_scim_reconciliation_enabled ON scim_reconciliation_jobs(enabled) WHERE enabled = TRUE;

COMMIT;
