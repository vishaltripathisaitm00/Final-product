
BEGIN;

CREATE TABLE secrets_rotation_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    policy_name VARCHAR(255) NOT NULL,
    secret_type VARCHAR(100), -- api_key, tls_cert, password, oauth_token, ssh_key
    rotation_interval_days INT,
    rotation_start_hour INT DEFAULT 2, -- 2 AM
    automatic_rotation BOOLEAN DEFAULT FALSE,
    retention_rotations INT DEFAULT 5, -- Keep N previous versions
    notification_days_before INT DEFAULT 14,
    notify_users UUID[],
    scope_type VARCHAR(50), -- global, platform, connector
    scope_id UUID,
    active BOOLEAN DEFAULT TRUE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, policy_name)
);

CREATE TABLE secrets_to_rotate (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    policy_id UUID NOT NULL REFERENCES secrets_rotation_policies(id) ON DELETE CASCADE,
    secret_identifier VARCHAR(255) NOT NULL,
    secret_source VARCHAR(100), -- vault, kubernetes, aws_secrets_manager, etc.
    secret_location TEXT, -- Path or reference
    current_version INT DEFAULT 1,
    last_rotated_at TIMESTAMPTZ,
    next_rotation_due TIMESTAMPTZ,
    rotation_status VARCHAR(50), -- pending, rotating, scheduled, error
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE secrets_rotation_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    secret_id UUID NOT NULL REFERENCES secrets_to_rotate(id) ON DELETE CASCADE,
    rotation_version INT,
    rotation_trigger VARCHAR(50), -- scheduled, manual, emergency, expiry
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    status VARCHAR(50), -- pending, in_progress, success, failed, rolled_back
    triggered_by UUID REFERENCES users(id),
    old_secret_archive_path VARCHAR(255),
    rotation_notes TEXT,
    error_message TEXT,
    verified BOOLEAN DEFAULT FALSE
);

CREATE TABLE secrets_rollback_points (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    secret_id UUID NOT NULL REFERENCES secrets_to_rotate(id) ON DELETE CASCADE,
    version INT,
    archived_secret_path VARCHAR(255), -- S3 or local vault path
    created_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    rollback_count INT DEFAULT 0
);

CREATE TABLE plugin_registry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    plugin_name VARCHAR(255) NOT NULL,
    plugin_type VARCHAR(50), -- handler, connector, predictor, healer, validator
    version VARCHAR(50),
    description TEXT,
    author VARCHAR(255),
    license VARCHAR(100),
    plugin_url TEXT,
    documentation_url TEXT,
    repository_url TEXT,
    image_registry VARCHAR(255), -- Docker/OCI registry
    image_name VARCHAR(255),
    image_tag VARCHAR(255),
    manifest JSONB, -- Plugin metadata
    enabled BOOLEAN DEFAULT FALSE,
    verified BOOLEAN DEFAULT FALSE, -- Security/compatibility verification
    verification_status VARCHAR(50), -- pending, passed, failed
    verification_errors TEXT,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, plugin_name, version)
);

CREATE TABLE installed_plugins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    plugin_id UUID NOT NULL REFERENCES plugin_registry(id) ON DELETE CASCADE,
    deployment_name VARCHAR(255),
    namespace VARCHAR(255),
    replicas INT DEFAULT 1,
    resource_requests JSONB, -- { cpu: "500m", memory: "512Mi" }
    resource_limits JSONB,
    environment_variables JSONB,
    configuration JSONB,
    health_check_interval_seconds INT DEFAULT 30,
    auto_restart BOOLEAN DEFAULT TRUE,
    rollback_on_failure BOOLEAN DEFAULT TRUE,
    installed_at TIMESTAMPTZ DEFAULT NOW(),
    last_health_check TIMESTAMPTZ,
    last_health_status VARCHAR(50), -- healthy, degraded, unhealthy
    last_error TEXT,
    UNIQUE(workspace_id, deployment_name)
);

CREATE TABLE plugin_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plugin_id UUID NOT NULL REFERENCES installed_plugins(id) ON DELETE CASCADE,
    execution_type VARCHAR(100), -- handler, webhook, scheduled, event
    input_data JSONB,
    output_data JSONB,
    execution_status VARCHAR(50), -- pending, running, success, failure, timeout
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    duration_ms INT,
    error_message TEXT,
    error_stacktrace TEXT,
    resource_usage JSONB, -- { cpu_percent, memory_mb }
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE plugin_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plugin_id UUID NOT NULL REFERENCES installed_plugins(id) ON DELETE CASCADE,
    permission_type VARCHAR(50), -- read, write, delete, admin
    resource_type VARCHAR(100), -- platforms, nodes, backups, etc.
    resource_id UUID,
    granted_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    granted_by UUID REFERENCES users(id)
);

CREATE TABLE plugin_dependencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plugin_id UUID NOT NULL REFERENCES plugin_registry(id) ON DELETE CASCADE,
    dependency_plugin_name VARCHAR(255),
    dependency_version_constraint VARCHAR(50), -- e.g., ">=1.0.0", "~1.2.0"
    optional BOOLEAN DEFAULT FALSE
);

CREATE INDEX idx_rotation_policies_workspace ON secrets_rotation_policies(workspace_id);
CREATE INDEX idx_rotation_policies_active ON secrets_rotation_policies(active) WHERE active = TRUE;

CREATE INDEX idx_secrets_to_rotate_workspace ON secrets_to_rotate(workspace_id);
CREATE INDEX idx_secrets_to_rotate_policy ON secrets_to_rotate(policy_id);
CREATE INDEX idx_secrets_to_rotate_due ON secrets_to_rotate(next_rotation_due) WHERE rotation_status != 'completed';

CREATE INDEX idx_rotation_history_secret ON secrets_rotation_history(secret_id);
CREATE INDEX idx_rotation_history_status ON secrets_rotation_history(status);
CREATE INDEX idx_rotation_history_completed ON secrets_rotation_history(completed_at DESC);

CREATE INDEX idx_rollback_points_secret ON secrets_rollback_points(secret_id);
CREATE INDEX idx_rollback_points_expires ON secrets_rollback_points(expires_at);

CREATE INDEX idx_plugin_registry_workspace ON plugin_registry(workspace_id);
CREATE INDEX idx_plugin_registry_type ON plugin_registry(plugin_type);
CREATE INDEX idx_plugin_registry_enabled ON plugin_registry(enabled) WHERE enabled = TRUE;
CREATE INDEX idx_plugin_registry_verified ON plugin_registry(verified) WHERE verified = TRUE;

CREATE INDEX idx_installed_plugins_workspace ON installed_plugins(workspace_id);
CREATE INDEX idx_installed_plugins_plugin ON installed_plugins(plugin_id);
CREATE INDEX idx_installed_plugins_health ON installed_plugins(last_health_status);

CREATE INDEX idx_plugin_executions_plugin ON plugin_executions(plugin_id);
CREATE INDEX idx_plugin_executions_status ON plugin_executions(execution_status);
CREATE INDEX idx_plugin_executions_completed ON plugin_executions(completed_at DESC);

CREATE INDEX idx_plugin_permissions_plugin ON plugin_permissions(plugin_id);
CREATE INDEX idx_plugin_permissions_expires ON plugin_permissions(expires_at);

CREATE INDEX idx_plugin_dependencies_plugin ON plugin_dependencies(plugin_id);
CREATE INDEX idx_plugin_dependencies_name ON plugin_dependencies(dependency_plugin_name);

COMMIT;
