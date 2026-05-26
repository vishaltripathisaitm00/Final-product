-- 0011_terminal_backups.sql — INDRAJĀLA
BEGIN;

CREATE TYPE terminal_backup_trigger AS ENUM (
    'pre_hardening', 'pre_command_execution', 'pre_package_change', 'manual'
);
CREATE TYPE terminal_backup_status AS ENUM ('valid', 'used', 'deleted', 'corrupt');

CREATE TABLE IF NOT EXISTS terminal_backups (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id         TEXT NOT NULL,
    session_id      UUID REFERENCES terminal_sessions(id) ON DELETE SET NULL,
    trigger_type    terminal_backup_trigger NOT NULL,
    trigger_detail  JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    blob_key        TEXT NOT NULL,
    file_count      INTEGER NOT NULL,
    total_bytes     BIGINT NOT NULL,
    checksum        TEXT NOT NULL,
    status          terminal_backup_status NOT NULL DEFAULT 'valid'
);

CREATE INDEX idx_terminal_backups_node       ON terminal_backups (node_id);
CREATE INDEX idx_terminal_backups_session    ON terminal_backups (session_id);
CREATE INDEX idx_terminal_backups_created_at ON terminal_backups (created_at);

COMMIT;
