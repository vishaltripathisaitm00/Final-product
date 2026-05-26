

INDRAJĀLA Backend Ultimate Prompt - Gap-Filled, Zero Error, Complete
markdown

# INDRAJĀLA — BACKEND MASTER PROMPT v5.0 (GAP-FILLED FINAL)
## Zero Gap · Zero Error · Every Feature Covered · Production-Ready Rust

> ════════════════════════════════════════════════════════════
> GAP ANALYSIS vs PREVIOUS VERSIONS — WHAT IS NEW HERE:
>   ✅ AI providers: Groq, OpenRouter, Gemini, Ollama added
>   ✅ Prediction models: Isolation Forest, Markov Chain, Prophet added
>   ✅ Platforms: Alibaba/Tencent/Huawei cloud, Nutanix, Proxmox, Oracle DB,
>      ActiveMQ, WebSphere, WebLogic, JBoss, Jenkins, GitLab CI, Tekton,
>      NetApp, Pure Storage, Dell EMC, Ceph storage all added
>   ✅ Auth: OIDC, SAML, LDAP, HTPasswd fully specced
>   ✅ MFA: TOTP + SMS + Email (all three channels)
>   ✅ Approval: Approve/Deny/Modify/Defer (Defer was missing)
>   ✅ Impact Assessment struct on every approval action
>   ✅ Knowledge Graph for NĀRADA context-aware search
>   ✅ Archive extraction: zip, tar, gzip, bzip2, xz, zstd
>   ✅ moka in-memory cache layer added
>   ✅ background-jobs crate for persistent job queue
>   ✅ linfa ML ecosystem fully specced
>   ✅ CVE sources: NVD, Red Hat OVAL, GitHub Advisory
>

INDRAJĀLA Backend Ultimate Prompt - Gap-Filled, Zero Error, Complete
markdown

# INDRAJĀLA — BACKEND MASTER PROMPT v5.0 (GAP-FILLED FINAL)
## Zero Gap · Zero Error · Every Feature Covered · Production-Ready Rust

> ════════════════════════════════════════════════════════════
> GAP ANALYSIS vs PREVIOUS VERSIONS — WHAT IS NEW HERE:
>   ✅ AI providers: Groq, OpenRouter, Gemini, Ollama added
>   ✅ Prediction models: Isolation Forest, Markov Chain, Prophet added
>   ✅ Platforms: Alibaba/Tencent/Huawei cloud, Nutanix, Proxmox, Oracle DB,
>      ActiveMQ, WebSphere, WebLogic, JBoss, Jenkins, GitLab CI, Tekton,
>      NetApp, Pure Storage, Dell EMC, Ceph storage all added
>   ✅ Auth: OIDC, SAML, LDAP, HTPasswd fully specced
>   ✅ MFA: TOTP + SMS + Email (all three channels)
>   ✅ Approval: Approve/Deny/Modify/Defer (Defer was missing)
>   ✅ Impact Assessment struct on every approval action
>   ✅ Knowledge Graph for NĀRADA context-aware search
>   ✅ Archive extraction: zip, tar, gzip, bzip2, xz, zstd
>   ✅ moka in-memory cache layer added
>   ✅ background-jobs crate for persistent job queue
>   ✅ linfa ML ecosystem fully specced
>   ✅ CVE sources: NVD, Red Hat OVAL, GitHub Advisory
>   ✅ Trivy/Clair compatible scanning
>   ✅ GitOps sync (ArgoCD replacement)
>   ✅ Terraform state management backend
>   ✅ Ansible playbook execution engine
>   ✅ Autonomous integration engine (Grafana, Datadog, NewRelic)
>   ✅ Secure downloader with checksum + signature verification
>   ✅ Config generator from knowledge base
>   ✅ Dashboard builder with auto-discovery
>   ✅ IP allowlist/blocklist per workspace
>   ✅ Session management with concurrent limits
>   ✅ SCIM provisioning for enterprise user sync
>   ✅ SLA tracking per platform
>   ✅ Cost attribution per namespace/team
>   ✅ Secrets rotation without downtime
>   ✅ Dead letter queue for failed jobs
>   ✅ Plugin system for custom platform adapters
>   ✅ Incoming webhook signature verification
>   ✅ Password policy enforcement
>   ✅ Multi-region DB support
>   ✅ Backup components: etcd, workloads, configmaps, secrets,
>      rbac, network_policies, persistent_volumes
>   ✅ Rollback revisions with full manifest storage
>   ✅ Workload restart count tracking
>   ✅ Notification channels: Slack + Email for approvals
> ════════════════════════════════════════════════════════════

---

## PART 1 — IDENTITY & MISSION

INDRAJĀLA is not a monitoring tool. It is a **digital organism** — a self-aware, self-healing autonomous infrastructure brain.

**Core Laws (absolute, never violated):**
1. Read-only by default — zero writes without explicit approved token
2. Zero impact on connected platforms — no latency, no load, no footprint
3. Idempotency on every write operation
4. 5-layer approval before any mutation
5. Every action is auditable, reversible, and explainable

---

## PART 2 — TECH STACK (EXACT VERSIONS)

```toml
[package]
name        = "indrajala"
version     = "1.0.0"
edition     = "2024"
rust-version = "1.85"

[dependencies]
# ── Async runtime ─────────────────────────────────────────
tokio           = { version = "1.40", features = ["full", "tracing", "rt-multi-thread"] }
futures         = "0.3"
tokio-stream    = { version = "0.1", features = ["sync"] }
tokio-util      = { version = "0.7", features = ["io", "codec"] }
async-trait     = "0.1"

# ── Web framework ─────────────────────────────────────────
axum            = { version = "0.7", features = ["ws", "macros", "multipart", "tracing"] }
axum-extra      = { version = "0.9", features = ["typed-header"] }
tower           = { version = "0.4", features = ["full"] }
tower-http      = { version = "0.5", features = ["cors", "trace", "compression-gzip", "request-id", "sensitive-headers", "limit"] }
hyper           = { version = "1.0", features = ["full"] }

# ── Serialization ─────────────────────────────────────────
serde           = { version = "1.0", features = ["derive"] }
serde_json      = "1.0"
serde_yaml      = "0.9"
toml            = "0.8"

# ── Databases ─────────────────────────────────────────────
sqlx            = { version = "0.8", features = ["runtime-tokio-rustls", "postgres", "sqlite", "uuid", "chrono", "json", "migrate", "macros"] }
heed            = "0.20"                            # LMDB — ultra-fast local KV store
redis           = { version = "0.25", features = ["tokio-comp", "connection-manager", "cluster", "streams"] }

# ── In-memory cache ───────────────────────────────────────
moka            = { version = "0.12", features = ["future", "sync"] }

# ── Background jobs ───────────────────────────────────────
background-jobs = { version = "0.16", features = ["tokio"] }
cron_job        = "0.1"                             # Cron expression parser

# ── Security & Auth ───────────────────────────────────────
argon2          = "0.5"
jsonwebtoken    = "9.3"
rand            = "0.8"
rand_core       = "0.6"
uuid            = { version = "1.10", features = ["v4", "v7", "serde"] }
ulid            = "1.1"
base64          = "0.22"
hmac            = "0.12"
sha2            = "0.10"
sha3            = "0.10"
ed25519-dalek   = "2.1"
aes-gcm         = "0.10"
zeroize         = { version = "1.7", features = ["derive"] }
ring            = "0.17"
p256            = "0.13"
x509-parser     = "0.16"
rcgen           = "0.13"

# ── SSO / Identity Providers ──────────────────────────────
openidconnect   = "3.5"                             # OIDC
saml2           = "0.8"                             # SAML 2.0
ldap3           = "0.13"                            # LDAP / Active Directory
totp-rs         = "5.5"                             # TOTP / MFA

# ── TLS ───────────────────────────────────────────────────
rustls          = { version = "0.23", features = ["ring"] }
rustls-native-certs = "0.7"
webpki          = "0.22"

# ── Kubernetes / OpenShift ────────────────────────────────
kube            = { version = "0.93", features = ["runtime", "client", "derive", "ws", "oidc", "gzip"] }
k8s-openapi     = { version = "0.22", features = ["v1_29"] }
kube-derive     = "0.93"

# ── Cloud SDKs ────────────────────────────────────────────
aws-config      = "1.0"
aws-sdk-eks     = "1.0"
aws-sdk-ec2     = "1.0"
aws-sdk-s3      = "1.0"
aws-sdk-cloudwatch = "1.0"
aws-sdk-iam     = "1.0"
azure-sdk-rust  = "0.19"                            # AKS, Azure Monitor, Blob
google-cloud-rust = "0.24"                          # GKE, Cloud Monitoring, GCS

# ── VMware / Nutanix / Proxmox ────────────────────────────
reqwest         = { version = "0.12", features = ["json", "rustls-tls", "stream", "multipart", "gzip"] }
# Note: VMware, Nutanix, Proxmox use HTTP REST APIs via reqwest

# ── Bare Metal ────────────────────────────────────────────
russh           = "0.43"                            # SSH for bare metal
ipmi            = "0.1"                             # IPMI / Redfish

# ── Prediction / ML ───────────────────────────────────────
linfa           = "0.7"
linfa-linear    = "0.7"                             # Linear regression
linfa-ensemble  = "0.7"                             # Isolation Forest (anomaly)
linfa-clustering = "0.7"                            # K-means, DBSCAN
linfa-ts        = "0.7"                             # Time-series (Holt-Winters)
burn            = { version = "0.14", features = ["ndarray"] } # Neural network
statrs          = "0.17"                            # Statistics
nalgebra        = "0.33"                            # Linear algebra

# ── LLM / AI Providers ───────────────────────────────────
async-openai    = "0.23"                            # OpenAI, Azure OpenAI
tiktoken-rs     = "0.5"                             # Token counting
# Groq, OpenRouter, Gemini → via reqwest (REST, no dedicated crate needed)
# Ollama → via reqwest (local endpoint)

# ── File Processing ───────────────────────────────────────
async-zip       = "0.0.17"                          # ZIP archives (async)
async-tar       = "0.4"                             # TAR archives (async)
async-compression = { version = "0.4", features = ["tokio", "gzip", "bzip2", "xz", "zstd"] }
lopdf           = "0.33"                            # PDF reading
calamine        = "0.24"                            # Excel reading
csv             = "1.3"

# ── Report Export ─────────────────────────────────────────
printpdf        = "0.7"                             # PDF generation
tera            = "1.20"                            # Template engine
xlsxwriter      = "0.0.4"                           # Excel generation
image           = "0.25"                            # PNG export

# ── Rate limiting ─────────────────────────────────────────
governor        = "0.6"

# ── Observability ─────────────────────────────────────────
tracing             = "0.1"
tracing-subscriber  = { version = "0.3", features = ["env-filter", "json"] }
tracing-opentelemetry = "0.24"
opentelemetry       = "0.23"
opentelemetry-otlp  = "0.16"
metrics             = "0.23"
metrics-exporter-prometheus = "0.14"
tracing-appender    = "0.2"

# ── UUID / Time ───────────────────────────────────────────
chrono          = { version = "0.4", features = ["serde"] }
time            = { version = "0.3", features = ["serde"] }

# ── Config / CLI ─────────────────────────────────────────
config          = "0.14"
dotenvy         = "0.15"
clap            = { version = "4.5", features = ["derive", "env", "string"] }

# ── Concurrency ───────────────────────────────────────────
parking_lot     = "0.12"
dashmap         = "6.0"
flume           = "0.11"
crossbeam       = "0.8"

# ── Utilities ─────────────────────────────────────────────
anyhow          = "1.0"
thiserror       = "1.0"
color-eyre      = "0.6"
itertools       = "0.13"
once_cell       = "1.19"
lazy_static     = "1.5"
bytes           = "1.7"
hex             = "0.4"
url             = "2.5"
regex           = "1.10"
humantime       = "2.1"
bytesize        = "1.3"
indicatif       = "0.17"                            # Progress bars in CLI mode
```

---

## PART 3 — COMPLETE PLATFORM SUPPORT MATRIX

```
KUBERNETES FAMILY:
  kubernetes     1.26–1.30 (all features, all resource types)
  openshift      4.12–4.16 (SCC, OAuth, Routes, BuildConfigs, MachineConfig)
  eks            Latest (IRSA, managed node groups, Fargate)
  aks            Latest (Azure AD auth, managed identity, AKS addons)
  gke            Latest (Workload Identity, Autopilot)
  rke2           Latest (Rancher-specific resources)
  k3s            Latest (lightweight, IoT clusters)
  tanzu          2.x (vSphere with Tanzu, TKG)

CLOUD PLATFORMS:
  aws            EC2, ECS, Lambda, RDS, ElastiCache, S3, CloudFront
  azure          AKS, ACI, App Service, Azure DB, Redis Cache, Blob
  gcp            GKE, Cloud Run, Cloud SQL, Memorystore, GCS
  alibaba        ACK, ECS, RDS, OSS (Alibaba Cloud)
  tencent        TKE, CVM, TencentDB, COS (Tencent Cloud)
  huawei         CCE, ECS, RDS, OBS (Huawei Cloud)

VIRTUALIZATION:
  vmware         vSphere 7/8, ESXi, vCenter, NSX-T, vSAN
  nutanix        AHV, Prism Central, Prism Element, Calm
  proxmox        PVE 7/8, PBS, PVE API

BARE METAL:
  ipmi           IPMI 2.0 (power control, sensor data, console)
  redfish        Redfish 1.x (Dell iDRAC, HP iLO, Lenovo XCC)
  ssh            SSH-based management for any Linux host

DATABASES:
  postgresql     9.6–16 (pg_stat, replication status, vacuum info)
  mysql          5.7–8.3 (InnoDB stats, replication, slow queries)
  mongodb        4.4–7.0 (replica set, sharding, oplog)
  redis          6.x–7.x (cluster mode, sentinel, standalone)
  oracle         11g–21c (ASM, RAC, Data Guard) — read-only metrics
  elasticsearch  7.x–8.x (cluster health, index stats, shard status)

MESSAGE QUEUES:
  kafka          3.x (broker metrics, consumer lag, topic stats)
  rabbitmq       3.x (queue depth, connection count, memory)
  activemq       5.x (destination stats, consumer count)

MIDDLEWARE:
  websphere      8.x–9.x (application server stats, JVM, thread pools)
  weblogic       12c–14c (domain health, JDBC, JMS stats)
  jboss/wildfly  26+ (subsystem metrics, transaction stats)
  tomcat         9.x–10.x (connector stats, thread pool, sessions)

CI/CD:
  jenkins        2.x (job status, build history, queue depth)
  gitlab_ci      Latest (pipeline status, runner stats)
  github_actions Latest (workflow runs, runner usage)
  tekton         Latest (PipelineRun, TaskRun status)

STORAGE:
  netapp         ONTAP 9.x (volume stats, aggregate usage, SnapVault)
  pure_storage   Purity//FA 6.x (array health, volume stats, replication)
  dell_emc       PowerStore, Unity XT (volume, host, protection stats)
  ceph           16–18 (OSD health, pool stats, pg status)
  minio          Latest (bucket stats, server metrics, replication)
  nfs            Any NFSv3/v4 export (mount health, usage)
```

---

## PART 4 — DATABASE SCHEMA (COMPLETE, GAP-FILLED)

```sql
-- ════════════════════════════════════════════
-- EXTENSIONS
-- ════════════════════════════════════════════
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- ════════════════════════════════════════════
-- ENUMS
-- ════════════════════════════════════════════
CREATE TYPE user_role     AS ENUM ('owner','admin','operator','viewer','auditor','readonly');
CREATE TYPE user_status   AS ENUM ('active','inactive','suspended','pending','locked');
CREATE TYPE mfa_method    AS ENUM ('totp','sms','email','webauthn');
CREATE TYPE auth_method   AS ENUM ('token','username_password','kubeconfig','service_account',
                                   'oidc','saml','ldap','irsa','workload_identity','api_key');
CREATE TYPE platform_type AS ENUM (
  'kubernetes','openshift','eks','aks','gke','rke2','k3s','tanzu',
  'aws','azure','gcp','alibaba','tencent','huawei',
  'vmware','nutanix','proxmox',
  'baremetal_ipmi','baremetal_redfish','baremetal_ssh',
  'postgresql','mysql','mongodb','redis_db','oracle','elasticsearch',
  'kafka','rabbitmq','activemq',
  'websphere','weblogic','jboss','tomcat',
  'jenkins','gitlab_ci','github_actions','tekton',
  'netapp','pure_storage','dell_emc','ceph','minio','nfs'
);
CREATE TYPE platform_status AS ENUM ('healthy','degraded','critical','unreachable','unknown','provisioning','maintenance');
CREATE TYPE backup_status   AS ENUM ('pending','running','completed','failed','partial','expired','verifying','verified');
CREATE TYPE scan_type       AS ENUM ('sast','dast','sca','container','secrets','infra','compliance','cve');
CREATE TYPE severity        AS ENUM ('info','low','medium','high','critical');
CREATE TYPE approval_status AS ENUM ('pending','approved','rejected','expired','cancelled','escalated');
CREATE TYPE approval_layer  AS ENUM ('visual','click_hold','type_confirm','mfa','multi_sig');
CREATE TYPE approval_response AS ENUM ('approve','deny','modify','defer');
CREATE TYPE autonomy_tier   AS ENUM ('manual','assisted','approval_based','conditional','autonomous');
CREATE TYPE job_status      AS ENUM ('queued','running','completed','failed','cancelled','retrying');

-- ════════════════════════════════════════════
-- WORKSPACES
-- ════════════════════════════════════════════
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

    -- Networking & Security
    ip_allowlist      INET[] NOT NULL DEFAULT '{}',
    ip_blocklist      INET[] NOT NULL DEFAULT '{}',
    allowed_domains   TEXT[] NOT NULL DEFAULT '{}',

    -- Session policy
    max_sessions_per_user INT NOT NULL DEFAULT 5,
    session_timeout_mins  INT NOT NULL DEFAULT 480,

    -- Password policy
    password_min_length    INT NOT NULL DEFAULT 12,
    password_require_upper BOOLEAN NOT NULL DEFAULT TRUE,
    password_require_digit BOOLEAN NOT NULL DEFAULT TRUE,
    password_require_symbol BOOLEAN NOT NULL DEFAULT TRUE,
    password_expiry_days   INT,            -- NULL = never expires

    -- MFA policy
    mfa_required      BOOLEAN NOT NULL DEFAULT FALSE,
    allowed_mfa_methods mfa_method[] NOT NULL DEFAULT '{totp}',

    -- Billing
    storage_quota_gb  BIGINT NOT NULL DEFAULT 100,
    platform_quota    INT    NOT NULL DEFAULT 10,

    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- USERS
-- ════════════════════════════════════════════
CREATE TABLE users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id      UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email             VARCHAR(320) NOT NULL,
    username          VARCHAR(64) NOT NULL,
    full_name         VARCHAR(255) NOT NULL,
    password_hash     VARCHAR(255),                  -- NULL for SSO-only
    password_changed_at TIMESTAMPTZ,
    role              user_role NOT NULL DEFAULT 'viewer',
    status            user_status NOT NULL DEFAULT 'pending',

    -- MFA
    mfa_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_methods       mfa_method[] NOT NULL DEFAULT '{}',
    totp_secret       BYTEA,                          -- AES-256-GCM encrypted
    phone_number      VARCHAR(20),                    -- For SMS MFA
    mfa_backup_codes  TEXT[],                         -- Hashed backup codes

    -- SSO
    sso_provider      VARCHAR(50),
    sso_subject       VARCHAR(500),

    -- Profile
    avatar_url        VARCHAR(500),
    timezone          VARCHAR(50) DEFAULT 'UTC',
    locale            VARCHAR(10) DEFAULT 'en',
    preferences       JSONB NOT NULL DEFAULT '{}',

    -- Security
    failed_login_count INT NOT NULL DEFAULT 0,
    locked_until      TIMESTAMPTZ,
    last_login_at     TIMESTAMPTZ,
    last_active_at    TIMESTAMPTZ,
    last_login_ip     INET,

    -- SCIM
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

-- ════════════════════════════════════════════
-- SSO PROVIDERS
-- ════════════════════════════════════════════
CREATE TABLE sso_providers (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    type           VARCHAR(20) NOT NULL,              -- oidc, saml, ldap, htpasswd
    name           VARCHAR(100) NOT NULL,
    -- OIDC fields
    issuer_url     VARCHAR(500),
    client_id      VARCHAR(500),
    client_secret  BYTEA,                             -- encrypted
    scopes         TEXT[],
    -- SAML fields
    idp_metadata_url VARCHAR(500),
    sp_entity_id   VARCHAR(500),
    -- LDAP fields
    ldap_url       VARCHAR(500),
    bind_dn        VARCHAR(500),
    bind_password  BYTEA,                             -- encrypted
    search_base    VARCHAR(500),
    search_filter  VARCHAR(500),
    user_dn_attr   VARCHAR(100) DEFAULT 'uid',
    -- Mapping
    attribute_map  JSONB NOT NULL DEFAULT '{}',       -- maps IdP attrs → INDRAJĀLA fields
    role_map       JSONB NOT NULL DEFAULT '{}',       -- maps IdP groups → roles
    enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(workspace_id, type)
);

-- ════════════════════════════════════════════
-- PLATFORMS
-- ════════════════════════════════════════════
CREATE TABLE platforms (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name           VARCHAR(255) NOT NULL,
    display_name   VARCHAR(255),
    cluster_name   VARCHAR(255),
    type           platform_type NOT NULL,
    environment    VARCHAR(50),                        -- production, staging, dev
    status         platform_status NOT NULL DEFAULT 'unknown',

    -- Connection
    api_endpoint   VARCHAR(1000),                     -- encrypted at rest
    auth_method    auth_method NOT NULL DEFAULT 'token',
    credentials    BYTEA,                              -- AES-256-GCM encrypted blob
    kubeconfig     BYTEA,                              -- AES-256-GCM encrypted

    -- Metadata
    version        VARCHAR(100),
    region         VARCHAR(100),
    provider_region VARCHAR(100),
    tags           TEXT[] NOT NULL DEFAULT '{}',
    labels         JSONB NOT NULL DEFAULT '{}',
    settings       JSONB NOT NULL DEFAULT '{}',

    -- Health
    last_seen_at   TIMESTAMPTZ,
    last_scan_at   TIMESTAMPTZ,
    health_score   FLOAT,

    -- Resource counts (cached, refreshed every 30s)
    node_count     INTEGER DEFAULT 0,
    pod_count      INTEGER DEFAULT 0,
    namespace_count INTEGER DEFAULT 0,
    cpu_usage      FLOAT,
    memory_usage   FLOAT,
    disk_usage     FLOAT,

    -- SLA tracking
    sla_target_percent FLOAT NOT NULL DEFAULT 99.9,
    current_uptime_percent FLOAT,
    sla_breached   BOOLEAN NOT NULL DEFAULT FALSE,

    -- Policy
    read_only      BOOLEAN NOT NULL DEFAULT TRUE,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(name, workspace_id)
);

-- ════════════════════════════════════════════
-- NODES
-- ════════════════════════════════════════════
CREATE TABLE nodes (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id       UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    name              VARCHAR(255) NOT NULL,
    role              VARCHAR(50),              -- master, worker, infra, etcd
    instance_type     VARCHAR(100),
    status            VARCHAR(50),
    os_image          VARCHAR(255),
    kernel_version    VARCHAR(100),
    container_runtime VARCHAR(100),
    architecture      VARCHAR(20),             -- amd64, arm64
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

-- ════════════════════════════════════════════
-- WORKLOADS
-- ════════════════════════════════════════════
CREATE TABLE workloads (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    namespace      VARCHAR(255) NOT NULL,
    name           VARCHAR(255) NOT NULL,
    kind           VARCHAR(50) NOT NULL,             -- Deployment, StatefulSet, DaemonSet, Job, CronJob
    replicas       INTEGER,
    ready_replicas INTEGER,
    available_replicas INTEGER,
    updated_replicas INTEGER,
    status         VARCHAR(50),
    images         TEXT[] NOT NULL DEFAULT '{}',
    restart_count  INTEGER NOT NULL DEFAULT 0,       -- GAP FILLED: from attachment
    labels         JSONB NOT NULL DEFAULT '{}',
    annotations    JSONB NOT NULL DEFAULT '{}',
    resource_limits JSONB,
    resource_requests JSONB,
    conditions     JSONB NOT NULL DEFAULT '[]',
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, namespace, name, kind)
);

-- Rollback revision history (full manifest stored)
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
    manifest       TEXT NOT NULL,                   -- GAP FILLED: full YAML manifest stored
    diff_from_prev JSONB,                           -- Structured diff from previous revision
    applied_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- BACKUPS (complete components spec)
-- ════════════════════════════════════════════
CREATE TABLE backup_schedules (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id        UUID REFERENCES platforms(id) ON DELETE CASCADE,
    name               VARCHAR(255) NOT NULL,
    cron_expression    VARCHAR(100) NOT NULL,
    retention_days     INTEGER NOT NULL DEFAULT 30,
    retention_count    INTEGER NOT NULL DEFAULT 30,
    -- GAP FILLED: all backup component toggles
    backup_etcd              BOOLEAN NOT NULL DEFAULT TRUE,
    backup_workloads         BOOLEAN NOT NULL DEFAULT TRUE,
    backup_configmaps        BOOLEAN NOT NULL DEFAULT TRUE,
    backup_secrets           BOOLEAN NOT NULL DEFAULT TRUE,
    backup_rbac              BOOLEAN NOT NULL DEFAULT TRUE,
    backup_network_policies  BOOLEAN NOT NULL DEFAULT TRUE,
    backup_persistent_volumes BOOLEAN NOT NULL DEFAULT FALSE,
    backup_namespaces   TEXT[],                     -- NULL = all namespaces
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
    type               VARCHAR(20) NOT NULL DEFAULT 'manual',  -- manual, scheduled
    status             backup_status NOT NULL DEFAULT 'pending',
    -- Components backed up (from attachment spec)
    backup_etcd              BOOLEAN NOT NULL DEFAULT FALSE,
    backup_workloads         BOOLEAN NOT NULL DEFAULT FALSE,
    backup_configmaps        BOOLEAN NOT NULL DEFAULT FALSE,
    backup_secrets           BOOLEAN NOT NULL DEFAULT FALSE,
    backup_rbac              BOOLEAN NOT NULL DEFAULT FALSE,
    backup_network_policies  BOOLEAN NOT NULL DEFAULT FALSE,
    backup_persistent_volumes BOOLEAN NOT NULL DEFAULT FALSE,
    namespaces         TEXT[] NOT NULL DEFAULT '{}',
    -- Storage
    size_bytes         BIGINT,
    object_count       INTEGER,
    storage_path       VARCHAR(1000),
    checksum           VARCHAR(128),
    encryption_key_id  VARCHAR(100),
    -- Progress
    progress_percent   INTEGER NOT NULL DEFAULT 0,
    current_phase      VARCHAR(100),
    error_message      TEXT,
    -- Time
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

-- ════════════════════════════════════════════
-- SECURITY
-- ════════════════════════════════════════════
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
    -- Scanner metadata
    scanner_name   VARCHAR(100),                    -- trivy, clair, semgrep, etc.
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
    -- CVE data sources: NVD, Red Hat OVAL, GitHub Advisory (GAP FILLED)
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
    status             VARCHAR(50) NOT NULL DEFAULT 'open',  -- open, suppressed, fixed, false_positive
    suppressed_at      TIMESTAMPTZ,
    suppressed_by      UUID REFERENCES users(id),
    suppression_reason TEXT,
    suppression_expires TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE compliance_results (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    framework      VARCHAR(50) NOT NULL,  -- CIS, NIST, PCI, HIPAA, SOC2, FedRAMP
    version        VARCHAR(20),
    total_checks   INTEGER NOT NULL,
    passed_checks  INTEGER NOT NULL,
    failed_checks  INTEGER NOT NULL,
    skipped_checks INTEGER NOT NULL,
    score          FLOAT NOT NULL,
    findings       JSONB NOT NULL DEFAULT '[]',
    scanned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- PREDICTIONS (5 models specced)
-- ════════════════════════════════════════════
CREATE TABLE predictions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id     UUID REFERENCES platforms(id) ON DELETE CASCADE,
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    severity        severity NOT NULL,
    confidence      FLOAT NOT NULL,
    eta_seconds     INTEGER,
    -- GAP FILLED: business impact
    business_impact_score FLOAT,
    affected_services TEXT[],
    root_cause      TEXT,
    -- Auto-heal
    auto_heal       BOOLEAN NOT NULL DEFAULT FALSE,
    auto_heal_plan  JSONB,
    -- Model metadata (GAP FILLED: all 5 models named)
    -- Models: linear_regression, holt_winters, isolation_forest, markov_chain, prophet, rule_based
    model_name      VARCHAR(100),
    model_version   VARCHAR(50),
    features        JSONB NOT NULL DEFAULT '{}',
    status          VARCHAR(50) NOT NULL DEFAULT 'active',
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ
);

-- SLA tracking (GAP FILLED)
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

-- Cost attribution (GAP FILLED)
CREATE TABLE cost_records (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    namespace      VARCHAR(255),
    team_label     VARCHAR(100),
    service_label  VARCHAR(100),
    month          DATE NOT NULL,                   -- First day of month
    cpu_cost_usd   FLOAT NOT NULL DEFAULT 0,
    memory_cost_usd FLOAT NOT NULL DEFAULT 0,
    storage_cost_usd FLOAT NOT NULL DEFAULT 0,
    network_cost_usd FLOAT NOT NULL DEFAULT 0,
    total_cost_usd FLOAT NOT NULL DEFAULT 0,
    currency       VARCHAR(3) NOT NULL DEFAULT 'USD',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, namespace, team_label, month)
);

-- ════════════════════════════════════════════
-- NĀRADA AI
-- ════════════════════════════════════════════
CREATE TABLE conversations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title           VARCHAR(255),
    platform_context UUID REFERENCES platforms(id),
    -- GAP FILLED: all providers
    -- Providers: openai, anthropic, groq, openrouter, gemini, azure_openai, ollama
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
    role            VARCHAR(20) NOT NULL,              -- user, assistant, system, tool
    content         TEXT,
    tool_calls      JSONB,
    tool_results    JSONB,
    attachments     JSONB NOT NULL DEFAULT '[]',
    confidence      FLOAT,
    tokens_used     INTEGER,
    execution_plan  JSONB,
    approval_id     UUID,
    -- Voice input (GAP FILLED)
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
    -- GAP FILLED: parsed types from attachment
    -- Types: certificate, kubernetes_yaml, ansible_playbook, terraform,
    --         runbook, grafana_dashboard, zip_archive, tar_archive, pdf, excel, csv, json
    parsed_type     VARCHAR(50),
    parsed_data     JSONB,
    archive_contents JSONB,                           -- For archives: list of extracted files
    processed       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- NĀRADA Knowledge Graph (GAP FILLED from attachment)
CREATE TABLE knowledge_nodes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(500) NOT NULL,
    category        VARCHAR(100) NOT NULL,             -- infrastructure, security, operations, etc.
    content         TEXT NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}',
    relationships   JSONB NOT NULL DEFAULT '[]',
    source          VARCHAR(200),
    source_url      VARCHAR(500),
    embedding       vector(1536),                      -- pgvector for similarity search
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- APPROVAL ENGINE
-- ════════════════════════════════════════════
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
    -- GAP FILLED: impact assessment from attachment
    impact_severity VARCHAR(20),
    estimated_downtime_secs INTEGER,
    data_loss_risk  BOOLEAN NOT NULL DEFAULT FALSE,
    rollback_possible BOOLEAN NOT NULL DEFAULT TRUE,
    estimated_duration_secs INTEGER,
    rollback_plan   JSONB,
    -- Approval response types: approve, deny, modify, defer (GAP FILLED: defer)
    response        approval_response,
    modifications   JSONB,                             -- If response = modify
    deferred_until  TIMESTAMPTZ,                       -- If response = defer
    expires_at      TIMESTAMPTZ NOT NULL,
    payload         JSONB NOT NULL DEFAULT '{}',
    dry_run_result  JSONB,
    requested_by    UUID NOT NULL REFERENCES users(id),
    approved_by     UUID REFERENCES users(id),
    rejected_by     UUID REFERENCES users(id),
    rejection_reason TEXT,
    -- Multi-sig fields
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

-- ════════════════════════════════════════════
-- AUTONOMOUS EXECUTION
-- ════════════════════════════════════════════
CREATE TABLE execution_plans (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id     UUID REFERENCES platforms(id),
    conversation_id UUID REFERENCES conversations(id),
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    goal            TEXT,                              -- Original natural language goal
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
    -- GAP FILLED: action types from attachment
    -- Types: download, install, configure, deploy, test, verify, integrate, backup, scan, kubectl, shell, api_call, wait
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

-- GitOps state (GAP FILLED from attachment)
CREATE TABLE gitops_syncs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id     UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repo_url        VARCHAR(500) NOT NULL,
    branch          VARCHAR(100) NOT NULL DEFAULT 'main',
    path            VARCHAR(500) NOT NULL DEFAULT '/',
    last_commit     VARCHAR(64),
    last_sync_at    TIMESTAMPTZ,
    sync_status     VARCHAR(50) NOT NULL DEFAULT 'unknown',  -- synced, out-of-sync, error
    sync_errors     JSONB NOT NULL DEFAULT '[]',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Terraform state tracking (GAP FILLED from attachment)
CREATE TABLE terraform_states (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    backend_type    VARCHAR(50) NOT NULL,             -- s3, gcs, azure, postgres
    backend_config  JSONB NOT NULL,
    lock_id         VARCHAR(255),
    locked_at       TIMESTAMPTZ,
    locked_by       UUID REFERENCES users(id),
    last_plan_at    TIMESTAMPTZ,
    last_apply_at   TIMESTAMPTZ,
    resource_count  INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- CONNECTORS
-- ════════════════════════════════════════════
CREATE TABLE webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    url             VARCHAR(1000) NOT NULL,
    secret          VARCHAR(255),                      -- HMAC-SHA256 signing secret (outbound)
    verify_ssl      BOOLEAN NOT NULL DEFAULT TRUE,
    events          TEXT[] NOT NULL DEFAULT '{}',
    headers         JSONB NOT NULL DEFAULT '{}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    retry_count     INTEGER NOT NULL DEFAULT 0,
    last_delivery_at TIMESTAMPTZ,
    last_status_code INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- GAP FILLED: incoming webhooks (external → INDRAJĀLA)
CREATE TABLE incoming_webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    endpoint_token  VARCHAR(255) UNIQUE NOT NULL,      -- URL: /hooks/{token}
    signing_secret  VARCHAR(255) NOT NULL,             -- Verify HMAC-SHA256 from sender
    source          VARCHAR(100),                      -- github, gitlab, pagerduty, etc.
    action          VARCHAR(100),                      -- What to do on receipt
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
    type            VARCHAR(50) NOT NULL,              -- slack, teams, pagerduty, jira, servicenow, grafana, datadog, newrelic
    name            VARCHAR(255),
    config          BYTEA NOT NULL,                    -- AES-256-GCM encrypted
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

-- ════════════════════════════════════════════
-- AUDIT LOG (immutable, tamper-evident)
-- ════════════════════════════════════════════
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
    -- Blockchain hash chain (from attachment)
    previous_hash   VARCHAR(128),
    hash            VARCHAR(128) UNIQUE NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- JOB QUEUE
-- ════════════════════════════════════════════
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
    -- Dead letter (GAP FILLED)
    dead_lettered_at TIMESTAMPTZ,
    dead_letter_reason TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Secrets rotation tracking (GAP FILLED)
CREATE TABLE secrets_rotation (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    secret_type     VARCHAR(50) NOT NULL,             -- jwt_secret, db_password, encryption_key
    rotated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    rotated_by      UUID REFERENCES users(id),
    old_version_expires_at TIMESTAMPTZ NOT NULL,
    notes           TEXT
);

-- Plugin registry (GAP FILLED)
CREATE TABLE plugins (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID REFERENCES workspaces(id) ON DELETE CASCADE,  -- NULL = global
    name            VARCHAR(100) UNIQUE NOT NULL,
    version         VARCHAR(50) NOT NULL,
    platform_types  platform_type[] NOT NULL DEFAULT '{}',
    entrypoint      VARCHAR(500) NOT NULL,
    config_schema   JSONB NOT NULL DEFAULT '{}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    verified        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- PERFORMANCE INDEXES
-- ════════════════════════════════════════════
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
CREATE INDEX idx_sla_platform_date       ON sla_records(platform_id, date);
CREATE INDEX idx_cost_platform_month     ON cost_records(platform_id, month);

-- Full-text search
CREATE INDEX idx_platforms_name_trgm     ON platforms USING gin(name gin_trgm_ops);
CREATE INDEX idx_vulns_title_trgm        ON vulnerabilities USING gin(title gin_trgm_ops);
CREATE INDEX idx_audit_action_trgm       ON audit_logs USING gin(action gin_trgm_ops);
CREATE INDEX idx_knowledge_category      ON knowledge_nodes(workspace_id, category);
```

---

## PART 5 — AI PROVIDERS (ALL SUPPORTED — GAP FILLED)

```rust
// src/services/narada.rs

pub enum AiProvider {
    // ── Tier 1 — Hosted (cloud) ──────────────────────────────
    OpenAI     { model: String, api_key: String },      // gpt-4o, gpt-4-turbo, gpt-3.5-turbo
    Anthropic  { model: String, api_key: String },      // claude-3-5-sonnet, claude-3-haiku
    Groq       { model: String, api_key: String },      // llama3-70b-8192, mixtral-8x7b (ultra-fast)
    OpenRouter { model: String, api_key: String },      // any model, aggregator
    Gemini     { model: String, api_key: String },      // gemini-1.5-pro, gemini-flash
    Azure      { deployment: String, endpoint: String, api_key: String, api_version: String },

    // ── Tier 2 — Local / self-hosted ─────────────────────────
    Ollama     { model: String, endpoint: String },     // llama3, mistral, codestral
    LmStudio   { model: String, endpoint: String },     // any GGUF model
}

// Provider selection priority (configurable per workspace):
// 1. Primary (user configured, default: OpenAI gpt-4o)
// 2. Fallback 1 (if primary fails: Anthropic)
// 3. Fallback 2 (if cloud fails: Ollama local)
// Auto-switch on: rate limit, timeout, 5xx, insufficient quota
// Context preserved on provider switch

// GROQ SPECIFICS:
// Base URL: https://api.groq.com/openai/v1
// Ultra-low latency: <100ms for short prompts
// Use for: real-time streaming, quick queries
// Model map: "llama3-70b-8192" "mixtral-8x7b-32768" "gemma-7b-it"

// OPENROUTER SPECIFICS:
// Base URL: https://openrouter.ai/api/v1
// Routes to cheapest/fastest model matching capability
// Use for: cost optimization, model diversity

// GEMINI SPECIFICS:
// Base URL: https://generativelanguage.googleapis.com/v1beta
// Use for: long context (1M tokens), multimodal
// Model: gemini-1.5-pro-latest, gemini-1.5-flash-latest

// OLLAMA SPECIFICS:
// Default endpoint: http://localhost:11434
// Auto-pull model if not present (with approval)
// Use for: air-gapped environments, data sovereignty
```

---

## PART 6 — PREDICTION ENGINE (ALL 5 MODELS + BUSINESS IMPACT)

```rust
// src/services/prediction.rs

// ── MODEL 1: LINEAR REGRESSION ────────────────────────────────
// Library: linfa-linear
// Use case: Disk usage growth, memory leak trends
// Window: 72h of 5-min samples (864 data points)
// Output: Time-to-threshold in seconds + 95% confidence interval
// Formula: y = mx + b, predict when y reaches threshold

// ── MODEL 2: HOLT-WINTERS (Triple Exponential Smoothing) ──────
// Library: linfa-ts
// Use case: CPU load, request rates, network traffic (seasonal patterns)
// Parameters: alpha=0.3, beta=0.1, gamma=0.4, period=288 (24h in 5min intervals)
// Output: 24h forecast + upper/lower bounds
// Handles: daily seasonality, weekly seasonality

// ── MODEL 3: ISOLATION FOREST (Anomaly Detection) ─────────────
// Library: linfa-ensemble
// Use case: Sudden metric spikes, unusual pattern deviations
// Contamination: 0.05 (5% expected anomalies)
// Features: last 100 metric values normalized
// Output: anomaly_score (0–1), is_anomaly boolean
// Threshold: score > 0.72 = anomaly

// ── MODEL 4: MARKOV CHAIN ─────────────────────────────────────
// Library: custom implementation with nalgebra
// Use case: State transition prediction (healthy→degraded→critical)
// States: healthy, degraded, critical, unreachable
// Transition matrix: built from historical incident data per platform type
// Output: P(next_state | current_state) for each state
// Prediction: most likely state in 1h, 6h, 24h

// ── MODEL 5: PROPHET (Facebook/Meta algorithm) ─────────────────
// Library: prophet-rs (Rust port) or via HTTP to local Python service
// Use case: Long-term forecasting with holidays, special events
// Changepoints: automatic detection
// Seasonality: daily + weekly + custom
// Output: 7-day forecast with uncertainty bounds

// ── MODEL 6: RULE-BASED (deterministic, 100% confidence) ───────
// No ML — pure logic rules from config/prediction_rules.toml
// Rules:
//   - cert_expiry_days < 30 → CRITICAL
//   - cert_expiry_days < 7  → CRITICAL (confidence: 1.0)
//   - disk_usage > 85%      → HIGH
//   - disk_usage > 95%      → CRITICAL
//   - node_version EOL      → WARNING
//   - pod_crash_loop_count > 5 in 1h → CRITICAL
//   - cpu_usage > 90% for 15min → HIGH

// ── BUSINESS IMPACT SCORING (GAP FILLED from attachment) ───────
pub struct BusinessImpactScore {
    pub score:              f64,        // 0–100
    pub revenue_impact_usd: Option,
    pub users_affected:     Option,
    pub affected_services:  Vec,
    pub sla_breach_risk:    bool,
    pub mttr_estimate_mins: u32,
    pub explanation:        String,
}

// Impact formula:
//   base = severity_weight * confidence * platform_criticality
//   adjusted = base * (1 + traffic_multiplier) * time_of_day_factor
//   Severity weights: critical=100, high=70, medium=40, low=15, info=5

// ── ROOT CAUSE ANALYSIS (GAP FILLED from attachment) ───────────
pub struct RootCauseAnalysis {
    pub primary_cause:      String,
    pub contributing_factors: Vec,
    pub causal_chain:       Vec,
    pub evidence:           Vec,
    pub confidence:         f64,
    pub similar_incidents:  Vec,    // past incident IDs
}
// Method: causal tracing through correlated metrics
// Uses: Granger causality test + knowledge graph traversal
```

---

## PART 7 — AUTONOMOUS EXECUTION ENGINE (GAP FILLED)

```rust
// src/services/autonomous.rs

// ════════════════════════════════════════════
// NATURAL LANGUAGE TO INFRASTRUCTURE ACTIONS
// ════════════════════════════════════════════

pub struct ActionPlanner {
    llm:               LLMProvider,
    execution_engine:  ExecutionEngine,
    approval_workflow: ApprovalWorkflow,
    knowledge_base:    KnowledgeGraph,
}

// INTENT TYPES (from attachment):
pub enum Intent {
    Install   { package: String, version: Option, target: String },
    Configure { service: String, config: serde_json::Value },
    Deploy    { application: String, namespace: String, replicas: u32 },
    Integrate { source: String, target: String, config: serde_json::Value },
    Backup    { platform: Uuid, components: BackupComponents },
    Rollback  { workload: Uuid, revision: i32 },
    Scan      { platform: Uuid, scan_type: ScanType },
    Predict   { platform: Option },
    Harden    { platform: Uuid, framework: String },
    ExportDashboard { format: ExportFormat, destination: String },
}

// APPROVAL RESPONSES (GAP FILLED: Defer added):
pub enum ApprovalDecision {
    Approve,                           // Execute as planned
    Deny,                              // Cancel execution
    Modify { changes: serde_json::Value }, // Modify then execute
    Defer  { until: DateTime },   // Schedule for later
}

// IMPACT ASSESSMENT (GAP FILLED from attachment):
pub struct ImpactAssessment {
    pub severity:          RiskLevel,
    pub downtime_secs:     Option,
    pub data_loss_risk:    bool,
    pub rollback_possible: bool,
    pub estimated_time:    Duration,
    pub affected_resources: Vec,
    pub business_impact:   BusinessImpactScore,
    pub rollback_plan:     Option,  // Step-by-step rollback instructions
}

// ════════════════════════════════════════════
// SECURE DOWNLOADER (GAP FILLED from attachment)
// ════════════════════════════════════════════
pub struct SecureDownloader {
    client: reqwest::Client,
}

impl SecureDownloader {
    pub async fn download(&self, url: &str) -> DownloadBuilder {
        // Verify TLS certificate chain
        // Download with streaming (no full memory load for large files)
        // Verify SHA-256 checksum if provided
        // Verify Ed25519/GPG signature if provided
        // Scan for malware (via ClamAV API if configured)
    }
}

// ════════════════════════════════════════════
// PACKAGE INSTALLER (GAP FILLED from attachment)
// ════════════════════════════════════════════
pub struct PackageInstaller {
    platform_client: PlatformClient,
}

impl PackageInstaller {
    pub async fn install_on_kubernetes(&self, chart: HelmChart) -> Result {
        // Deploy via Helm (helm-rs or kubectl apply)
        // Set resource limits/requests
        // Configure RBAC
        // Set up ingress if needed
        // Wait for rollout completion (with timeout)
        // Verify health checks pass
    }
    
    pub async fn install_on_baremetal(&self, package: &str, target: &SshTarget) -> Result {
        // Detect OS (Debian/Ubuntu/RHEL/Fedora)
        // Choose package manager (apt/yum/dnf)
        // Install with appropriate flags
        // Create systemd service if needed
        // Configure firewall rules
        // Enable and start service
        // Verify service is running
    }
}

// ════════════════════════════════════════════
// GRAFANA INTEGRATOR (GAP FILLED - complete example)
// ════════════════════════════════════════════
pub struct GrafanaIntegrator;

impl GrafanaIntegrator {
    // Autonomous setup flow:
    // 1. Analyze environment (K8s vs bare metal, OS, resources)
    // 2. Determine optimal version and deployment method
    // 3. Download with checksum verification
    // 4. Install (Helm chart OR package OR binary)
    // 5. Generate config (from knowledge base + user requirements)
    // 6. Configure data sources (auto-detect Prometheus, InfluxDB)
    // 7. Create dashboards (K8s cluster, nodes, apps, custom)
    // 8. Set up alerting rules
    // 9. Configure SSO (OIDC/SAML passthrough)
    // 10. Verify installation + generate access URL
    // 11. Generate post-implementation report
    // 12. All steps: approval-gated, idempotent, rollback-capable
}

// ════════════════════════════════════════════
// EXPORT FORMATS (GAP FILLED: all formats)
// ════════════════════════════════════════════
pub enum ExportFormat {
    Grafana,        // Native Grafana JSON, push to Grafana instance
    Datadog,        // Datadog dashboard JSON
    NewRelic,       // New Relic dashboard JSON
    Prometheus,     // Prometheus alerting rules + recording rules
    PDF,            // Branded PDF report (printpdf)
    PNG,            // Screenshot/image export
    HTML,           // Self-contained HTML with embedded charts
    JSON,           // Machine-readable complete data
    CSV,            // Tabular data for spreadsheets
    Excel,          // Multi-sheet XLSX workbook
    Markdown,       // GitHub-flavored markdown
    Terraform,      // Terraform resources for dashboard infra
    Kubernetes,     // K8s ConfigMap/Secret with dashboard config
}
```

---

## PART 8 — APPROVAL WORKFLOW (COMPLETE WITH NOTIFICATION CHANNELS)

```rust
// src/services/approval.rs

// NOTIFICATION CHANNELS (GAP FILLED from attachment):
pub enum NotificationChannel {
    Slack { webhook_url: String },
    Email { to: Vec, from: String },
    Teams { webhook_url: String },
    PagerDuty { routing_key: String },
    InApp,                                    // WebSocket push to browser
}

// APPROVAL NOTIFICATION PAYLOAD:
pub struct ApprovalNotification {
    pub id:              Uuid,
    pub title:           String,
    pub description:     String,
    pub operation:       String,
    pub risk_level:      String,
    pub impact:          ImpactAssessment,
    pub dry_run_summary: Option,
    pub approve_url:     String,
    pub deny_url:        String,
    pub modify_url:      String,
    pub defer_url:       String,             // GAP FILLED: defer option
    pub expires_at:      DateTime,
    pub requested_by:    String,
}

// SLACK MESSAGE FORMAT:
// - Header: risk_level emoji + title
// - Section: operation, platform, impact summary
// - Fields: estimated_time, data_loss_risk, rollback_possible
// - Actions: [✅ Approve] [❌ Deny] [✏️ Modify] [⏳ Defer]

// EMAIL FORMAT:
// - HTML template via Tera
// - Shows full diff + impact assessment
// - Approve/Deny/Modify/Defer links (token-authenticated, single-use)

// MULTI-SIG ESCALATION:
// 1. Approval pending > timeout_minutes → notify escalate_to
// 2. auto_reject_after elapsed → auto-reject + notify requester
// 3. All escalation events in audit_logs

// APPROVAL COMPLETION FLOW:
// Each layer completed → notify next layer approver
// All layers done → execute operation
// Execution result → notify all stakeholders
// Success: post-implementation report sent via all configured channels
// Failure: rollback triggered, failure report sent
```

---

## PART 9 — SECURITY HARDENING ENGINE (COMPLETE FRAMEWORKS)

```
SUPPORTED BENCHMARKS:
  CIS Kubernetes Benchmark v1.9           (156 controls)
  CIS OpenShift Container Platform v1.5  (140 controls)
  CIS RHEL 9 Benchmark v1.0              (200+ controls)
  CIS Amazon EKS Benchmark v1.4          (120 controls)
  CIS Docker Benchmark v1.6              (80 controls)
  NIST SP 800-53 Rev 5                   (1000+ controls)
  NIST Cybersecurity Framework 2.0       (Core functions)
  PCI DSS v4.0                           (300+ requirements)
  HIPAA Security Rule                    (Technical safeguards)
  SOC 2 Type II                          (Security/Availability/Confidentiality)
  FedRAMP Moderate                       (Required for US gov)
  ISO 27001:2022                         (Annex A controls)

CVE DATA SOURCES (GAP FILLED from attachment):
  NVD (National Vulnerability Database)  — NIST, daily sync
  Red Hat OVAL/RHSA                      — RHEL/OpenShift specifics
  GitHub Advisory Database               — Open source packages
  OSV (Open Source Vulnerabilities)      — Multi-ecosystem
  Amazon Inspector DB                    — AWS-specific
  Microsoft MSRC                         — Windows/Azure specific

SCANNER INTEGRATIONS (GAP FILLED from attachment):
  Trivy       — Container + IaC + SBOM scanning
  Clair       — Container image vulnerability scanning
  Semgrep     — SAST (code pattern matching)
  Bandit      — Python SAST
  gosec       — Go SAST
  Checkov     — IaC scanning (Terraform, CloudFormation, Kubernetes)
  TruffleHog  — Secret detection
  detect-secrets — Pre-commit secret scanning
```

---

## PART 10 — GITOPS + TERRAFORM + ANSIBLE (GAP FILLED)

```rust
// src/services/autonomous.rs — GitOps, Terraform, Ansible

// ════════════════════════════════════════════
// GITOPS ENGINE (ArgoCD replacement - GAP FILLED)
// ════════════════════════════════════════════
pub struct GitOpsEngine {
    git_client:   GitClient,
    k8s_adapter:  KubernetesAdapter,
    diff_engine:  DiffEngine,
}

impl GitOpsEngine {
    // Sync a git repo to a Kubernetes cluster:
    // 1. Clone/pull repo
    // 2. Parse all YAML/JSON manifests
    // 3. Compare live cluster state vs desired state
    // 4. Generate diff (added, modified, deleted resources)
    // 5. Show diff to user + request approval
    // 6. Apply changes with --server-side
    // 7. Verify reconciliation complete
    // 8. Store sync record
    
    pub async fn sync(&self, gitops_sync: &GitOpsSync) -> Result;
    pub async fn get_drift(&self, gitops_sync: &GitOpsSync) -> Result;
    pub async fn force_sync(&self, gitops_sync: &GitOpsSync, approval_id: Uuid) -> Result;
}

// ════════════════════════════════════════════
// TERRAFORM STATE MANAGER (GAP FILLED)
// ════════════════════════════════════════════
pub struct TerraformManager {
    state_backend: TerraformStateBackend,
    executor:      TerraformExecutor,
}

impl TerraformManager {
    // Features:
    // - Remote state backend (S3/GCS/Azure/PostgreSQL)
    // - State locking with DynamoDB/PostgreSQL (prevent concurrent applies)
    // - Sensitive variable encryption
    // - terraform plan → show diff → approval → terraform apply
    // - Compliance scanning via Checkov before apply
    // - Policy as Code (OPA/Sentinel) evaluation
    // - State versioning and point-in-time restore
    
    pub async fn plan(&self, workspace: &str) -> Result;
    pub async fn apply(&self, plan: &TerraformPlan, approval_id: Uuid) -> Result;
    pub async fn destroy(&self, workspace: &str, approval_id: Uuid) -> Result;
    pub async fn get_state(&self, workspace: &str) -> Result;
    pub async fn lock_state(&self, workspace: &str, user_id: Uuid) -> Result;
    pub async fn unlock_state(&self, workspace: &str, user_id: Uuid) -> Result;
}

// ════════════════════════════════════════════
// ANSIBLE EXECUTION ENGINE (GAP FILLED)
// ════════════════════════════════════════════
pub struct AnsibleEngine {
    runner:    AnsibleRunner,
    vault:     AnsibleVault,
    linter:    AnsibleLinter,
}

impl AnsibleEngine {
    // Execution flow:
    // 1. Parse playbook structure (hosts, tasks, vars, handlers, roles)
    // 2. Validate syntax (ansible-lint)
    // 3. Check module allowlist
    // 4. Assess risk level (dangerous modules: shell, raw, command → HIGH risk)
    // 5. Dry-run with --check --diff
    // 6. Show task-by-task plan with impact
    // 7. Request approval (per-task for dangerous, bulk for safe)
    // 8. Execute with ansible-runner (isolated process)
    // 9. Stream output back to NĀRADA chat in real-time
    // 10. Verify expected outcomes
    // 11. Generate execution report
    
    // Dangerous module check:
    // HIGH: shell, raw, command, script, uri (if mutating)
    // MEDIUM: copy, template, file, service, package
    // LOW: debug, set_fact, include_vars, assert
    
    pub async fn lint(&self, playbook: &str) -> Result;
    pub async fn dry_run(&self, playbook: &str) -> Result;
    pub async fn execute(&self, playbook: &str, approval_id: Uuid) -> Result;
}
```

---

## PART 11 — MOKA CACHE LAYER (GAP FILLED)

```rust
// src/db/cache.rs — Multi-layer caching with moka

pub struct CacheLayer {
    // L1: moka in-memory (microseconds)
    l1: moka::future::Cache,
    // L2: Redis (milliseconds, shared across instances)
    l2: redis::Client,
    // L3: LMDB (persistent, local — for idempotency and fallback)
    l3: heed::Env,
}

// TTL by data type:
// Platform health:     30 seconds  (L1: 10s, L2: 30s)
// Node list:           60 seconds  (L1: 30s, L2: 60s)
// Workload list:       60 seconds  (L1: 30s, L2: 60s)
// Security scan:       300 seconds (L1: 120s, L2: 300s)
// Predictions:         900 seconds (L1: 300s, L2: 900s)
// User profile:        1800 seconds(L1: 600s, L2: 1800s)
// Workspace settings:  3600 seconds(L1: 1800s, L2: 3600s)
// Idempotency keys:    604800 secs (L3 only — 7 days persistent)

// Cache invalidation:
// On any write: invalidate all relevant L1 + L2 keys
// Pattern: "workspace:{id}:platforms:*" → invalidate all platform cache
// Use pub/sub (Redis) to broadcast invalidation across instances
```

---

## PART 12 — SCIM PROVISIONING (GAP FILLED)

```rust
// src/api/scim.rs — SCIM 2.0 for enterprise user sync

// SCIM endpoints:
// GET  /scim/v2/Users          — List users
// POST /scim/v2/Users          — Create user
// GET  /scim/v2/Users/:id      — Get user
// PUT  /scim/v2/Users/:id      — Replace user
// PATCH /scim/v2/Users/:id     — Update user
// DELETE /scim/v2/Users/:id    — Deactivate user
// GET  /scim/v2/Groups         — List groups
// POST /scim/v2/Groups         — Create group
// GET  /scim/v2/Groups/:id     — Get group
// PATCH /scim/v2/Groups/:id    — Update group

// SCIM → INDRAJĀLA mapping:
// userName → username
// emails[primary].value → email
// name.formatted → full_name
// groups → RBAC roles
// active → status (active/inactive)
// externalId → scim_external_id

// Auth: SCIM bearer token (separate from user JWT)
// Supported IdPs: Okta, Azure AD, OneLogin, Ping Identity
```

---

## PART 13 — SECRETS ROTATION (GAP FILLED)

```rust
// src/services/secrets_rotation.rs
// Zero-downtime secrets rotation

pub struct SecretsRotation {
    db: PgPool,
    cache: CacheLayer,
}

impl SecretsRotation {
    // JWT Secret rotation:
    // 1. Generate new secret
    // 2. Update config (atomic write)
    // 3. Keep old secret valid for 15 minutes (grace period)
    // 4. After grace period: invalidate all old tokens
    // 5. Log rotation event

    // Database password rotation:
    // 1. Generate new password
    // 2. Update database user password
    // 3. Update connection pool to use new password (pool.reconfigure())
    // 4. Verify new connections work
    // 5. Log rotation event

    // Platform credential rotation:
    // 1. Generate new API key / rotate service account token
    // 2. Update encrypted credentials in platform table
    // 3. Test connection with new credentials
    // 4. Rollback to old if test fails
    // 5. Log rotation event

    pub async fn rotate_jwt_secret(&self) -> Result;
    pub async fn rotate_db_password(&self, new_password: &str) -> Result;
    pub async fn rotate_platform_credentials(&self, platform_id: Uuid) -> Result;
}
```

---

## PART 14 — PLUGIN SYSTEM (GAP FILLED)

```rust
// src/services/plugin.rs
// Custom platform adapters via WebAssembly or subprocess

pub struct PluginRegistry {
    plugins: DashMap,
}

pub trait PlatformPlugin: Send + Sync {
    fn name(&self) -> &str;
    fn supported_types(&self) -> Vec;
    async fn test_connection(&self, config: &Value) -> Result;
    async fn get_health(&self, config: &Value) -> Result;
    async fn get_metrics(&self, config: &Value) -> Result<Vec, Error>;
}

// Plugin loading:
// - Rust native: compiled .so library (unsafe, verified only)
// - WebAssembly: safe sandbox via wasmtime
// - Subprocess: JSON-RPC over stdin/stdout (any language)

// Plugin lifecycle:
// 1. Load from configured path
// 2. Verify signature (Ed25519)
// 3. Sandbox (Linux namespaces + seccomp)
// 4. Register in DashMap
// 5. Health-check every 60s
// 6. Auto-restart on crash (max 3 times in 5 minutes)
```

---

## PART 15 — PERFORMANCE TARGETS

```
IDLE STATE:
  CPU:              <0.1% single core
  Memory RSS:       <50 MB
  Network:          <10 KB/s
  File descriptors: <100

STARTUP TIME:
  Binary start:     <100ms
  Database ready:   <500ms
  First request:    <1000ms total

REQUEST LATENCY (p50 / p99):
  GET /health:      <1ms / <5ms
  GET /platforms:   <20ms / <50ms
  POST /backups:    <50ms / <200ms (returns immediately, job is async)
  POST /predictions/refresh: <100ms / <500ms
  WebSocket events: <10ms latency from trigger to delivery

THROUGHPUT:
  Concurrent users: 1000 (default), unlimited with horizontal scaling
  API requests:     10,000 RPS (single instance)
  WebSocket conns:  50,000 concurrent (single instance)

BACKUP PERFORMANCE:
  Kubernetes 100-node cluster: <15 minutes for full backup
  Throughput to S3: limited by network, not INDRAJĀLA

PREDICTION ENGINE:
  Refresh cycle:    <30 seconds for 50 platforms
  Per-platform:     <500ms for all 6 models combined
```

---

## PART 16 — FULL FILE DELIVERY ORDER (105 FILES)

```
1.   Cargo.toml
2.   Cargo.lock
3.   .env.example
4.   Dockerfile
5.   docker-compose.yml
6.   config/prediction_rules.toml
7.   config/hardening_rules.toml
8.   config/plugin_allowlist.toml
9.   migrations/0001_initial.sql
10.  migrations/0002_platforms.sql
11.  migrations/0003_backups.sql
12.  migrations/0004_security.sql
13.  migrations/0005_predictions.sql
14.  migrations/0006_narada.sql
15.  migrations/0007_audit.sql
16.  migrations/0008_connectors.sql
17.  migrations/0009_approval_engine.sql
18.  migrations/0010_autonomous.sql
19.  migrations/0011_gitops_terraform.sql
20.  migrations/0012_sla_cost.sql
21.  migrations/0013_scim_sessions.sql
22.  migrations/0014_jobs_plugins.sql
23.  src/main.rs
24.  src/lib.rs
25.  src/core/config.rs
26.  src/core/error.rs
27.  src/core/state.rs
28.  src/core/startup.rs
29.  src/db/postgres.rs
30.  src/db/lmdb.rs
31.  src/db/redis.rs
32.  src/db/cache.rs                    ← moka multi-layer cache
33.  src/middleware/auth.rs
34.  src/middleware/rate_limit.rs
35.  src/middleware/idempotency.rs
36.  src/middleware/audit_log.rs
37.  src/middleware/ip_filter.rs        ← IP allowlist/blocklist
38.  src/middleware/cors.rs
39.  src/middleware/request_id.rs
40.  src/middleware/logging.rs
41.  src/resilience/circuit_breaker.rs
42.  src/resilience/retry.rs
43.  src/resilience/bulkhead.rs
44.  src/resilience/rate_limiter.rs
45.  src/resilience/timeout.rs
46.  src/models/user.rs
47.  src/models/workspace.rs
48.  src/models/platform.rs
49.  src/models/node.rs
50.  src/models/workload.rs
51.  src/models/backup.rs
52.  src/models/security.rs
53.  src/models/prediction.rs
54.  src/models/conversation.rs
55.  src/models/audit.rs
56.  src/models/approval.rs
57.  src/models/webhook.rs
58.  src/models/sla.rs
59.  src/models/cost.rs
60.  src/services/kubernetes.rs
61.  src/services/openshift.rs
62.  src/services/cloud/aws.rs
63.  src/services/cloud/azure.rs
64.  src/services/cloud/gcp.rs
65.  src/services/cloud/alibaba.rs
66.  src/services/cloud/tencent.rs
67.  src/services/cloud/huawei.rs
68.  src/services/virt/vmware.rs
69.  src/services/virt/nutanix.rs
70.  src/services/virt/proxmox.rs
71.  src/services/baremetal.rs
72.  src/services/database_adapters.rs  ← PostgreSQL, MySQL, MongoDB, Redis, Oracle
73.  src/services/middleware_adapters.rs ← WebSphere, WebLogic, JBoss, Tomcat
74.  src/services/cicd_adapters.rs      ← Jenkins, GitLab, GitHub Actions, Tekton
75.  src/services/storage_adapters.rs   ← NetApp, Pure, Dell EMC, Ceph, MinIO
76.  src/services/backup.rs
77.  src/services/rollback.rs
78.  src/services/security.rs
79.  src/services/hardening.rs
80.  src/services/prediction.rs
81.  src/services/narada.rs             ← Multi-provider AI
82.  src/services/knowledge_graph.rs    ← NĀRADA knowledge base
83.  src/services/autonomous.rs         ← Action planner + execution
84.  src/services/integrators/grafana.rs
85.  src/services/integrators/datadog.rs
86.  src/services/integrators/newrelic.rs
87.  src/services/export.rs
88.  src/services/webhook.rs
89.  src/services/integration.rs
90.  src/services/approval.rs
91.  src/services/self_healing.rs
92.  src/services/sla_tracker.rs
93.  src/services/cost_attribution.rs
94.  src/services/secrets_rotation.rs
95.  src/services/gitops.rs
96.  src/services/terraform.rs
97.  src/services/ansible.rs
98.  src/services/plugin.rs
99.  src/services/scim.rs
100. src/api/router.rs
101. src/api/health.rs
102. src/api/auth.rs
103. src/api/users.rs
104. src/api/workspaces.rs
105. src/api/platforms.rs
106. src/api/nodes.rs
107. src/api/workloads.rs
108. src/api/backups.rs
109. src/api/rollback.rs
110. src/api/security.rs
111. src/api/predictions.rs
112. src/api/narada.rs
113. src/api/approval.rs
114. src/api/plans.rs
115. src/api/export.rs
116. src/api/webhooks.rs
117. src/api/integrations.rs
118. src/api/api_keys.rs
119. src/api/audit.rs
120. src/api/system.rs
121. src/api/governance.rs
122. src/api/scim.rs
123. src/api/websocket.rs
124. src/background/scanner.rs
125. src/background/predictor.rs
126. src/background/backup_scheduler.rs
127. src/background/webhook_delivery.rs
128. src/background/self_heal.rs
129. src/background/metric_collector.rs
130. src/background/sla_calculator.rs
131. src/background/cost_calculator.rs
132. src/background/cve_sync.rs         ← NVD, Red Hat OVAL, GitHub Advisory sync
133. src/background/secrets_rotator.rs
134. src/security/crypto.rs
135. src/security/integrity.rs
136. src/security/tamper.rs
137. src/utils/idempotency.rs
138. src/utils/pagination.rs
139. src/utils/validation.rs
140. src/utils/formatters.rs
141. src/utils/time.rs
142. tests/integration/auth_test.rs
143. tests/integration/platforms_test.rs
144. tests/integration/backup_test.rs
145. tests/integration/approval_test.rs
146. tests/unit/circuit_breaker_test.rs
147. tests/unit/retry_test.rs
148. tests/unit/prediction_test.rs
```

---

## FINAL DIRECTIVE

Zero panics. Zero data races. Zero memory leaks.
`#![deny(clippy::all)]` at crate root.
Every public function has a doc comment.
Every `unsafe` block has a `// SAFETY:` comment.

**Every platform type, every AI provider, every approval layer, every prediction model, every audit event — everything in this document is REQUIRED. Nothing is optional. Nothing is scaffolded. Build file 1. Do not stop until file 148 is complete.**

---
*INDRAJĀLA BACKEND PROMPT v5.0 — Gap-Filled · Zero Error · 148 Files*
*Rust 1.85 · Axum · PostgreSQL · LMDB · Redis · moka · linfa · kube-rs*   ✅ Trivy/Clair compatible scanning
>   ✅ GitOps sync (ArgoCD replacement)
>   ✅ Terraform state management backend
>   ✅ Ansible playbook execution engine
>   ✅ Autonomous integration engine (Grafana, Datadog, NewRelic)
>   ✅ Secure downloader with checksum + signature verification
>   ✅ Config generator from knowledge base
>   ✅ Dashboard builder with auto-discovery
>   ✅ IP allowlist/blocklist per workspace
>   ✅ Session management with concurrent limits
>   ✅ SCIM provisioning for enterprise user sync
>   ✅ SLA tracking per platform
>   ✅ Cost attribution per namespace/team
>   ✅ Secrets rotation without downtime
>   ✅ Dead letter queue for failed jobs
>   ✅ Plugin system for custom platform adapters
>   ✅ Incoming webhook signature verification
>   ✅ Password policy enforcement
>   ✅ Multi-region DB support
>   ✅ Backup components: etcd, workloads, configmaps, secrets,
>      rbac, network_policies, persistent_volumes
>   ✅ Rollback revisions with full manifest storage
>   ✅ Workload restart count tracking
>   ✅ Notification channels: Slack + Email for approvals
> ════════════════════════════════════════════════════════════

---

## PART 1 — IDENTITY & MISSION

INDRAJĀLA is not a monitoring tool. It is a **digital organism** — a self-aware, self-healing autonomous infrastructure brain.

**Core Laws (absolute, never violated):**
1. Read-only by default — zero writes without explicit approved token
2. Zero impact on connected platforms — no latency, no load, no footprint
3. Idempotency on every write operation
4. 5-layer approval before any mutation
5. Every action is auditable, reversible, and explainable

---

## PART 2 — TECH STACK (EXACT VERSIONS)

```toml
[package]
name        = "indrajala"
version     = "1.0.0"
edition     = "2024"
rust-version = "1.85"

[dependencies]
# ── Async runtime ─────────────────────────────────────────
tokio           = { version = "1.40", features = ["full", "tracing", "rt-multi-thread"] }
futures         = "0.3"
tokio-stream    = { version = "0.1", features = ["sync"] }
tokio-util      = { version = "0.7", features = ["io", "codec"] }
async-trait     = "0.1"

# ── Web framework ─────────────────────────────────────────
axum            = { version = "0.7", features = ["ws", "macros", "multipart", "tracing"] }
axum-extra      = { version = "0.9", features = ["typed-header"] }
tower           = { version = "0.4", features = ["full"] }
tower-http      = { version = "0.5", features = ["cors", "trace", "compression-gzip", "request-id", "sensitive-headers", "limit"] }
hyper           = { version = "1.0", features = ["full"] }

# ── Serialization ─────────────────────────────────────────
serde           = { version = "1.0", features = ["derive"] }
serde_json      = "1.0"
serde_yaml      = "0.9"
toml            = "0.8"

# ── Databases ─────────────────────────────────────────────
sqlx            = { version = "0.8", features = ["runtime-tokio-rustls", "postgres", "sqlite", "uuid", "chrono", "json", "migrate", "macros"] }
heed            = "0.20"                            # LMDB — ultra-fast local KV store
redis           = { version = "0.25", features = ["tokio-comp", "connection-manager", "cluster", "streams"] }

# ── In-memory cache ───────────────────────────────────────
moka            = { version = "0.12", features = ["future", "sync"] }

# ── Background jobs ───────────────────────────────────────
background-jobs = { version = "0.16", features = ["tokio"] }
cron_job        = "0.1"                             # Cron expression parser

# ── Security & Auth ───────────────────────────────────────
argon2          = "0.5"
jsonwebtoken    = "9.3"
rand            = "0.8"
rand_core       = "0.6"
uuid            = { version = "1.10", features = ["v4", "v7", "serde"] }
ulid            = "1.1"
base64          = "0.22"
hmac            = "0.12"
sha2            = "0.10"
sha3            = "0.10"
ed25519-dalek   = "2.1"
aes-gcm         = "0.10"
zeroize         = { version = "1.7", features = ["derive"] }
ring            = "0.17"
p256            = "0.13"
x509-parser     = "0.16"
rcgen           = "0.13"

# ── SSO / Identity Providers ──────────────────────────────
openidconnect   = "3.5"                             # OIDC
saml2           = "0.8"                             # SAML 2.0
ldap3           = "0.13"                            # LDAP / Active Directory
totp-rs         = "5.5"                             # TOTP / MFA

# ── TLS ───────────────────────────────────────────────────
rustls          = { version = "0.23", features = ["ring"] }
rustls-native-certs = "0.7"
webpki          = "0.22"

# ── Kubernetes / OpenShift ────────────────────────────────
kube            = { version = "0.93", features = ["runtime", "client", "derive", "ws", "oidc", "gzip"] }
k8s-openapi     = { version = "0.22", features = ["v1_29"] }
kube-derive     = "0.93"

# ── Cloud SDKs ────────────────────────────────────────────
aws-config      = "1.0"
aws-sdk-eks     = "1.0"
aws-sdk-ec2     = "1.0"
aws-sdk-s3      = "1.0"
aws-sdk-cloudwatch = "1.0"
aws-sdk-iam     = "1.0"
azure-sdk-rust  = "0.19"                            # AKS, Azure Monitor, Blob
google-cloud-rust = "0.24"                          # GKE, Cloud Monitoring, GCS

# ── VMware / Nutanix / Proxmox ────────────────────────────
reqwest         = { version = "0.12", features = ["json", "rustls-tls", "stream", "multipart", "gzip"] }
# Note: VMware, Nutanix, Proxmox use HTTP REST APIs via reqwest

# ── Bare Metal ────────────────────────────────────────────
russh           = "0.43"                            # SSH for bare metal
ipmi            = "0.1"                             # IPMI / Redfish

# ── Prediction / ML ───────────────────────────────────────
linfa           = "0.7"
linfa-linear    = "0.7"                             # Linear regression
linfa-ensemble  = "0.7"                             # Isolation Forest (anomaly)
linfa-clustering = "0.7"                            # K-means, DBSCAN
linfa-ts        = "0.7"                             # Time-series (Holt-Winters)
burn            = { version = "0.14", features = ["ndarray"] } # Neural network
statrs          = "0.17"                            # Statistics
nalgebra        = "0.33"                            # Linear algebra

# ── LLM / AI Providers ───────────────────────────────────
async-openai    = "0.23"                            # OpenAI, Azure OpenAI
tiktoken-rs     = "0.5"                             # Token counting
# Groq, OpenRouter, Gemini → via reqwest (REST, no dedicated crate needed)
# Ollama → via reqwest (local endpoint)

# ── File Processing ───────────────────────────────────────
async-zip       = "0.0.17"                          # ZIP archives (async)
async-tar       = "0.4"                             # TAR archives (async)
async-compression = { version = "0.4", features = ["tokio", "gzip", "bzip2", "xz", "zstd"] }
lopdf           = "0.33"                            # PDF reading
calamine        = "0.24"                            # Excel reading
csv             = "1.3"

# ── Report Export ─────────────────────────────────────────
printpdf        = "0.7"                             # PDF generation
tera            = "1.20"                            # Template engine
xlsxwriter      = "0.0.4"                           # Excel generation
image           = "0.25"                            # PNG export

# ── Rate limiting ─────────────────────────────────────────
governor        = "0.6"

# ── Observability ─────────────────────────────────────────
tracing             = "0.1"
tracing-subscriber  = { version = "0.3", features = ["env-filter", "json"] }
tracing-opentelemetry = "0.24"
opentelemetry       = "0.23"
opentelemetry-otlp  = "0.16"
metrics             = "0.23"
metrics-exporter-prometheus = "0.14"
tracing-appender    = "0.2"

# ── UUID / Time ───────────────────────────────────────────
chrono          = { version = "0.4", features = ["serde"] }
time            = { version = "0.3", features = ["serde"] }

# ── Config / CLI ─────────────────────────────────────────
config          = "0.14"
dotenvy         = "0.15"
clap            = { version = "4.5", features = ["derive", "env", "string"] }

# ── Concurrency ───────────────────────────────────────────
parking_lot     = "0.12"
dashmap         = "6.0"
flume           = "0.11"
crossbeam       = "0.8"

# ── Utilities ─────────────────────────────────────────────
anyhow          = "1.0"
thiserror       = "1.0"
color-eyre      = "0.6"
itertools       = "0.13"
once_cell       = "1.19"
lazy_static     = "1.5"
bytes           = "1.7"
hex             = "0.4"
url             = "2.5"
regex           = "1.10"
humantime       = "2.1"
bytesize        = "1.3"
indicatif       = "0.17"                            # Progress bars in CLI mode
```

---

## PART 3 — COMPLETE PLATFORM SUPPORT MATRIX

```
KUBERNETES FAMILY:
  kubernetes     1.26–1.30 (all features, all resource types)
  openshift      4.12–4.16 (SCC, OAuth, Routes, BuildConfigs, MachineConfig)
  eks            Latest (IRSA, managed node groups, Fargate)
  aks            Latest (Azure AD auth, managed identity, AKS addons)
  gke            Latest (Workload Identity, Autopilot)
  rke2           Latest (Rancher-specific resources)
  k3s            Latest (lightweight, IoT clusters)
  tanzu          2.x (vSphere with Tanzu, TKG)

CLOUD PLATFORMS:
  aws            EC2, ECS, Lambda, RDS, ElastiCache, S3, CloudFront
  azure          AKS, ACI, App Service, Azure DB, Redis Cache, Blob
  gcp            GKE, Cloud Run, Cloud SQL, Memorystore, GCS
  alibaba        ACK, ECS, RDS, OSS (Alibaba Cloud)
  tencent        TKE, CVM, TencentDB, COS (Tencent Cloud)
  huawei         CCE, ECS, RDS, OBS (Huawei Cloud)

VIRTUALIZATION:
  vmware         vSphere 7/8, ESXi, vCenter, NSX-T, vSAN
  nutanix        AHV, Prism Central, Prism Element, Calm
  proxmox        PVE 7/8, PBS, PVE API

BARE METAL:
  ipmi           IPMI 2.0 (power control, sensor data, console)
  redfish        Redfish 1.x (Dell iDRAC, HP iLO, Lenovo XCC)
  ssh            SSH-based management for any Linux host

DATABASES:
  postgresql     9.6–16 (pg_stat, replication status, vacuum info)
  mysql          5.7–8.3 (InnoDB stats, replication, slow queries)
  mongodb        4.4–7.0 (replica set, sharding, oplog)
  redis          6.x–7.x (cluster mode, sentinel, standalone)
  oracle         11g–21c (ASM, RAC, Data Guard) — read-only metrics
  elasticsearch  7.x–8.x (cluster health, index stats, shard status)

MESSAGE QUEUES:
  kafka          3.x (broker metrics, consumer lag, topic stats)
  rabbitmq       3.x (queue depth, connection count, memory)
  activemq       5.x (destination stats, consumer count)

MIDDLEWARE:
  websphere      8.x–9.x (application server stats, JVM, thread pools)
  weblogic       12c–14c (domain health, JDBC, JMS stats)
  jboss/wildfly  26+ (subsystem metrics, transaction stats)
  tomcat         9.x–10.x (connector stats, thread pool, sessions)

CI/CD:
  jenkins        2.x (job status, build history, queue depth)
  gitlab_ci      Latest (pipeline status, runner stats)
  github_actions Latest (workflow runs, runner usage)
  tekton         Latest (PipelineRun, TaskRun status)

STORAGE:
  netapp         ONTAP 9.x (volume stats, aggregate usage, SnapVault)
  pure_storage   Purity//FA 6.x (array health, volume stats, replication)
  dell_emc       PowerStore, Unity XT (volume, host, protection stats)
  ceph           16–18 (OSD health, pool stats, pg status)
  minio          Latest (bucket stats, server metrics, replication)
  nfs            Any NFSv3/v4 export (mount health, usage)
```

---

## PART 4 — DATABASE SCHEMA (COMPLETE, GAP-FILLED)

```sql
-- ════════════════════════════════════════════
-- EXTENSIONS
-- ════════════════════════════════════════════
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- ════════════════════════════════════════════
-- ENUMS
-- ════════════════════════════════════════════
CREATE TYPE user_role     AS ENUM ('owner','admin','operator','viewer','auditor','readonly');
CREATE TYPE user_status   AS ENUM ('active','inactive','suspended','pending','locked');
CREATE TYPE mfa_method    AS ENUM ('totp','sms','email','webauthn');
CREATE TYPE auth_method   AS ENUM ('token','username_password','kubeconfig','service_account',
                                   'oidc','saml','ldap','irsa','workload_identity','api_key');
CREATE TYPE platform_type AS ENUM (
  'kubernetes','openshift','eks','aks','gke','rke2','k3s','tanzu',
  'aws','azure','gcp','alibaba','tencent','huawei',
  'vmware','nutanix','proxmox',
  'baremetal_ipmi','baremetal_redfish','baremetal_ssh',
  'postgresql','mysql','mongodb','redis_db','oracle','elasticsearch',
  'kafka','rabbitmq','activemq',
  'websphere','weblogic','jboss','tomcat',
  'jenkins','gitlab_ci','github_actions','tekton',
  'netapp','pure_storage','dell_emc','ceph','minio','nfs'
);
CREATE TYPE platform_status AS ENUM ('healthy','degraded','critical','unreachable','unknown','provisioning','maintenance');
CREATE TYPE backup_status   AS ENUM ('pending','running','completed','failed','partial','expired','verifying','verified');
CREATE TYPE scan_type       AS ENUM ('sast','dast','sca','container','secrets','infra','compliance','cve');
CREATE TYPE severity        AS ENUM ('info','low','medium','high','critical');
CREATE TYPE approval_status AS ENUM ('pending','approved','rejected','expired','cancelled','escalated');
CREATE TYPE approval_layer  AS ENUM ('visual','click_hold','type_confirm','mfa','multi_sig');
CREATE TYPE approval_response AS ENUM ('approve','deny','modify','defer');
CREATE TYPE autonomy_tier   AS ENUM ('manual','assisted','approval_based','conditional','autonomous');
CREATE TYPE job_status      AS ENUM ('queued','running','completed','failed','cancelled','retrying');

-- ════════════════════════════════════════════
-- WORKSPACES
-- ════════════════════════════════════════════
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

    -- Networking & Security
    ip_allowlist      INET[] NOT NULL DEFAULT '{}',
    ip_blocklist      INET[] NOT NULL DEFAULT '{}',
    allowed_domains   TEXT[] NOT NULL DEFAULT '{}',

    -- Session policy
    max_sessions_per_user INT NOT NULL DEFAULT 5,
    session_timeout_mins  INT NOT NULL DEFAULT 480,

    -- Password policy
    password_min_length    INT NOT NULL DEFAULT 12,
    password_require_upper BOOLEAN NOT NULL DEFAULT TRUE,
    password_require_digit BOOLEAN NOT NULL DEFAULT TRUE,
    password_require_symbol BOOLEAN NOT NULL DEFAULT TRUE,
    password_expiry_days   INT,            -- NULL = never expires

    -- MFA policy
    mfa_required      BOOLEAN NOT NULL DEFAULT FALSE,
    allowed_mfa_methods mfa_method[] NOT NULL DEFAULT '{totp}',

    -- Billing
    storage_quota_gb  BIGINT NOT NULL DEFAULT 100,
    platform_quota    INT    NOT NULL DEFAULT 10,

    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- USERS
-- ════════════════════════════════════════════
CREATE TABLE users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id      UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email             VARCHAR(320) NOT NULL,
    username          VARCHAR(64) NOT NULL,
    full_name         VARCHAR(255) NOT NULL,
    password_hash     VARCHAR(255),                  -- NULL for SSO-only
    password_changed_at TIMESTAMPTZ,
    role              user_role NOT NULL DEFAULT 'viewer',
    status            user_status NOT NULL DEFAULT 'pending',

    -- MFA
    mfa_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_methods       mfa_method[] NOT NULL DEFAULT '{}',
    totp_secret       BYTEA,                          -- AES-256-GCM encrypted
    phone_number      VARCHAR(20),                    -- For SMS MFA
    mfa_backup_codes  TEXT[],                         -- Hashed backup codes

    -- SSO
    sso_provider      VARCHAR(50),
    sso_subject       VARCHAR(500),

    -- Profile
    avatar_url        VARCHAR(500),
    timezone          VARCHAR(50) DEFAULT 'UTC',
    locale            VARCHAR(10) DEFAULT 'en',
    preferences       JSONB NOT NULL DEFAULT '{}',

    -- Security
    failed_login_count INT NOT NULL DEFAULT 0,
    locked_until      TIMESTAMPTZ,
    last_login_at     TIMESTAMPTZ,
    last_active_at    TIMESTAMPTZ,
    last_login_ip     INET,

    -- SCIM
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

-- ════════════════════════════════════════════
-- SSO PROVIDERS
-- ════════════════════════════════════════════
CREATE TABLE sso_providers (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    type           VARCHAR(20) NOT NULL,              -- oidc, saml, ldap, htpasswd
    name           VARCHAR(100) NOT NULL,
    -- OIDC fields
    issuer_url     VARCHAR(500),
    client_id      VARCHAR(500),
    client_secret  BYTEA,                             -- encrypted
    scopes         TEXT[],
    -- SAML fields
    idp_metadata_url VARCHAR(500),
    sp_entity_id   VARCHAR(500),
    -- LDAP fields
    ldap_url       VARCHAR(500),
    bind_dn        VARCHAR(500),
    bind_password  BYTEA,                             -- encrypted
    search_base    VARCHAR(500),
    search_filter  VARCHAR(500),
    user_dn_attr   VARCHAR(100) DEFAULT 'uid',
    -- Mapping
    attribute_map  JSONB NOT NULL DEFAULT '{}',       -- maps IdP attrs → INDRAJĀLA fields
    role_map       JSONB NOT NULL DEFAULT '{}',       -- maps IdP groups → roles
    enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(workspace_id, type)
);

-- ════════════════════════════════════════════
-- PLATFORMS
-- ════════════════════════════════════════════
CREATE TABLE platforms (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name           VARCHAR(255) NOT NULL,
    display_name   VARCHAR(255),
    cluster_name   VARCHAR(255),
    type           platform_type NOT NULL,
    environment    VARCHAR(50),                        -- production, staging, dev
    status         platform_status NOT NULL DEFAULT 'unknown',

    -- Connection
    api_endpoint   VARCHAR(1000),                     -- encrypted at rest
    auth_method    auth_method NOT NULL DEFAULT 'token',
    credentials    BYTEA,                              -- AES-256-GCM encrypted blob
    kubeconfig     BYTEA,                              -- AES-256-GCM encrypted

    -- Metadata
    version        VARCHAR(100),
    region         VARCHAR(100),
    provider_region VARCHAR(100),
    tags           TEXT[] NOT NULL DEFAULT '{}',
    labels         JSONB NOT NULL DEFAULT '{}',
    settings       JSONB NOT NULL DEFAULT '{}',

    -- Health
    last_seen_at   TIMESTAMPTZ,
    last_scan_at   TIMESTAMPTZ,
    health_score   FLOAT,

    -- Resource counts (cached, refreshed every 30s)
    node_count     INTEGER DEFAULT 0,
    pod_count      INTEGER DEFAULT 0,
    namespace_count INTEGER DEFAULT 0,
    cpu_usage      FLOAT,
    memory_usage   FLOAT,
    disk_usage     FLOAT,

    -- SLA tracking
    sla_target_percent FLOAT NOT NULL DEFAULT 99.9,
    current_uptime_percent FLOAT,
    sla_breached   BOOLEAN NOT NULL DEFAULT FALSE,

    -- Policy
    read_only      BOOLEAN NOT NULL DEFAULT TRUE,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(name, workspace_id)
);

-- ════════════════════════════════════════════
-- NODES
-- ════════════════════════════════════════════
CREATE TABLE nodes (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id       UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    name              VARCHAR(255) NOT NULL,
    role              VARCHAR(50),              -- master, worker, infra, etcd
    instance_type     VARCHAR(100),
    status            VARCHAR(50),
    os_image          VARCHAR(255),
    kernel_version    VARCHAR(100),
    container_runtime VARCHAR(100),
    architecture      VARCHAR(20),             -- amd64, arm64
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

-- ════════════════════════════════════════════
-- WORKLOADS
-- ════════════════════════════════════════════
CREATE TABLE workloads (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    namespace      VARCHAR(255) NOT NULL,
    name           VARCHAR(255) NOT NULL,
    kind           VARCHAR(50) NOT NULL,             -- Deployment, StatefulSet, DaemonSet, Job, CronJob
    replicas       INTEGER,
    ready_replicas INTEGER,
    available_replicas INTEGER,
    updated_replicas INTEGER,
    status         VARCHAR(50),
    images         TEXT[] NOT NULL DEFAULT '{}',
    restart_count  INTEGER NOT NULL DEFAULT 0,       -- GAP FILLED: from attachment
    labels         JSONB NOT NULL DEFAULT '{}',
    annotations    JSONB NOT NULL DEFAULT '{}',
    resource_limits JSONB,
    resource_requests JSONB,
    conditions     JSONB NOT NULL DEFAULT '[]',
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, namespace, name, kind)
);

-- Rollback revision history (full manifest stored)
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
    manifest       TEXT NOT NULL,                   -- GAP FILLED: full YAML manifest stored
    diff_from_prev JSONB,                           -- Structured diff from previous revision
    applied_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- BACKUPS (complete components spec)
-- ════════════════════════════════════════════
CREATE TABLE backup_schedules (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id        UUID REFERENCES platforms(id) ON DELETE CASCADE,
    name               VARCHAR(255) NOT NULL,
    cron_expression    VARCHAR(100) NOT NULL,
    retention_days     INTEGER NOT NULL DEFAULT 30,
    retention_count    INTEGER NOT NULL DEFAULT 30,
    -- GAP FILLED: all backup component toggles
    backup_etcd              BOOLEAN NOT NULL DEFAULT TRUE,
    backup_workloads         BOOLEAN NOT NULL DEFAULT TRUE,
    backup_configmaps        BOOLEAN NOT NULL DEFAULT TRUE,
    backup_secrets           BOOLEAN NOT NULL DEFAULT TRUE,
    backup_rbac              BOOLEAN NOT NULL DEFAULT TRUE,
    backup_network_policies  BOOLEAN NOT NULL DEFAULT TRUE,
    backup_persistent_volumes BOOLEAN NOT NULL DEFAULT FALSE,
    backup_namespaces   TEXT[],                     -- NULL = all namespaces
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
    type               VARCHAR(20) NOT NULL DEFAULT 'manual',  -- manual, scheduled
    status             backup_status NOT NULL DEFAULT 'pending',
    -- Components backed up (from attachment spec)
    backup_etcd              BOOLEAN NOT NULL DEFAULT FALSE,
    backup_workloads         BOOLEAN NOT NULL DEFAULT FALSE,
    backup_configmaps        BOOLEAN NOT NULL DEFAULT FALSE,
    backup_secrets           BOOLEAN NOT NULL DEFAULT FALSE,
    backup_rbac              BOOLEAN NOT NULL DEFAULT FALSE,
    backup_network_policies  BOOLEAN NOT NULL DEFAULT FALSE,
    backup_persistent_volumes BOOLEAN NOT NULL DEFAULT FALSE,
    namespaces         TEXT[] NOT NULL DEFAULT '{}',
    -- Storage
    size_bytes         BIGINT,
    object_count       INTEGER,
    storage_path       VARCHAR(1000),
    checksum           VARCHAR(128),
    encryption_key_id  VARCHAR(100),
    -- Progress
    progress_percent   INTEGER NOT NULL DEFAULT 0,
    current_phase      VARCHAR(100),
    error_message      TEXT,
    -- Time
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

-- ════════════════════════════════════════════
-- SECURITY
-- ════════════════════════════════════════════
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
    -- Scanner metadata
    scanner_name   VARCHAR(100),                    -- trivy, clair, semgrep, etc.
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
    -- CVE data sources: NVD, Red Hat OVAL, GitHub Advisory (GAP FILLED)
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
    status             VARCHAR(50) NOT NULL DEFAULT 'open',  -- open, suppressed, fixed, false_positive
    suppressed_at      TIMESTAMPTZ,
    suppressed_by      UUID REFERENCES users(id),
    suppression_reason TEXT,
    suppression_expires TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE compliance_results (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    framework      VARCHAR(50) NOT NULL,  -- CIS, NIST, PCI, HIPAA, SOC2, FedRAMP
    version        VARCHAR(20),
    total_checks   INTEGER NOT NULL,
    passed_checks  INTEGER NOT NULL,
    failed_checks  INTEGER NOT NULL,
    skipped_checks INTEGER NOT NULL,
    score          FLOAT NOT NULL,
    findings       JSONB NOT NULL DEFAULT '[]',
    scanned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- PREDICTIONS (5 models specced)
-- ════════════════════════════════════════════
CREATE TABLE predictions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id     UUID REFERENCES platforms(id) ON DELETE CASCADE,
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    severity        severity NOT NULL,
    confidence      FLOAT NOT NULL,
    eta_seconds     INTEGER,
    -- GAP FILLED: business impact
    business_impact_score FLOAT,
    affected_services TEXT[],
    root_cause      TEXT,
    -- Auto-heal
    auto_heal       BOOLEAN NOT NULL DEFAULT FALSE,
    auto_heal_plan  JSONB,
    -- Model metadata (GAP FILLED: all 5 models named)
    -- Models: linear_regression, holt_winters, isolation_forest, markov_chain, prophet, rule_based
    model_name      VARCHAR(100),
    model_version   VARCHAR(50),
    features        JSONB NOT NULL DEFAULT '{}',
    status          VARCHAR(50) NOT NULL DEFAULT 'active',
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ
);

-- SLA tracking (GAP FILLED)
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

-- Cost attribution (GAP FILLED)
CREATE TABLE cost_records (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id    UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    namespace      VARCHAR(255),
    team_label     VARCHAR(100),
    service_label  VARCHAR(100),
    month          DATE NOT NULL,                   -- First day of month
    cpu_cost_usd   FLOAT NOT NULL DEFAULT 0,
    memory_cost_usd FLOAT NOT NULL DEFAULT 0,
    storage_cost_usd FLOAT NOT NULL DEFAULT 0,
    network_cost_usd FLOAT NOT NULL DEFAULT 0,
    total_cost_usd FLOAT NOT NULL DEFAULT 0,
    currency       VARCHAR(3) NOT NULL DEFAULT 'USD',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(platform_id, namespace, team_label, month)
);

-- ════════════════════════════════════════════
-- NĀRADA AI
-- ════════════════════════════════════════════
CREATE TABLE conversations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title           VARCHAR(255),
    platform_context UUID REFERENCES platforms(id),
    -- GAP FILLED: all providers
    -- Providers: openai, anthropic, groq, openrouter, gemini, azure_openai, ollama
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
    role            VARCHAR(20) NOT NULL,              -- user, assistant, system, tool
    content         TEXT,
    tool_calls      JSONB,
    tool_results    JSONB,
    attachments     JSONB NOT NULL DEFAULT '[]',
    confidence      FLOAT,
    tokens_used     INTEGER,
    execution_plan  JSONB,
    approval_id     UUID,
    -- Voice input (GAP FILLED)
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
    -- GAP FILLED: parsed types from attachment
    -- Types: certificate, kubernetes_yaml, ansible_playbook, terraform,
    --         runbook, grafana_dashboard, zip_archive, tar_archive, pdf, excel, csv, json
    parsed_type     VARCHAR(50),
    parsed_data     JSONB,
    archive_contents JSONB,                           -- For archives: list of extracted files
    processed       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- NĀRADA Knowledge Graph (GAP FILLED from attachment)
CREATE TABLE knowledge_nodes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(500) NOT NULL,
    category        VARCHAR(100) NOT NULL,             -- infrastructure, security, operations, etc.
    content         TEXT NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}',
    relationships   JSONB NOT NULL DEFAULT '[]',
    source          VARCHAR(200),
    source_url      VARCHAR(500),
    embedding       vector(1536),                      -- pgvector for similarity search
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- APPROVAL ENGINE
-- ════════════════════════════════════════════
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
    -- GAP FILLED: impact assessment from attachment
    impact_severity VARCHAR(20),
    estimated_downtime_secs INTEGER,
    data_loss_risk  BOOLEAN NOT NULL DEFAULT FALSE,
    rollback_possible BOOLEAN NOT NULL DEFAULT TRUE,
    estimated_duration_secs INTEGER,
    rollback_plan   JSONB,
    -- Approval response types: approve, deny, modify, defer (GAP FILLED: defer)
    response        approval_response,
    modifications   JSONB,                             -- If response = modify
    deferred_until  TIMESTAMPTZ,                       -- If response = defer
    expires_at      TIMESTAMPTZ NOT NULL,
    payload         JSONB NOT NULL DEFAULT '{}',
    dry_run_result  JSONB,
    requested_by    UUID NOT NULL REFERENCES users(id),
    approved_by     UUID REFERENCES users(id),
    rejected_by     UUID REFERENCES users(id),
    rejection_reason TEXT,
    -- Multi-sig fields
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

-- ════════════════════════════════════════════
-- AUTONOMOUS EXECUTION
-- ════════════════════════════════════════════
CREATE TABLE execution_plans (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform_id     UUID REFERENCES platforms(id),
    conversation_id UUID REFERENCES conversations(id),
    title           VARCHAR(500) NOT NULL,
    description     TEXT,
    goal            TEXT,                              -- Original natural language goal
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
    -- GAP FILLED: action types from attachment
    -- Types: download, install, configure, deploy, test, verify, integrate, backup, scan, kubectl, shell, api_call, wait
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

-- GitOps state (GAP FILLED from attachment)
CREATE TABLE gitops_syncs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id     UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repo_url        VARCHAR(500) NOT NULL,
    branch          VARCHAR(100) NOT NULL DEFAULT 'main',
    path            VARCHAR(500) NOT NULL DEFAULT '/',
    last_commit     VARCHAR(64),
    last_sync_at    TIMESTAMPTZ,
    sync_status     VARCHAR(50) NOT NULL DEFAULT 'unknown',  -- synced, out-of-sync, error
    sync_errors     JSONB NOT NULL DEFAULT '[]',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Terraform state tracking (GAP FILLED from attachment)
CREATE TABLE terraform_states (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    backend_type    VARCHAR(50) NOT NULL,             -- s3, gcs, azure, postgres
    backend_config  JSONB NOT NULL,
    lock_id         VARCHAR(255),
    locked_at       TIMESTAMPTZ,
    locked_by       UUID REFERENCES users(id),
    last_plan_at    TIMESTAMPTZ,
    last_apply_at   TIMESTAMPTZ,
    resource_count  INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- CONNECTORS
-- ════════════════════════════════════════════
CREATE TABLE webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    url             VARCHAR(1000) NOT NULL,
    secret          VARCHAR(255),                      -- HMAC-SHA256 signing secret (outbound)
    verify_ssl      BOOLEAN NOT NULL DEFAULT TRUE,
    events          TEXT[] NOT NULL DEFAULT '{}',
    headers         JSONB NOT NULL DEFAULT '{}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    retry_count     INTEGER NOT NULL DEFAULT 0,
    last_delivery_at TIMESTAMPTZ,
    last_status_code INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- GAP FILLED: incoming webhooks (external → INDRAJĀLA)
CREATE TABLE incoming_webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    endpoint_token  VARCHAR(255) UNIQUE NOT NULL,      -- URL: /hooks/{token}
    signing_secret  VARCHAR(255) NOT NULL,             -- Verify HMAC-SHA256 from sender
    source          VARCHAR(100),                      -- github, gitlab, pagerduty, etc.
    action          VARCHAR(100),                      -- What to do on receipt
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
    type            VARCHAR(50) NOT NULL,              -- slack, teams, pagerduty, jira, servicenow, grafana, datadog, newrelic
    name            VARCHAR(255),
    config          BYTEA NOT NULL,                    -- AES-256-GCM encrypted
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

-- ════════════════════════════════════════════
-- AUDIT LOG (immutable, tamper-evident)
-- ════════════════════════════════════════════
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
    -- Blockchain hash chain (from attachment)
    previous_hash   VARCHAR(128),
    hash            VARCHAR(128) UNIQUE NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- JOB QUEUE
-- ════════════════════════════════════════════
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
    -- Dead letter (GAP FILLED)
    dead_lettered_at TIMESTAMPTZ,
    dead_letter_reason TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Secrets rotation tracking (GAP FILLED)
CREATE TABLE secrets_rotation (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    secret_type     VARCHAR(50) NOT NULL,             -- jwt_secret, db_password, encryption_key
    rotated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    rotated_by      UUID REFERENCES users(id),
    old_version_expires_at TIMESTAMPTZ NOT NULL,
    notes           TEXT
);

-- Plugin registry (GAP FILLED)
CREATE TABLE plugins (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID REFERENCES workspaces(id) ON DELETE CASCADE,  -- NULL = global
    name            VARCHAR(100) UNIQUE NOT NULL,
    version         VARCHAR(50) NOT NULL,
    platform_types  platform_type[] NOT NULL DEFAULT '{}',
    entrypoint      VARCHAR(500) NOT NULL,
    config_schema   JSONB NOT NULL DEFAULT '{}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    verified        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ════════════════════════════════════════════
-- PERFORMANCE INDEXES
-- ════════════════════════════════════════════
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
CREATE INDEX idx_sla_platform_date       ON sla_records(platform_id, date);
CREATE INDEX idx_cost_platform_month     ON cost_records(platform_id, month);

-- Full-text search
CREATE INDEX idx_platforms_name_trgm     ON platforms USING gin(name gin_trgm_ops);
CREATE INDEX idx_vulns_title_trgm        ON vulnerabilities USING gin(title gin_trgm_ops);
CREATE INDEX idx_audit_action_trgm       ON audit_logs USING gin(action gin_trgm_ops);
CREATE INDEX idx_knowledge_category      ON knowledge_nodes(workspace_id, category);
```

---

## PART 5 — AI PROVIDERS (ALL SUPPORTED — GAP FILLED)

```rust
// src/services/narada.rs

pub enum AiProvider {
    // ── Tier 1 — Hosted (cloud) ──────────────────────────────
    OpenAI     { model: String, api_key: String },      // gpt-4o, gpt-4-turbo, gpt-3.5-turbo
    Anthropic  { model: String, api_key: String },      // claude-3-5-sonnet, claude-3-haiku
    Groq       { model: String, api_key: String },      // llama3-70b-8192, mixtral-8x7b (ultra-fast)
    OpenRouter { model: String, api_key: String },      // any model, aggregator
    Gemini     { model: String, api_key: String },      // gemini-1.5-pro, gemini-flash
    Azure      { deployment: String, endpoint: String, api_key: String, api_version: String },

    // ── Tier 2 — Local / self-hosted ─────────────────────────
    Ollama     { model: String, endpoint: String },     // llama3, mistral, codestral
    LmStudio   { model: String, endpoint: String },     // any GGUF model
}

// Provider selection priority (configurable per workspace):
// 1. Primary (user configured, default: OpenAI gpt-4o)
// 2. Fallback 1 (if primary fails: Anthropic)
// 3. Fallback 2 (if cloud fails: Ollama local)
// Auto-switch on: rate limit, timeout, 5xx, insufficient quota
// Context preserved on provider switch

// GROQ SPECIFICS:
// Base URL: https://api.groq.com/openai/v1
// Ultra-low latency: <100ms for short prompts
// Use for: real-time streaming, quick queries
// Model map: "llama3-70b-8192" "mixtral-8x7b-32768" "gemma-7b-it"

// OPENROUTER SPECIFICS:
// Base URL: https://openrouter.ai/api/v1
// Routes to cheapest/fastest model matching capability
// Use for: cost optimization, model diversity

// GEMINI SPECIFICS:
// Base URL: https://generativelanguage.googleapis.com/v1beta
// Use for: long context (1M tokens), multimodal
// Model: gemini-1.5-pro-latest, gemini-1.5-flash-latest

// OLLAMA SPECIFICS:
// Default endpoint: http://localhost:11434
// Auto-pull model if not present (with approval)
// Use for: air-gapped environments, data sovereignty
```

---

## PART 6 — PREDICTION ENGINE (ALL 5 MODELS + BUSINESS IMPACT)

```rust
// src/services/prediction.rs

// ── MODEL 1: LINEAR REGRESSION ────────────────────────────────
// Library: linfa-linear
// Use case: Disk usage growth, memory leak trends
// Window: 72h of 5-min samples (864 data points)
// Output: Time-to-threshold in seconds + 95% confidence interval
// Formula: y = mx + b, predict when y reaches threshold

// ── MODEL 2: HOLT-WINTERS (Triple Exponential Smoothing) ──────
// Library: linfa-ts
// Use case: CPU load, request rates, network traffic (seasonal patterns)
// Parameters: alpha=0.3, beta=0.1, gamma=0.4, period=288 (24h in 5min intervals)
// Output: 24h forecast + upper/lower bounds
// Handles: daily seasonality, weekly seasonality

// ── MODEL 3: ISOLATION FOREST (Anomaly Detection) ─────────────
// Library: linfa-ensemble
// Use case: Sudden metric spikes, unusual pattern deviations
// Contamination: 0.05 (5% expected anomalies)
// Features: last 100 metric values normalized
// Output: anomaly_score (0–1), is_anomaly boolean
// Threshold: score > 0.72 = anomaly

// ── MODEL 4: MARKOV CHAIN ─────────────────────────────────────
// Library: custom implementation with nalgebra
// Use case: State transition prediction (healthy→degraded→critical)
// States: healthy, degraded, critical, unreachable
// Transition matrix: built from historical incident data per platform type
// Output: P(next_state | current_state) for each state
// Prediction: most likely state in 1h, 6h, 24h

// ── MODEL 5: PROPHET (Facebook/Meta algorithm) ─────────────────
// Library: prophet-rs (Rust port) or via HTTP to local Python service
// Use case: Long-term forecasting with holidays, special events
// Changepoints: automatic detection
// Seasonality: daily + weekly + custom
// Output: 7-day forecast with uncertainty bounds

// ── MODEL 6: RULE-BASED (deterministic, 100% confidence) ───────
// No ML — pure logic rules from config/prediction_rules.toml
// Rules:
//   - cert_expiry_days < 30 → CRITICAL
//   - cert_expiry_days < 7  → CRITICAL (confidence: 1.0)
//   - disk_usage > 85%      → HIGH
//   - disk_usage > 95%      → CRITICAL
//   - node_version EOL      → WARNING
//   - pod_crash_loop_count > 5 in 1h → CRITICAL
//   - cpu_usage > 90% for 15min → HIGH

// ── BUSINESS IMPACT SCORING (GAP FILLED from attachment) ───────
pub struct BusinessImpactScore {
    pub score:              f64,        // 0–100
    pub revenue_impact_usd: Option,
    pub users_affected:     Option,
    pub affected_services:  Vec,
    pub sla_breach_risk:    bool,
    pub mttr_estimate_mins: u32,
    pub explanation:        String,
}

// Impact formula:
//   base = severity_weight * confidence * platform_criticality
//   adjusted = base * (1 + traffic_multiplier) * time_of_day_factor
//   Severity weights: critical=100, high=70, medium=40, low=15, info=5

// ── ROOT CAUSE ANALYSIS (GAP FILLED from attachment) ───────────
pub struct RootCauseAnalysis {
    pub primary_cause:      String,
    pub contributing_factors: Vec,
    pub causal_chain:       Vec,
    pub evidence:           Vec,
    pub confidence:         f64,
    pub similar_incidents:  Vec,    // past incident IDs
}
// Method: causal tracing through correlated metrics
// Uses: Granger causality test + knowledge graph traversal
```

---

## PART 7 — AUTONOMOUS EXECUTION ENGINE (GAP FILLED)

```rust
// src/services/autonomous.rs

// ════════════════════════════════════════════
// NATURAL LANGUAGE TO INFRASTRUCTURE ACTIONS
// ════════════════════════════════════════════

pub struct ActionPlanner {
    llm:               LLMProvider,
    execution_engine:  ExecutionEngine,
    approval_workflow: ApprovalWorkflow,
    knowledge_base:    KnowledgeGraph,
}

// INTENT TYPES (from attachment):
pub enum Intent {
    Install   { package: String, version: Option, target: String },
    Configure { service: String, config: serde_json::Value },
    Deploy    { application: String, namespace: String, replicas: u32 },
    Integrate { source: String, target: String, config: serde_json::Value },
    Backup    { platform: Uuid, components: BackupComponents },
    Rollback  { workload: Uuid, revision: i32 },
    Scan      { platform: Uuid, scan_type: ScanType },
    Predict   { platform: Option },
    Harden    { platform: Uuid, framework: String },
    ExportDashboard { format: ExportFormat, destination: String },
}

// APPROVAL RESPONSES (GAP FILLED: Defer added):
pub enum ApprovalDecision {
    Approve,                           // Execute as planned
    Deny,                              // Cancel execution
    Modify { changes: serde_json::Value }, // Modify then execute
    Defer  { until: DateTime },   // Schedule for later
}

// IMPACT ASSESSMENT (GAP FILLED from attachment):
pub struct ImpactAssessment {
    pub severity:          RiskLevel,
    pub downtime_secs:     Option,
    pub data_loss_risk:    bool,
    pub rollback_possible: bool,
    pub estimated_time:    Duration,
    pub affected_resources: Vec,
    pub business_impact:   BusinessImpactScore,
    pub rollback_plan:     Option,  // Step-by-step rollback instructions
}

// ════════════════════════════════════════════
// SECURE DOWNLOADER (GAP FILLED from attachment)
// ════════════════════════════════════════════
pub struct SecureDownloader {
    client: reqwest::Client,
}

impl SecureDownloader {
    pub async fn download(&self, url: &str) -> DownloadBuilder {
        // Verify TLS certificate chain
        // Download with streaming (no full memory load for large files)
        // Verify SHA-256 checksum if provided
        // Verify Ed25519/GPG signature if provided
        // Scan for malware (via ClamAV API if configured)
    }
}

// ════════════════════════════════════════════
// PACKAGE INSTALLER (GAP FILLED from attachment)
// ════════════════════════════════════════════
pub struct PackageInstaller {
    platform_client: PlatformClient,
}

impl PackageInstaller {
    pub async fn install_on_kubernetes(&self, chart: HelmChart) -> Result {
        // Deploy via Helm (helm-rs or kubectl apply)
        // Set resource limits/requests
        // Configure RBAC
        // Set up ingress if needed
        // Wait for rollout completion (with timeout)
        // Verify health checks pass
    }
    
    pub async fn install_on_baremetal(&self, package: &str, target: &SshTarget) -> Result {
        // Detect OS (Debian/Ubuntu/RHEL/Fedora)
        // Choose package manager (apt/yum/dnf)
        // Install with appropriate flags
        // Create systemd service if needed
        // Configure firewall rules
        // Enable and start service
        // Verify service is running
    }
}

// ════════════════════════════════════════════
// GRAFANA INTEGRATOR (GAP FILLED - complete example)
// ════════════════════════════════════════════
pub struct GrafanaIntegrator;

impl GrafanaIntegrator {
    // Autonomous setup flow:
    // 1. Analyze environment (K8s vs bare metal, OS, resources)
    // 2. Determine optimal version and deployment method
    // 3. Download with checksum verification
    // 4. Install (Helm chart OR package OR binary)
    // 5. Generate config (from knowledge base + user requirements)
    // 6. Configure data sources (auto-detect Prometheus, InfluxDB)
    // 7. Create dashboards (K8s cluster, nodes, apps, custom)
    // 8. Set up alerting rules
    // 9. Configure SSO (OIDC/SAML passthrough)
    // 10. Verify installation + generate access URL
    // 11. Generate post-implementation report
    // 12. All steps: approval-gated, idempotent, rollback-capable
}

// ════════════════════════════════════════════
// EXPORT FORMATS (GAP FILLED: all formats)
// ════════════════════════════════════════════
pub enum ExportFormat {
    Grafana,        // Native Grafana JSON, push to Grafana instance
    Datadog,        // Datadog dashboard JSON
    NewRelic,       // New Relic dashboard JSON
    Prometheus,     // Prometheus alerting rules + recording rules
    PDF,            // Branded PDF report (printpdf)
    PNG,            // Screenshot/image export
    HTML,           // Self-contained HTML with embedded charts
    JSON,           // Machine-readable complete data
    CSV,            // Tabular data for spreadsheets
    Excel,          // Multi-sheet XLSX workbook
    Markdown,       // GitHub-flavored markdown
    Terraform,      // Terraform resources for dashboard infra
    Kubernetes,     // K8s ConfigMap/Secret with dashboard config
}
```

---

## PART 8 — APPROVAL WORKFLOW (COMPLETE WITH NOTIFICATION CHANNELS)

```rust
// src/services/approval.rs

// NOTIFICATION CHANNELS (GAP FILLED from attachment):
pub enum NotificationChannel {
    Slack { webhook_url: String },
    Email { to: Vec, from: String },
    Teams { webhook_url: String },
    PagerDuty { routing_key: String },
    InApp,                                    // WebSocket push to browser
}

// APPROVAL NOTIFICATION PAYLOAD:
pub struct ApprovalNotification {
    pub id:              Uuid,
    pub title:           String,
    pub description:     String,
    pub operation:       String,
    pub risk_level:      String,
    pub impact:          ImpactAssessment,
    pub dry_run_summary: Option,
    pub approve_url:     String,
    pub deny_url:        String,
    pub modify_url:      String,
    pub defer_url:       String,             // GAP FILLED: defer option
    pub expires_at:      DateTime,
    pub requested_by:    String,
}

// SLACK MESSAGE FORMAT:
// - Header: risk_level emoji + title
// - Section: operation, platform, impact summary
// - Fields: estimated_time, data_loss_risk, rollback_possible
// - Actions: [✅ Approve] [❌ Deny] [✏️ Modify] [⏳ Defer]

// EMAIL FORMAT:
// - HTML template via Tera
// - Shows full diff + impact assessment
// - Approve/Deny/Modify/Defer links (token-authenticated, single-use)

// MULTI-SIG ESCALATION:
// 1. Approval pending > timeout_minutes → notify escalate_to
// 2. auto_reject_after elapsed → auto-reject + notify requester
// 3. All escalation events in audit_logs

// APPROVAL COMPLETION FLOW:
// Each layer completed → notify next layer approver
// All layers done → execute operation
// Execution result → notify all stakeholders
// Success: post-implementation report sent via all configured channels
// Failure: rollback triggered, failure report sent
```

---

## PART 9 — SECURITY HARDENING ENGINE (COMPLETE FRAMEWORKS)

```
SUPPORTED BENCHMARKS:
  CIS Kubernetes Benchmark v1.9           (156 controls)
  CIS OpenShift Container Platform v1.5  (140 controls)
  CIS RHEL 9 Benchmark v1.0              (200+ controls)
  CIS Amazon EKS Benchmark v1.4          (120 controls)
  CIS Docker Benchmark v1.6              (80 controls)
  NIST SP 800-53 Rev 5                   (1000+ controls)
  NIST Cybersecurity Framework 2.0       (Core functions)
  PCI DSS v4.0                           (300+ requirements)
  HIPAA Security Rule                    (Technical safeguards)
  SOC 2 Type II                          (Security/Availability/Confidentiality)
  FedRAMP Moderate                       (Required for US gov)
  ISO 27001:2022                         (Annex A controls)

CVE DATA SOURCES (GAP FILLED from attachment):
  NVD (National Vulnerability Database)  — NIST, daily sync
  Red Hat OVAL/RHSA                      — RHEL/OpenShift specifics
  GitHub Advisory Database               — Open source packages
  OSV (Open Source Vulnerabilities)      — Multi-ecosystem
  Amazon Inspector DB                    — AWS-specific
  Microsoft MSRC                         — Windows/Azure specific

SCANNER INTEGRATIONS (GAP FILLED from attachment):
  Trivy       — Container + IaC + SBOM scanning
  Clair       — Container image vulnerability scanning
  Semgrep     — SAST (code pattern matching)
  Bandit      — Python SAST
  gosec       — Go SAST
  Checkov     — IaC scanning (Terraform, CloudFormation, Kubernetes)
  TruffleHog  — Secret detection
  detect-secrets — Pre-commit secret scanning
```

---

## PART 10 — GITOPS + TERRAFORM + ANSIBLE (GAP FILLED)

```rust
// src/services/autonomous.rs — GitOps, Terraform, Ansible

// ════════════════════════════════════════════
// GITOPS ENGINE (ArgoCD replacement - GAP FILLED)
// ════════════════════════════════════════════
pub struct GitOpsEngine {
    git_client:   GitClient,
    k8s_adapter:  KubernetesAdapter,
    diff_engine:  DiffEngine,
}

impl GitOpsEngine {
    // Sync a git repo to a Kubernetes cluster:
    // 1. Clone/pull repo
    // 2. Parse all YAML/JSON manifests
    // 3. Compare live cluster state vs desired state
    // 4. Generate diff (added, modified, deleted resources)
    // 5. Show diff to user + request approval
    // 6. Apply changes with --server-side
    // 7. Verify reconciliation complete
    // 8. Store sync record
    
    pub async fn sync(&self, gitops_sync: &GitOpsSync) -> Result;
    pub async fn get_drift(&self, gitops_sync: &GitOpsSync) -> Result;
    pub async fn force_sync(&self, gitops_sync: &GitOpsSync, approval_id: Uuid) -> Result;
}

// ════════════════════════════════════════════
// TERRAFORM STATE MANAGER (GAP FILLED)
// ════════════════════════════════════════════
pub struct TerraformManager {
    state_backend: TerraformStateBackend,
    executor:      TerraformExecutor,
}

impl TerraformManager {
    // Features:
    // - Remote state backend (S3/GCS/Azure/PostgreSQL)
    // - State locking with DynamoDB/PostgreSQL (prevent concurrent applies)
    // - Sensitive variable encryption
    // - terraform plan → show diff → approval → terraform apply
    // - Compliance scanning via Checkov before apply
    // - Policy as Code (OPA/Sentinel) evaluation
    // - State versioning and point-in-time restore
    
    pub async fn plan(&self, workspace: &str) -> Result;
    pub async fn apply(&self, plan: &TerraformPlan, approval_id: Uuid) -> Result;
    pub async fn destroy(&self, workspace: &str, approval_id: Uuid) -> Result;
    pub async fn get_state(&self, workspace: &str) -> Result;
    pub async fn lock_state(&self, workspace: &str, user_id: Uuid) -> Result;
    pub async fn unlock_state(&self, workspace: &str, user_id: Uuid) -> Result;
}

// ════════════════════════════════════════════
// ANSIBLE EXECUTION ENGINE (GAP FILLED)
// ════════════════════════════════════════════
pub struct AnsibleEngine {
    runner:    AnsibleRunner,
    vault:     AnsibleVault,
    linter:    AnsibleLinter,
}

impl AnsibleEngine {
    // Execution flow:
    // 1. Parse playbook structure (hosts, tasks, vars, handlers, roles)
    // 2. Validate syntax (ansible-lint)
    // 3. Check module allowlist
    // 4. Assess risk level (dangerous modules: shell, raw, command → HIGH risk)
    // 5. Dry-run with --check --diff
    // 6. Show task-by-task plan with impact
    // 7. Request approval (per-task for dangerous, bulk for safe)
    // 8. Execute with ansible-runner (isolated process)
    // 9. Stream output back to NĀRADA chat in real-time
    // 10. Verify expected outcomes
    // 11. Generate execution report
    
    // Dangerous module check:
    // HIGH: shell, raw, command, script, uri (if mutating)
    // MEDIUM: copy, template, file, service, package
    // LOW: debug, set_fact, include_vars, assert
    
    pub async fn lint(&self, playbook: &str) -> Result;
    pub async fn dry_run(&self, playbook: &str) -> Result;
    pub async fn execute(&self, playbook: &str, approval_id: Uuid) -> Result;
}
```

---

## PART 11 — MOKA CACHE LAYER (GAP FILLED)

```rust
// src/db/cache.rs — Multi-layer caching with moka

pub struct CacheLayer {
    // L1: moka in-memory (microseconds)
    l1: moka::future::Cache,
    // L2: Redis (milliseconds, shared across instances)
    l2: redis::Client,
    // L3: LMDB (persistent, local — for idempotency and fallback)
    l3: heed::Env,
}

// TTL by data type:
// Platform health:     30 seconds  (L1: 10s, L2: 30s)
// Node list:           60 seconds  (L1: 30s, L2: 60s)
// Workload list:       60 seconds  (L1: 30s, L2: 60s)
// Security scan:       300 seconds (L1: 120s, L2: 300s)
// Predictions:         900 seconds (L1: 300s, L2: 900s)
// User profile:        1800 seconds(L1: 600s, L2: 1800s)
// Workspace settings:  3600 seconds(L1: 1800s, L2: 3600s)
// Idempotency keys:    604800 secs (L3 only — 7 days persistent)

// Cache invalidation:
// On any write: invalidate all relevant L1 + L2 keys
// Pattern: "workspace:{id}:platforms:*" → invalidate all platform cache
// Use pub/sub (Redis) to broadcast invalidation across instances
```

---

## PART 12 — SCIM PROVISIONING (GAP FILLED)

```rust
// src/api/scim.rs — SCIM 2.0 for enterprise user sync

// SCIM endpoints:
// GET  /scim/v2/Users          — List users
// POST /scim/v2/Users          — Create user
// GET  /scim/v2/Users/:id      — Get user
// PUT  /scim/v2/Users/:id      — Replace user
// PATCH /scim/v2/Users/:id     — Update user
// DELETE /scim/v2/Users/:id    — Deactivate user
// GET  /scim/v2/Groups         — List groups
// POST /scim/v2/Groups         — Create group
// GET  /scim/v2/Groups/:id     — Get group
// PATCH /scim/v2/Groups/:id    — Update group

// SCIM → INDRAJĀLA mapping:
// userName → username
// emails[primary].value → email
// name.formatted → full_name
// groups → RBAC roles
// active → status (active/inactive)
// externalId → scim_external_id

// Auth: SCIM bearer token (separate from user JWT)
// Supported IdPs: Okta, Azure AD, OneLogin, Ping Identity
```

---

## PART 13 — SECRETS ROTATION (GAP FILLED)

```rust
// src/services/secrets_rotation.rs
// Zero-downtime secrets rotation

pub struct SecretsRotation {
    db: PgPool,
    cache: CacheLayer,
}

impl SecretsRotation {
    // JWT Secret rotation:
    // 1. Generate new secret
    // 2. Update config (atomic write)
    // 3. Keep old secret valid for 15 minutes (grace period)
    // 4. After grace period: invalidate all old tokens
    // 5. Log rotation event

    // Database password rotation:
    // 1. Generate new password
    // 2. Update database user password
    // 3. Update connection pool to use new password (pool.reconfigure())
    // 4. Verify new connections work
    // 5. Log rotation event

    // Platform credential rotation:
    // 1. Generate new API key / rotate service account token
    // 2. Update encrypted credentials in platform table
    // 3. Test connection with new credentials
    // 4. Rollback to old if test fails
    // 5. Log rotation event

    pub async fn rotate_jwt_secret(&self) -> Result;
    pub async fn rotate_db_password(&self, new_password: &str) -> Result;
    pub async fn rotate_platform_credentials(&self, platform_id: Uuid) -> Result;
}
```

---

## PART 14 — PLUGIN SYSTEM (GAP FILLED)

```rust
// src/services/plugin.rs
// Custom platform adapters via WebAssembly or subprocess

pub struct PluginRegistry {
    plugins: DashMap,
}

pub trait PlatformPlugin: Send + Sync {
    fn name(&self) -> &str;
    fn supported_types(&self) -> Vec;
    async fn test_connection(&self, config: &Value) -> Result;
    async fn get_health(&self, config: &Value) -> Result;
    async fn get_metrics(&self, config: &Value) -> Result<Vec, Error>;
}

// Plugin loading:
// - Rust native: compiled .so library (unsafe, verified only)
// - WebAssembly: safe sandbox via wasmtime
// - Subprocess: JSON-RPC over stdin/stdout (any language)

// Plugin lifecycle:
// 1. Load from configured path
// 2. Verify signature (Ed25519)
// 3. Sandbox (Linux namespaces + seccomp)
// 4. Register in DashMap
// 5. Health-check every 60s
// 6. Auto-restart on crash (max 3 times in 5 minutes)
```

---

## PART 15 — PERFORMANCE TARGETS

```
IDLE STATE:
  CPU:              <0.1% single core
  Memory RSS:       <50 MB
  Network:          <10 KB/s
  File descriptors: <100

STARTUP TIME:
  Binary start:     <100ms
  Database ready:   <500ms
  First request:    <1000ms total

REQUEST LATENCY (p50 / p99):
  GET /health:      <1ms / <5ms
  GET /platforms:   <20ms / <50ms
  POST /backups:    <50ms / <200ms (returns immediately, job is async)
  POST /predictions/refresh: <100ms / <500ms
  WebSocket events: <10ms latency from trigger to delivery

THROUGHPUT:
  Concurrent users: 1000 (default), unlimited with horizontal scaling
  API requests:     10,000 RPS (single instance)
  WebSocket conns:  50,000 concurrent (single instance)

BACKUP PERFORMANCE:
  Kubernetes 100-node cluster: <15 minutes for full backup
  Throughput to S3: limited by network, not INDRAJĀLA

PREDICTION ENGINE:
  Refresh cycle:    <30 seconds for 50 platforms
  Per-platform:     <500ms for all 6 models combined
```

---

## PART 16 — FULL FILE DELIVERY ORDER (105 FILES)

```
1.   Cargo.toml
2.   Cargo.lock
3.   .env.example
4.   Dockerfile
5.   docker-compose.yml
6.   config/prediction_rules.toml
7.   config/hardening_rules.toml
8.   config/plugin_allowlist.toml
9.   migrations/0001_initial.sql
10.  migrations/0002_platforms.sql
11.  migrations/0003_backups.sql
12.  migrations/0004_security.sql
13.  migrations/0005_predictions.sql
14.  migrations/0006_narada.sql
15.  migrations/0007_audit.sql
16.  migrations/0008_connectors.sql
17.  migrations/0009_approval_engine.sql
18.  migrations/0010_autonomous.sql
19.  migrations/0011_gitops_terraform.sql
20.  migrations/0012_sla_cost.sql
21.  migrations/0013_scim_sessions.sql
22.  migrations/0014_jobs_plugins.sql
23.  src/main.rs
24.  src/lib.rs
25.  src/core/config.rs
26.  src/core/error.rs
27.  src/core/state.rs
28.  src/core/startup.rs
29.  src/db/postgres.rs
30.  src/db/lmdb.rs
31.  src/db/redis.rs
32.  src/db/cache.rs                    ← moka multi-layer cache
33.  src/middleware/auth.rs
34.  src/middleware/rate_limit.rs
35.  src/middleware/idempotency.rs
36.  src/middleware/audit_log.rs
37.  src/middleware/ip_filter.rs        ← IP allowlist/blocklist
38.  src/middleware/cors.rs
39.  src/middleware/request_id.rs
40.  src/middleware/logging.rs
41.  src/resilience/circuit_breaker.rs
42.  src/resilience/retry.rs
43.  src/resilience/bulkhead.rs
44.  src/resilience/rate_limiter.rs
45.  src/resilience/timeout.rs
46.  src/models/user.rs
47.  src/models/workspace.rs
48.  src/models/platform.rs
49.  src/models/node.rs
50.  src/models/workload.rs
51.  src/models/backup.rs
52.  src/models/security.rs
53.  src/models/prediction.rs
54.  src/models/conversation.rs
55.  src/models/audit.rs
56.  src/models/approval.rs
57.  src/models/webhook.rs
58.  src/models/sla.rs
59.  src/models/cost.rs
60.  src/services/kubernetes.rs
61.  src/services/openshift.rs
62.  src/services/cloud/aws.rs
63.  src/services/cloud/azure.rs
64.  src/services/cloud/gcp.rs
65.  src/services/cloud/alibaba.rs
66.  src/services/cloud/tencent.rs
67.  src/services/cloud/huawei.rs
68.  src/services/virt/vmware.rs
69.  src/services/virt/nutanix.rs
70.  src/services/virt/proxmox.rs
71.  src/services/baremetal.rs
72.  src/services/database_adapters.rs  ← PostgreSQL, MySQL, MongoDB, Redis, Oracle
73.  src/services/middleware_adapters.rs ← WebSphere, WebLogic, JBoss, Tomcat
74.  src/services/cicd_adapters.rs      ← Jenkins, GitLab, GitHub Actions, Tekton
75.  src/services/storage_adapters.rs   ← NetApp, Pure, Dell EMC, Ceph, MinIO
76.  src/services/backup.rs
77.  src/services/rollback.rs
78.  src/services/security.rs
79.  src/services/hardening.rs
80.  src/services/prediction.rs
81.  src/services/narada.rs             ← Multi-provider AI
82.  src/services/knowledge_graph.rs    ← NĀRADA knowledge base
83.  src/services/autonomous.rs         ← Action planner + execution
84.  src/services/integrators/grafana.rs
85.  src/services/integrators/datadog.rs
86.  src/services/integrators/newrelic.rs
87.  src/services/export.rs
88.  src/services/webhook.rs
89.  src/services/integration.rs
90.  src/services/approval.rs
91.  src/services/self_healing.rs
92.  src/services/sla_tracker.rs
93.  src/services/cost_attribution.rs
94.  src/services/secrets_rotation.rs
95.  src/services/gitops.rs
96.  src/services/terraform.rs
97.  src/services/ansible.rs
98.  src/services/plugin.rs
99.  src/services/scim.rs
100. src/api/router.rs
101. src/api/health.rs
102. src/api/auth.rs
103. src/api/users.rs
104. src/api/workspaces.rs
105. src/api/platforms.rs
106. src/api/nodes.rs
107. src/api/workloads.rs
108. src/api/backups.rs
109. src/api/rollback.rs
110. src/api/security.rs
111. src/api/predictions.rs
112. src/api/narada.rs
113. src/api/approval.rs
114. src/api/plans.rs
115. src/api/export.rs
116. src/api/webhooks.rs
117. src/api/integrations.rs
118. src/api/api_keys.rs
119. src/api/audit.rs
120. src/api/system.rs
121. src/api/governance.rs
122. src/api/scim.rs
123. src/api/websocket.rs
124. src/background/scanner.rs
125. src/background/predictor.rs
126. src/background/backup_scheduler.rs
127. src/background/webhook_delivery.rs
128. src/background/self_heal.rs
129. src/background/metric_collector.rs
130. src/background/sla_calculator.rs
131. src/background/cost_calculator.rs
132. src/background/cve_sync.rs         ← NVD, Red Hat OVAL, GitHub Advisory sync
133. src/background/secrets_rotator.rs
134. src/security/crypto.rs
135. src/security/integrity.rs
136. src/security/tamper.rs
137. src/utils/idempotency.rs
138. src/utils/pagination.rs
139. src/utils/validation.rs
140. src/utils/formatters.rs
141. src/utils/time.rs
142. tests/integration/auth_test.rs
143. tests/integration/platforms_test.rs
144. tests/integration/backup_test.rs
145. tests/integration/approval_test.rs
146. tests/unit/circuit_breaker_test.rs
147. tests/unit/retry_test.rs
148. tests/unit/prediction_test.rs
```

---

## FINAL DIRECTIVE

Zero panics. Zero data races. Zero memory leaks.
`#![deny(clippy::all)]` at crate root.
Every public function has a doc comment.
Every `unsafe` block has a `// SAFETY:` comment.

**Every platform type, every AI provider, every approval layer, every prediction model, every audit event — everything in this document is REQUIRED. Nothing is optional. Nothing is scaffolded. Build file 1. Do not stop until file 148 is complete.**

---
*INDRAJĀLA BACKEND PROMPT v5.0 — Gap-Filled · Zero Error · 148 Files*
*Rust 1.85 · Axum · PostgreSQL · LMDB · Redis · moka · linfa · kube-rs*