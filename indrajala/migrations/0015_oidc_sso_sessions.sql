-- Migration 0015: OIDC SSO sessions and audit log.
-- Reconciles the OIDC session store introduced in P0.3 with the PostgreSQL schema.

BEGIN;

-- SSO session records (provider-issued sessions bridged to local JWTs).
CREATE TABLE IF NOT EXISTS sso_sessions (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    sub           TEXT        NOT NULL,
    email         TEXT        NOT NULL,
    name          TEXT        NOT NULL,
    groups        JSONB       NOT NULL DEFAULT '[]',
    provider      TEXT        NOT NULL DEFAULT 'oidc',
    local_token   TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at    TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_sso_sessions_email   ON sso_sessions (email);
CREATE INDEX idx_sso_sessions_sub     ON sso_sessions (sub);
CREATE INDEX idx_sso_sessions_expires ON sso_sessions (expires_at);

-- Audit events for SSO sign-in / sign-out lifecycle.
CREATE TABLE IF NOT EXISTS sso_audit_log (
    id            BIGSERIAL   PRIMARY KEY,
    session_id    UUID        REFERENCES sso_sessions (id) ON DELETE SET NULL,
    event_type    TEXT        NOT NULL,          -- 'SSO_LOGIN', 'SSO_LOGOUT', 'TOKEN_REFRESH'
    email         TEXT,
    ip_address    TEXT,
    user_agent    TEXT,
    metadata      JSONB       NOT NULL DEFAULT '{}',
    occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sso_audit_session  ON sso_audit_log (session_id);
CREATE INDEX idx_sso_audit_event    ON sso_audit_log (event_type);
CREATE INDEX idx_sso_audit_occurred ON sso_audit_log (occurred_at);

-- Knowledge graph episodes table (SurrealDB is primary; this is the PG reconciliation mirror).
CREATE TABLE IF NOT EXISTS kg_episodes (
    uuid         TEXT        PRIMARY KEY,
    source       TEXT        NOT NULL,
    description  TEXT        NOT NULL,
    valid_at     TIMESTAMPTZ NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_kg_episodes_valid_at ON kg_episodes (valid_at);

COMMIT;
