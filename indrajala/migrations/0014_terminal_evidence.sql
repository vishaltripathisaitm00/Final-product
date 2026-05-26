-- 0014_terminal_evidence.sql — INDRAJĀLA
BEGIN;

CREATE TABLE IF NOT EXISTS terminal_evidence_bundles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id      UUID REFERENCES terminal_sessions(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    operator        TEXT NOT NULL,
    node_ids        TEXT[] NOT NULL,
    evidence_count  INTEGER NOT NULL DEFAULT 0,
    blob_key        TEXT NOT NULL,
    tags            JSONB
);

CREATE INDEX idx_terminal_evidence_session  ON terminal_evidence_bundles (session_id);
CREATE INDEX idx_terminal_evidence_operator ON terminal_evidence_bundles (operator);

COMMIT;
