
BEGIN;

CREATE TABLE integration_connectors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    connector_type VARCHAR(100), -- webhook, api, plugin, stream
    description TEXT,
    configuration JSONB NOT NULL, -- Connector-specific settings (encrypted)
    enabled BOOLEAN DEFAULT TRUE,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, name)
);

CREATE TABLE webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connector_id UUID NOT NULL REFERENCES integration_connectors(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    event_type VARCHAR(255), -- backup.completed, platform.added, prediction.available, etc.
    target_url TEXT NOT NULL,
    signing_secret VARCHAR(255),
    retry_policy JSONB, -- { max_retries: 3, backoff_seconds: 60 }
    timeout_seconds INT DEFAULT 30,
    enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(connector_id, event_type, target_url)
);

CREATE TABLE webhook_endpoint_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    event_id UUID,
    event_type VARCHAR(255),
    event_payload JSONB,
    attempt_number INT,
    http_status INT,
    response_body TEXT,
    error_message TEXT,
    delivered_at TIMESTAMPTZ,
    next_retry_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES users(id);
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS revoked_reason TEXT;

CREATE TABLE api_key_audits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    api_key_id UUID NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
    action VARCHAR(100), -- created, used, rotated, revoked
    ip_address INET,
    user_agent TEXT,
    result VARCHAR(50), -- success, failure
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE service_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    service_name VARCHAR(100), -- slack, pagerduty, email, teams, etc.
    service_type VARCHAR(50), -- notification, escalation, ticketing
    configuration JSONB NOT NULL, -- Service credentials (encrypted)
    status VARCHAR(50), -- connected, disconnected, error
    last_health_check TIMESTAMPTZ,
    last_error TEXT,
    enabled BOOLEAN DEFAULT TRUE,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, service_name)
);

CREATE TABLE integration_syncs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connector_id UUID NOT NULL REFERENCES integration_connectors(id) ON DELETE CASCADE,
    sync_type VARCHAR(50), -- manual, scheduled, event-triggered
    status VARCHAR(50), -- pending, running, completed, failed
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    records_processed INT DEFAULT 0,
    records_failed INT DEFAULT 0,
    error_message TEXT,
    sync_result JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE credentials_vault (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    credential_name VARCHAR(255) NOT NULL,
    credential_type VARCHAR(100), -- oauth2, basic_auth, api_key, ssh_key, etc.
    encrypted_value TEXT NOT NULL, -- AES-256-GCM encrypted
    provider VARCHAR(100),
    expires_at TIMESTAMPTZ,
    rotation_policy VARCHAR(50), -- none, 30days, 90days, etc.
    last_rotated_at TIMESTAMPTZ,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, credential_name)
);

CREATE TABLE external_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    event_type VARCHAR(255),
    source_system VARCHAR(100), -- external system name
    source_id VARCHAR(255), -- ID in external system
    payload JSONB,
    processed BOOLEAN DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_connectors_workspace ON integration_connectors(workspace_id);
CREATE INDEX idx_connectors_enabled ON integration_connectors(enabled) WHERE enabled = TRUE;

CREATE INDEX idx_webhooks_connector ON webhook_endpoints(connector_id);
CREATE INDEX idx_webhooks_workspace ON webhook_endpoints(workspace_id);
CREATE INDEX idx_webhooks_event_type ON webhook_endpoints(event_type);

CREATE INDEX idx_webhook_endpoint_deliveries_endpoint ON webhook_endpoint_deliveries(endpoint_id);
CREATE INDEX idx_webhook_endpoint_deliveries_status ON webhook_endpoint_deliveries(http_status);
CREATE INDEX idx_webhook_endpoint_deliveries_created ON webhook_endpoint_deliveries(created_at DESC);

CREATE INDEX idx_api_keys_workspace ON api_keys(workspace_id);
CREATE INDEX idx_api_keys_user ON api_keys(user_id);
CREATE INDEX idx_api_keys_revoked_at ON api_keys(revoked_at) WHERE revoked_at IS NULL;
CREATE INDEX idx_api_keys_prefix_control_plane ON api_keys(prefix);

CREATE INDEX idx_api_key_audits_key ON api_key_audits(api_key_id);
CREATE INDEX idx_api_key_audits_created ON api_key_audits(created_at DESC);

CREATE INDEX idx_service_integrations_workspace ON service_integrations(workspace_id);
CREATE INDEX idx_service_integrations_service ON service_integrations(service_name);
CREATE INDEX idx_service_integrations_status ON service_integrations(status);

CREATE INDEX idx_integration_syncs_connector ON integration_syncs(connector_id);
CREATE INDEX idx_integration_syncs_status ON integration_syncs(status);
CREATE INDEX idx_integration_syncs_completed ON integration_syncs(completed_at DESC);

CREATE INDEX idx_credentials_vault_workspace ON credentials_vault(workspace_id);
CREATE INDEX idx_credentials_vault_provider ON credentials_vault(provider);
CREATE INDEX idx_credentials_vault_expires ON credentials_vault(expires_at);

CREATE INDEX idx_external_events_workspace ON external_events(workspace_id);
CREATE INDEX idx_external_events_type ON external_events(event_type);
CREATE INDEX idx_external_events_processed ON external_events(processed);
CREATE INDEX idx_external_events_created ON external_events(created_at DESC);

COMMIT;
