
BEGIN;

CREATE TABLE platform_provider_billing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_provider VARCHAR(100), -- kubernetes, eks, aks, gke, openshift
    account_id VARCHAR(255),
    billing_account_id VARCHAR(255),
    api_credentials JSONB NOT NULL, -- Encrypted
    cost_sync_enabled BOOLEAN DEFAULT TRUE,
    cost_sync_frequency_hours INT DEFAULT 24,
    last_cost_sync TIMESTAMPTZ,
    cost_sync_status VARCHAR(50), -- pending, syncing, success, failed
    cost_sync_error TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, platform_provider, account_id)
);

CREATE TABLE committed_use_discounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_provider VARCHAR(100),
    cud_id VARCHAR(255),
    resource_type VARCHAR(100), -- compute, storage, database, etc.
    commitment_term VARCHAR(50), -- 1yr, 3yr
    purchase_date DATE,
    expiration_date DATE,
    total_commitment_amount NUMERIC(12, 2),
    total_spent_amount NUMERIC(12, 2),
    remaining_commitment NUMERIC(12, 2),
    utilization_percent NUMERIC(5, 2),
    utilization_status VARCHAR(50), -- optimal, underutilized, at_risk
    recommendation TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE reserved_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_provider VARCHAR(100),
    instance_type VARCHAR(100),
    availability_zone VARCHAR(100),
    purchase_date DATE,
    expiration_date DATE,
    quantity INT,
    hourly_rate NUMERIC(10, 4),
    upfront_cost NUMERIC(12, 2),
    monthly_cost NUMERIC(12, 2),
    offering_type VARCHAR(50), -- all-upfront, partial-upfront, no-upfront
    utilization_hours INT,
    wasted_hours INT,
    active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE savings_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_provider VARCHAR(100),
    plan_id VARCHAR(255),
    plan_type VARCHAR(50), -- compute, ec2, sagemaker
    term VARCHAR(50), -- 1yr, 3yr
    commitment_currency VARCHAR(3),
    hourly_commitment NUMERIC(10, 4),
    purchase_date DATE,
    end_date DATE,
    used_commitment_amount NUMERIC(12, 2),
    unused_commitment_amount NUMERIC(12, 2),
    commitment_utilization_percent NUMERIC(5, 2),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE rightsizing_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_provider VARCHAR(100),
    resource_id VARCHAR(255),
    resource_type VARCHAR(100),
    current_instance_type VARCHAR(100),
    recommended_instance_type VARCHAR(100),
    current_cost_monthly NUMERIC(12, 2),
    recommended_cost_monthly NUMERIC(12, 2),
    potential_savings_monthly NUMERIC(12, 2),
    savings_percentage NUMERIC(5, 2),
    confidence_score NUMERIC(3, 2),
    analysis_period_days INT,
    cpu_utilization_percent NUMERIC(5, 2),
    memory_utilization_percent NUMERIC(5, 2),
    network_utilization_percent NUMERIC(5, 2),
    implementation_difficulty VARCHAR(50),
    implementation_status VARCHAR(50), -- new, recommended, under_review, scheduled, implemented
    applied_at TIMESTAMPTZ,
    verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE idle_resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_provider VARCHAR(100),
    resource_id VARCHAR(255),
    resource_type VARCHAR(100), -- compute, database, storage, etc.
    idle_type VARCHAR(50), -- unused_for_x_days, zero_traffic, disconnected
    days_idle INT,
    current_cost_monthly NUMERIC(12, 2),
    annual_cost NUMERIC(12, 2),
    last_activity TIMESTAMPTZ,
    detected_at TIMESTAMPTZ DEFAULT NOW(),
    remediation_status VARCHAR(50), -- none, notified, scheduled_for_deletion
    marked_for_deletion BOOLEAN DEFAULT FALSE,
    delete_after_date DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cost_allocation_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tag_key VARCHAR(255),
    tag_value VARCHAR(255),
    resource_filter JSONB, -- Filter for auto-application
    cost_center VARCHAR(100),
    department VARCHAR(100),
    project_id VARCHAR(100),
    environment VARCHAR(50), -- dev, staging, prod
    auto_apply BOOLEAN DEFAULT FALSE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, tag_key, tag_value)
);

CREATE TABLE finops_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    metric_name VARCHAR(255),
    metric_value NUMERIC(12, 2),
    metric_unit VARCHAR(50), -- USD, percentage, count
    measurement_date DATE,
    data_source VARCHAR(100), -- platform_provider_api, calculated
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cost_anomalies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    detected_at TIMESTAMPTZ DEFAULT NOW(),
    anomaly_type VARCHAR(50), -- sudden_spike, sustained_increase, unexpected_service
    service_name VARCHAR(255),
    baseline_cost NUMERIC(12, 2),
    anomalous_cost NUMERIC(12, 2),
    variance_percent NUMERIC(5, 2),
    severity VARCHAR(50), -- low, medium, high, critical
    affected_resources JSONB, -- List of resource IDs
    investigation_status VARCHAR(50), -- new, investigating, resolved, false_positive
    resolved_at TIMESTAMPTZ,
    investigation_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_platform_billing_workspace ON platform_provider_billing(workspace_id);
CREATE INDEX idx_platform_billing_provider ON platform_provider_billing(platform_provider);
CREATE INDEX idx_platform_billing_sync_status ON platform_provider_billing(cost_sync_status);

CREATE INDEX idx_cuds_workspace ON committed_use_discounts(workspace_id);
CREATE INDEX idx_cuds_expiration ON committed_use_discounts(expiration_date);
CREATE INDEX idx_cuds_utilization ON committed_use_discounts(utilization_status);

CREATE INDEX idx_reserved_instances_workspace ON reserved_instances(workspace_id);
CREATE INDEX idx_reserved_instances_expiration ON reserved_instances(expiration_date);
CREATE INDEX idx_reserved_instances_active ON reserved_instances(active) WHERE active = TRUE;

CREATE INDEX idx_savings_plans_workspace ON savings_plans(workspace_id);
CREATE INDEX idx_savings_plans_end_date ON savings_plans(end_date);

CREATE INDEX idx_rightsizing_workspace ON rightsizing_recommendations(workspace_id);
CREATE INDEX idx_rightsizing_status ON rightsizing_recommendations(implementation_status);
CREATE INDEX idx_rightsizing_savings ON rightsizing_recommendations(potential_savings_monthly DESC);

CREATE INDEX idx_idle_resources_workspace ON idle_resources(workspace_id);
CREATE INDEX idx_idle_resources_type ON idle_resources(resource_type);
CREATE INDEX idx_idle_resources_marked ON idle_resources(marked_for_deletion) WHERE marked_for_deletion = TRUE;

CREATE INDEX idx_cost_allocation_tags_workspace ON cost_allocation_tags(workspace_id);
CREATE INDEX idx_cost_allocation_tags_center ON cost_allocation_tags(cost_center);

CREATE INDEX idx_finops_metrics_workspace ON finops_metrics(workspace_id);
CREATE INDEX idx_finops_metrics_date ON finops_metrics(measurement_date DESC);
CREATE INDEX idx_finops_metrics_name ON finops_metrics(metric_name);

CREATE INDEX idx_cost_anomalies_workspace ON cost_anomalies(workspace_id);
CREATE INDEX idx_cost_anomalies_status ON cost_anomalies(investigation_status);
CREATE INDEX idx_cost_anomalies_severity ON cost_anomalies(severity);
CREATE INDEX idx_cost_anomalies_detected ON cost_anomalies(detected_at DESC);

COMMIT;
