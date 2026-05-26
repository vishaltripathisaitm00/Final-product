
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "btree_gin";


CREATE TYPE user_role AS ENUM ('owner','admin','operator','viewer','auditor','readonly');
CREATE TYPE user_status AS ENUM ('active','inactive','suspended','pending','locked');
CREATE TYPE mfa_method AS ENUM ('totp','sms','email','webauthn');
CREATE TYPE auth_method AS ENUM ('token','username_password','kubeconfig','service_account',
                                   'oidc','saml','ldap','irsa','workload_identity','api_key');

CREATE TYPE platform_type AS ENUM (
  'kubernetes','eks','aks','gke','openshift'
);

CREATE TYPE platform_status AS ENUM ('healthy','degraded','critical','unreachable','unknown','provisioning','maintenance');
CREATE TYPE backup_status AS ENUM ('pending','running','completed','failed','partial','expired','verifying','verified');
CREATE TYPE scan_type AS ENUM ('sast','dast','sca','container','secrets','infra','compliance','cve');
CREATE TYPE severity AS ENUM ('info','low','medium','high','critical');
CREATE TYPE approval_status AS ENUM ('pending','approved','rejected','expired','cancelled','escalated','deferred');
CREATE TYPE approval_layer AS ENUM ('visual','click_hold','type_confirm','mfa','multi_sig');
CREATE TYPE approval_response AS ENUM ('approve','deny','modify','defer');
CREATE TYPE autonomy_tier AS ENUM ('manual','assisted','approval_based','conditional','autonomous');
CREATE TYPE job_status AS ENUM ('queued','running','completed','failed','cancelled','retrying','dead_letter');


CREATE TABLE workspaces (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(255) NOT NULL,
    slug              VARCHAR(100) UNIQUE NOT NULL,
    environment       VARCHAR(50)  NOT NULL DEFAULT 'production',
    plan              VARCHAR(50)  NOT NULL DEFAULT 'starter',
    owner_id          UUID,
    autonomy_tier     autonomy_tier NOT NULL DEFAULT 'approval_based',
    settings          JSONB NOT NULL DEFAULT '{}',
    metadata          JSONB NOT NULL DEFAULT '{}',
    ip_allowlist      INET[] NOT NULL DEFAULT '{}',
    ip_blocklist      INET[] NOT NULL DEFAULT '{}',
    allowed_domains   TEXT[] NOT NULL DEFAULT '{}',
    max_sessions_per_user INT NOT NULL DEFAULT 5,
    session_timeout_mins  INT NOT NULL DEFAULT 480,
    password_min_length    INT NOT NULL DEFAULT 12,
    password_require_upper BOOLEAN NOT NULL DEFAULT TRUE,
    password_require_digit BOOLEAN NOT NULL DEFAULT TRUE,
    password_require_symbol BOOLEAN NOT NULL DEFAULT TRUE,
    password_expiry_days   INT,
    mfa_required      BOOLEAN NOT NULL DEFAULT FALSE,
    allowed_mfa_methods mfa_method[] NOT NULL DEFAULT '{totp}',
    storage_quota_gb  BIGINT NOT NULL DEFAULT 100,
    platform_quota    INT    NOT NULL DEFAULT 10,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id      UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email             VARCHAR(320) NOT NULL,
    username          VARCHAR(64) NOT NULL,
    full_name         VARCHAR(255) NOT NULL,
    password_hash     VARCHAR(255),
    password_changed_at TIMESTAMPTZ,
    role              user_role NOT NULL DEFAULT 'viewer',
    status            user_status NOT NULL DEFAULT 'pending',
    mfa_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_methods       mfa_method[] NOT NULL DEFAULT '{}',
    totp_secret       BYTEA,
    phone_number      VARCHAR(20),
    mfa_backup_codes  TEXT[],
    sso_provider      VARCHAR(50),
    sso_subject       VARCHAR(500),
    avatar_url        VARCHAR(500),
    timezone          VARCHAR(50) DEFAULT 'UTC',
    locale            VARCHAR(10) DEFAULT 'en',
    preferences       JSONB NOT NULL DEFAULT '{}',
    failed_login_count INT NOT NULL DEFAULT 0,
    locked_until      TIMESTAMPTZ,
    last_login_at     TIMESTAMPTZ,
    last_active_at    TIMESTAMPTZ,
    last_login_ip     INET,
    scim_external_id  VARCHAR(500),
    scim_groups       JSONB NOT NULL DEFAULT '[]',
    metadata          JSONB NOT NULL DEFAULT '{}',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(email, workspace_id),
    UNIQUE(username, workspace_id)
);

CREATE TABLE sessions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    token_hash     VARCHAR(255) UNIQUE NOT NULL,
    ip_address     INET,
    user_agent     TEXT,
    device_info    JSONB,
    expires_at     TIMESTAMPTZ NOT NULL,
    revoked_at     TIMESTAMPTZ,
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE refresh_tokens (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token          VARCHAR(512) UNIQUE NOT NULL,
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    session_id     UUID REFERENCES sessions(id) ON DELETE CASCADE,
    expires_at     TIMESTAMPTZ NOT NULL,
    revoked_at     TIMESTAMPTZ,
    ip_address     INET,
    user_agent     TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE sso_providers (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    type           VARCHAR(20) NOT NULL,
    name           VARCHAR(100) NOT NULL,
    issuer_url     VARCHAR(500),
    client_id      VARCHAR(500),
    client_secret  BYTEA,
    scopes         TEXT[],
    idp_metadata_url VARCHAR(500),
    sp_entity_id   VARCHAR(500),
    ldap_url       VARCHAR(500),
    bind_dn        VARCHAR(500),
    bind_password  BYTEA,
    search_base    VARCHAR(500),
    search_filter  VARCHAR(500),
    user_dn_attr   VARCHAR(100) DEFAULT 'uid',
    attribute_map  JSONB NOT NULL DEFAULT '{}',
    role_map       JSONB NOT NULL DEFAULT '{}',
    enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(workspace_id, type)
);


CREATE TABLE platforms (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name           VARCHAR(255) NOT NULL,
    display_name   VARCHAR(255),
    cluster_name   VARCHAR(255),
    type           platform_type NOT NULL,
    environment    VARCHAR(50),
    status         platform_status NOT NULL DEFAULT 'unknown',
    api_endpoint   VARCHAR(1000),
    auth_method    auth_method NOT NULL DEFAULT 'token',
    credentials    BYTEA,
    kubeconfig     BYTEA,
    version        VARCHAR(100),
    region         VARCHAR(100),
    provider_region VARCHAR(100),
    tags           TEXT[] NOT NULL DEFAULT '{}',
    labels         JSONB NOT NULL DEFAULT '{}',
    settings       JSONB NOT NULL DEFAULT '{}',
    last_seen_at   TIMESTAMPTZ,
    last_scan_at   TIMESTAMPTZ,
    health_score   FLOAT,
    node_count     INTEGER DEFAULT 0,
    pod_count      INTEGER DEFAULT 0,
    namespace_count INTEGER DEFAULT 0,
    cpu_usage      FLOAT,
    memory_usage   FLOAT,
    disk_usage     FLOAT,
    sla_target_percent FLOAT NOT NULL DEFAULT 99.9,
    current_uptime_percent FLOAT,
    sla_breached   BOOLEAN NOT NULL DEFAULT FALSE,
    read_only      BOOLEAN NOT NULL DEFAULT TRUE,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(name, workspace_id)
);


CREATE TABLE nodes (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id       UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    name              VARCHAR(255) NOT NULL,
    role              VARCHAR(50),
    instance_type     VARCHAR(100),
    status            VARCHAR(50),
    os_image          VARCHAR(255),
    kernel_version    VARCHAR(100),
    container_runtime VARCHAR(100),
    architecture      VARCHAR(20),
    cpu_capacity      VARCHAR(50),
    memory_capacity   VARCHAR(50),
    disk_capacity     VARCHAR(50),
    cpu_usage         FLOAT,
    memory_usage      FLOAT,
    disk_usage        FLOAT,
    pod_count         INTEGER,
    max_pod_count     INTEGER,
    conditions        JSONB NOT NULL DEFAULT '[]',
    labels            JSONB NOT NULL DEFAULT '{}',
    annotations       JSONB NOT NULL DEFAULT '{}',
    taints            JSONB NOT NULL DEFAULT '[]',
    addresses         JSONB NOT NULL DEFAULT '[]',
    last_seen_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE workloads (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    namespace      VARCHAR(255) NOT NULL,
    name           VARCHAR(255) NOT NULL,
    kind           VARCHAR(50) NOT NULL,
    replicas       INTEGER,
    ready_replicas INTEGER,
    available_replicas INTEGER,
    updated_replicas INTEGER,
    status         VARCHAR(50),
    images         TEXT[] NOT NULL DEFAULT '{}',
    restart_count  INTEGER NOT NULL DEFAULT 0,
    labels         JSONB NOT NULL DEFAULT '{}',
    annotations    JSONB NOT NULL DEFAULT '{}',
    resource_limits JSONB,
    resource_requests JSONB,
    conditions     JSONB NOT NULL DEFAULT '[]',
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, namespace, name, kind)
);


CREATE TABLE rollback_revisions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workload_id    UUID REFERENCES workloads(id) ON DELETE CASCADE,
    namespace      VARCHAR(255) NOT NULL,
    workload_name  VARCHAR(255) NOT NULL,
    workload_kind  VARCHAR(50) NOT NULL,
    revision       INTEGER NOT NULL,
    change_cause   TEXT,
    changed_by     VARCHAR(255),
    manifest       TEXT NOT NULL,
    diff_from_prev JSONB,
    applied_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE backup_schedules (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id        UUID REFERENCES platforms(id) ON DELETE CASCADE,
    name               VARCHAR(255) NOT NULL,
    cron_expression    VARCHAR(100) NOT NULL,
    retention_days     INTEGER NOT NULL DEFAULT 30,
    retention_count    INTEGER NOT NULL DEFAULT 30,
    backup_etcd              BOOLEAN NOT NULL DEFAULT TRUE,
    backup_workloads         BOOLEAN NOT NULL DEFAULT TRUE,
    backup_configmaps        BOOLEAN NOT NULL DEFAULT TRUE,
    backup_secrets           BOOLEAN NOT NULL DEFAULT TRUE,
    backup_rbac              BOOLEAN NOT NULL DEFAULT TRUE,
    backup_network_policies  BOOLEAN NOT NULL DEFAULT TRUE,
    backup_persistent_volumes BOOLEAN NOT NULL DEFAULT FALSE,
    backup_namespaces   TEXT[],
    backup_exclude_ns   TEXT[] NOT NULL DEFAULT '{"kube-system","kube-public"}',
    storage_target      VARCHAR(1000) NOT NULL,
    compression         VARCHAR(20) NOT NULL DEFAULT 'gzip',
    encryption          BOOLEAN NOT NULL DEFAULT TRUE,
    encryption_key_id   VARCHAR(100),
    enabled             BOOLEAN NOT NULL DEFAULT TRUE,
    last_run_at         TIMESTAMPTZ,
    next_run_at         TIMESTAMPTZ,
    last_status         backup_status,
    created_by          UUID REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE backups (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id        UUID REFERENCES platforms(id) ON DELETE SET NULL,
    schedule_id        UUID REFERENCES backup_schedules(id) ON DELETE SET NULL,
    name               VARCHAR(255) NOT NULL,
    type               VARCHAR(20) NOT NULL DEFAULT 'manual',
    status             backup_status NOT NULL DEFAULT 'pending',
    backup_etcd              BOOLEAN NOT NULL DEFAULT FALSE,
    backup_workloads         BOOLEAN NOT NULL DEFAULT FALSE,
    backup_configmaps        BOOLEAN NOT NULL DEFAULT FALSE,
    backup_secrets           BOOLEAN NOT NULL DEFAULT FALSE,
    backup_rbac              BOOLEAN NOT NULL DEFAULT FALSE,
    backup_network_policies  BOOLEAN NOT NULL DEFAULT FALSE,
    backup_persistent_volumes BOOLEAN NOT NULL DEFAULT FALSE,
    namespaces         TEXT[] NOT NULL DEFAULT '{}',
    size_bytes         BIGINT,
    object_count       INTEGER,
    storage_path       VARCHAR(1000),
    checksum           VARCHAR(128),
    encryption_key_id  VARCHAR(100),
    progress_percent   INTEGER NOT NULL DEFAULT 0,
    current_phase      VARCHAR(100),
    error_message      TEXT,
    started_at         TIMESTAMPTZ,
    completed_at       TIMESTAMPTZ,
    expires_at         TIMESTAMPTZ,
    created_by         UUID REFERENCES users(id),
    idempotency_key    VARCHAR(255) UNIQUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE restore_operations (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    backup_id          UUID NOT NULL REFERENCES backups(id),
    platform_id        UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    status             job_status NOT NULL DEFAULT 'queued',
    target_namespace   VARCHAR(255),
    restore_namespaces TEXT[],
    resource_filter    TEXT[],
    dry_run            BOOLEAN NOT NULL DEFAULT FALSE,
    progress_percent   INTEGER NOT NULL DEFAULT 0,
    error_message      TEXT,
    approval_id        UUID,
    started_at         TIMESTAMPTZ,
    completed_at       TIMESTAMPTZ,
    created_by         UUID REFERENCES users(id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE security_scans (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id    UUID REFERENCES platforms(id) ON DELETE CASCADE,
    type           scan_type NOT NULL,
    status         job_status NOT NULL DEFAULT 'queued',
    score          FLOAT,
    critical_count INTEGER NOT NULL DEFAULT 0,
    high_count     INTEGER NOT NULL DEFAULT 0,
    medium_count   INTEGER NOT NULL DEFAULT 0,
    low_count      INTEGER NOT NULL DEFAULT 0,
    info_count     INTEGER NOT NULL DEFAULT 0,
    scanner_name   VARCHAR(100),
    scanner_version VARCHAR(50),
    started_at     TIMESTAMPTZ,
    completed_at   TIMESTAMPTZ,
    created_by     UUID REFERENCES users(id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vulnerabilities (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id            UUID NOT NULL REFERENCES security_scans(id) ON DELETE CASCADE,
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    cve_id             VARCHAR(30),
    nvd_score          FLOAT,
    rhsa_id            VARCHAR(30),
    github_advisory_id VARCHAR(50),
    title              VARCHAR(500) NOT NULL,
    description        TEXT,
    severity           severity NOT NULL,
    cvss_score         FLOAT,
    cvss_vector        VARCHAR(200),
    affected_resource  VARCHAR(500),
    affected_version   VARCHAR(100),
    fixed_version      VARCHAR(100),
    fix_available      BOOLEAN NOT NULL DEFAULT FALSE,
    fix_command        TEXT,
    references         TEXT[] NOT NULL DEFAULT '{}',
    cwe_ids            TEXT[] NOT NULL DEFAULT '{}',
    status             VARCHAR(50) NOT NULL DEFAULT 'open',
    suppressed_at      TIMESTAMPTZ,
    suppressed_by      UUID REFERENCES users(id),
    suppression_reason TEXT,
    suppression_expires TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE compliance_results (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    framework      VARCHAR(50) NOT NULL,
    version        VARCHAR(20),
    total_checks   INTEGER NOT NULL,
    passed_checks  INTEGER NOT NULL,
    failed_checks  INTEGER NOT NULL,
    skipped_checks INTEGER NOT NULL,
    score          FLOAT NOT NULL,
    findings       JSONB NOT NULL DEFAULT '[]',
    scanned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE predictions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id     UUID REFERENCES platforms(id) ON DELETE CASCADE,
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    severity        severity NOT NULL,
    confidence      FLOAT NOT NULL,
    eta_seconds     INTEGER,
    business_impact_score FLOAT,
    affected_services TEXT[],
    root_cause      TEXT,
    auto_heal       BOOLEAN NOT NULL DEFAULT FALSE,
    auto_heal_plan  JSONB,
    model_name      VARCHAR(100),
    model_version   VARCHAR(50),
    features        JSONB NOT NULL DEFAULT '{}',
    status          VARCHAR(50) NOT NULL DEFAULT 'active',
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ
);


CREATE TABLE sla_records (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    date           DATE NOT NULL,
    total_minutes  INTEGER NOT NULL DEFAULT 1440,
    uptime_minutes INTEGER NOT NULL DEFAULT 1440,
    downtime_events JSONB NOT NULL DEFAULT '[]',
    uptime_percent FLOAT NOT NULL,
    sla_target     FLOAT NOT NULL,
    sla_met        BOOLEAN NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, date)
);

CREATE TABLE cost_records (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    namespace      VARCHAR(255),
    team_label     VARCHAR(100),
    service_label  VARCHAR(100),
    month          DATE NOT NULL,
    cpu_cost_usd   FLOAT NOT NULL DEFAULT 0,
    memory_cost_usd FLOAT NOT NULL DEFAULT 0,
    storage_cost_usd FLOAT NOT NULL DEFAULT 0,
    network_cost_usd FLOAT NOT NULL DEFAULT 0,
    total_cost_usd FLOAT NOT NULL DEFAULT 0,
    currency       VARCHAR(3) NOT NULL DEFAULT 'USD',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, namespace, team_label, month)
);


CREATE INDEX idx_users_workspace          ON users(workspace_id);
CREATE INDEX idx_users_email              ON users(email);
CREATE INDEX idx_users_scim              ON users(scim_external_id) WHERE scim_external_id IS NOT NULL;
CREATE INDEX idx_sessions_user           ON sessions(user_id);
CREATE INDEX idx_sessions_expires        ON sessions(expires_at);
CREATE INDEX idx_platforms_workspace     ON platforms(workspace_id);
CREATE INDEX idx_platforms_status        ON platforms(status);
CREATE INDEX idx_platforms_type          ON platforms(type);
CREATE INDEX idx_nodes_platform          ON nodes(platform_id);
CREATE INDEX idx_workloads_platform      ON workloads(platform_id);
CREATE INDEX idx_workloads_namespace     ON workloads(namespace);
CREATE INDEX idx_revisions_workload      ON rollback_revisions(workload_id);
CREATE INDEX idx_backups_workspace       ON backups(workspace_id);
CREATE INDEX idx_backups_platform        ON backups(platform_id);
CREATE INDEX idx_backups_status          ON backups(status);
CREATE INDEX idx_backups_expires         ON backups(expires_at);
CREATE INDEX idx_scans_platform          ON security_scans(platform_id);
CREATE INDEX idx_vulns_scan              ON vulnerabilities(scan_id);
CREATE INDEX idx_vulns_severity          ON vulnerabilities(severity);
CREATE INDEX idx_vulns_cve               ON vulnerabilities(cve_id) WHERE cve_id IS NOT NULL;
CREATE INDEX idx_predictions_workspace   ON predictions(workspace_id);
CREATE INDEX idx_predictions_platform    ON predictions(platform_id);
CREATE INDEX idx_predictions_status      ON predictions(status);
CREATE INDEX idx_sla_platform_date       ON sla_records(platform_id, date);
CREATE INDEX idx_cost_platform_month     ON cost_records(platform_id, month);

CREATE INDEX idx_platforms_name_trgm     ON platforms USING gin(name gin_trgm_ops);
CREATE INDEX idx_vulns_title_trgm        ON vulnerabilities USING gin(title gin_trgm_ops);
