-- 0012_hardening_runs.sql — INDRAJĀLA
BEGIN;

CREATE TYPE hardening_run_status AS ENUM (
    'pending', 'running', 'completed', 'failed', 'rolled_back', 'cancelled'
);

CREATE TABLE IF NOT EXISTS hardening_runs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id          UUID REFERENCES terminal_sessions(id) ON DELETE SET NULL,
    profile_id          TEXT NOT NULL,
    node_ids            TEXT[] NOT NULL,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at        TIMESTAMPTZ,
    compliance_score    REAL,
    status              hardening_run_status NOT NULL DEFAULT 'pending',
    result_json         JSONB,
    initiated_by        TEXT NOT NULL
);

CREATE INDEX idx_hardening_runs_profile ON hardening_runs (profile_id);
CREATE INDEX idx_hardening_runs_started ON hardening_runs (started_at);

COMMIT;
