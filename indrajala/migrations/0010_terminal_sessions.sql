-- 0010_terminal_sessions.sql — INDRAJĀLA
BEGIN;

CREATE TYPE terminal_session_status AS ENUM ('active', 'idle', 'closed', 'failed');

CREATE TABLE IF NOT EXISTS terminal_sessions (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ssh_connection_id  UUID REFERENCES ssh_connections(id) ON DELETE SET NULL,
    node_id            TEXT NOT NULL,
    platform           TEXT NOT NULL,
    started_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at           TIMESTAMPTZ,
    operator           TEXT NOT NULL,
    command_count      INTEGER NOT NULL DEFAULT 0,
    status             terminal_session_status NOT NULL DEFAULT 'active',
    recording_blob_key TEXT
);

CREATE INDEX idx_terminal_sessions_operator ON terminal_sessions (operator);
CREATE INDEX idx_terminal_sessions_node     ON terminal_sessions (node_id);

COMMIT;
