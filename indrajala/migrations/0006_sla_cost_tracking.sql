
BEGIN;

CREATE TABLE sla_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    uptime_target NUMERIC(5, 4), -- e.g., 0.9999 for 99.99%
    response_time_sla_ms INT, -- milliseconds
    resolution_time_hours INT,
    maintenance_window_hours INT DEFAULT 4,
    penalty_per_hour_breach NUMERIC(10, 2), -- Cost in credits/dollars
    scope_platforms UUID[],
    active BOOLEAN DEFAULT TRUE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, name)
);

CREATE TABLE sla_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    sla_id UUID NOT NULL REFERENCES sla_definitions(id) ON DELETE CASCADE,
    target_type VARCHAR(50), -- global, platform, team
    target_id UUID, -- platform_id, team_id, or NULL for global
    effective_date DATE,
    expiration_date DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE uptime_tracking (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    sla_id UUID NOT NULL REFERENCES sla_definitions(id) ON DELETE CASCADE,
    measurement_period_start TIMESTAMPTZ,
    measurement_period_end TIMESTAMPTZ,
    total_available_minutes INT,
    downtime_minutes INT,
    uptime_percentage NUMERIC(5, 4),
    breached BOOLEAN DEFAULT FALSE,
    breach_severity VARCHAR(50), -- minor, major, critical
    credited_amount NUMERIC(10, 2),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE sla_breaches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sla_assignment_id UUID NOT NULL REFERENCES sla_assignments(id) ON DELETE CASCADE,
    incident_id UUID,
    breach_type VARCHAR(50), -- uptime, response_time, resolution_time
    breach_magnitude VARCHAR(100), -- How much the SLA was breached
    incident_start TIMESTAMPTZ,
    incident_resolution TIMESTAMPTZ,
    actual_resolution_hours NUMERIC(10, 2),
    sla_hours NUMERIC(10, 2),
    credit_owed NUMERIC(10, 2),
    credit_status VARCHAR(50), -- pending, approved, applied, denied
    customer_notified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cost_tracking (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    resource_type VARCHAR(100), -- node, pod, storage, backup, network
    resource_id VARCHAR(255),
    platform_id UUID REFERENCES platforms(id),
    cost_per_hour NUMERIC(10, 4),
    cost_per_month NUMERIC(12, 2),
    billable_hours INT,
    billable_days INT,
    total_cost NUMERIC(12, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    cost_source VARCHAR(50), -- calculated, provider_api, manual
    cost_date DATE,
    tags JSONB, -- Cost allocation tags
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cost_attribution (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    allocation_month DATE, -- First day of month
    cost_center VARCHAR(100),
    department VARCHAR(100),
    project_id VARCHAR(100),
    attributed_cost NUMERIC(12, 2),
    chargeback_enabled BOOLEAN DEFAULT FALSE,
    chargeback_recipient UUID REFERENCES users(id),
    cost_details JSONB, -- Breakdown by resource
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    budget_name VARCHAR(255),
    period VARCHAR(50), -- monthly, quarterly, yearly
    budget_amount NUMERIC(12, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    scope_type VARCHAR(50), -- workspace, platform, team
    scope_id UUID,
    alert_threshold_percent INT DEFAULT 80,
    alert_recipients UUID[],
    created_by UUID REFERENCES users(id),
    effective_date DATE,
    expiration_date DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE budget_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    budget_id UUID NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    alert_type VARCHAR(50), -- threshold_reached, overage, on_track
    current_spend NUMERIC(12, 2),
    threshold_amount NUMERIC(12, 2),
    percentage_used INT,
    alerted_at TIMESTAMPTZ,
    acknowledged BOOLEAN DEFAULT FALSE,
    acknowledged_by UUID REFERENCES users(id),
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cost_optimizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    recommendation_type VARCHAR(100), -- right_sizing, idle_resource, commitment, discount
    resource_id VARCHAR(255),
    current_cost_monthly NUMERIC(12, 2),
    optimized_cost_monthly NUMERIC(12, 2),
    savings_monthly NUMERIC(12, 2),
    confidence_score NUMERIC(3, 2), -- 0.0 to 1.0
    recommendation_text TEXT,
    implementation_complexity VARCHAR(50), -- easy, medium, hard
    implementation_status VARCHAR(50), -- new, scheduled, implemented, rejected
    created_at TIMESTAMPTZ DEFAULT NOW(),
    implemented_at TIMESTAMPTZ
);

CREATE INDEX idx_sla_definitions_workspace ON sla_definitions(workspace_id);
CREATE INDEX idx_sla_definitions_active ON sla_definitions(active) WHERE active = TRUE;

CREATE INDEX idx_sla_assignments_workspace ON sla_assignments(workspace_id);
CREATE INDEX idx_sla_assignments_sla ON sla_assignments(sla_id);
CREATE INDEX idx_sla_assignments_target ON sla_assignments(target_type, target_id);

CREATE INDEX idx_uptime_tracking_platform ON uptime_tracking(platform_id);
CREATE INDEX idx_uptime_tracking_sla ON uptime_tracking(sla_id);
CREATE INDEX idx_uptime_tracking_breached ON uptime_tracking(breached) WHERE breached = TRUE;

CREATE INDEX idx_sla_breaches_assignment ON sla_breaches(sla_assignment_id);
CREATE INDEX idx_sla_breaches_type ON sla_breaches(breach_type);
CREATE INDEX idx_sla_breaches_status ON sla_breaches(credit_status);

CREATE INDEX idx_cost_tracking_workspace ON cost_tracking(workspace_id);
CREATE INDEX idx_cost_tracking_platform ON cost_tracking(platform_id);
CREATE INDEX idx_cost_tracking_resource ON cost_tracking(resource_type, resource_id);
CREATE INDEX idx_cost_tracking_date ON cost_tracking(cost_date DESC);

CREATE INDEX idx_cost_attribution_workspace ON cost_attribution(workspace_id);
CREATE INDEX idx_cost_attribution_month ON cost_attribution(allocation_month DESC);
CREATE INDEX idx_cost_attribution_center ON cost_attribution(cost_center);

CREATE INDEX idx_budgets_workspace ON budgets(workspace_id);
CREATE INDEX idx_budgets_scope ON budgets(scope_type, scope_id);

CREATE INDEX idx_budget_alerts_budget ON budget_alerts(budget_id);
CREATE INDEX idx_budget_alerts_acknowledged ON budget_alerts(acknowledged) WHERE acknowledged = FALSE;

CREATE INDEX idx_cost_optimizations_workspace ON cost_optimizations(workspace_id);
CREATE INDEX idx_cost_optimizations_status ON cost_optimizations(implementation_status);
CREATE INDEX idx_cost_optimizations_savings ON cost_optimizations(savings_monthly DESC);

COMMIT;
