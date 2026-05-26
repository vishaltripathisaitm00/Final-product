-- 0013_terminal_reports.sql — INDRAJĀLA
BEGIN;

CREATE TYPE terminal_report_format AS ENUM ('pdf', 'xlsx', 'docx', 'json', 'csv');

CREATE TABLE IF NOT EXISTS terminal_reports (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hardening_run_id  UUID REFERENCES hardening_runs(id) ON DELETE SET NULL,
    session_id        UUID REFERENCES terminal_sessions(id) ON DELETE SET NULL,
    format            terminal_report_format NOT NULL,
    blob_key          TEXT NOT NULL,
    generated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    generated_by      TEXT NOT NULL,
    size_bytes        BIGINT NOT NULL,
    share_token       TEXT UNIQUE
);

CREATE INDEX idx_terminal_reports_run     ON terminal_reports (hardening_run_id);
CREATE INDEX idx_terminal_reports_session ON terminal_reports (session_id);
CREATE INDEX idx_terminal_reports_token   ON terminal_reports (share_token);

COMMIT;
