-- 0009_ssh_connections.sql — INDRAJĀLA
BEGIN;

CREATE TYPE ssh_auth_type AS ENUM ('password', 'key', 'agent');

CREATE TABLE IF NOT EXISTS ssh_connections (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    host            TEXT NOT NULL,
    port            INTEGER NOT NULL DEFAULT 22,
    username        TEXT NOT NULL,
    auth_type       ssh_auth_type NOT NULL,
    auth_payload_enc BYTEA,  -- AES-256-GCM (nonce || ciphertext)
    created_by      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used       TIMESTAMPTZ
);

CREATE INDEX idx_ssh_connections_host ON ssh_connections (host);
CREATE INDEX idx_ssh_connections_created_by ON ssh_connections (created_by);

COMMIT;
