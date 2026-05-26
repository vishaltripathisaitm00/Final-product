// crates/reporting/src/lib.rs — INDRAJĀLA
//! Reporting engine: PDF / XLSX / DOCX / JSON / CSV.
//!
//! Each generator implements the [`generator::ReportGenerator`] trait and is
//! registered in the [`generator::ReportDispatcher`]. Generation across
//! formats runs concurrently. Output bytes are returned to the caller; storage
//! is the caller's responsibility (typically [`store::ReportStore`]).

pub mod csv_report;
pub mod docx;
pub mod generator;
pub mod json;
pub mod pdf;
pub mod store;
pub mod template;
pub mod xlsx;

pub use generator::{
    ReportArtifact, ReportContext, ReportDispatcher, ReportFormat, ReportGenerator,
};
pub use store::ReportStore;
pub use template::ReportTemplate;

#[cfg(test)]
mod tests {
    use std::error::Error;
    use std::sync::Arc;

    use chrono::Utc;
    use indrajala_evidence::{Evidence, EvidenceBundle};
    use indrajala_hardening::{HardeningReport, HardeningStepResult, StepStatus};
    use indrajala_storage::IndrajalaStorage;
    use uuid::Uuid;

    use super::*;

    fn sample_bundle() -> EvidenceBundle {
        let session_id = Uuid::new_v4();
        let mut bundle = EvidenceBundle::new(session_id, "operator");
        bundle.touch_node("node-a");
        bundle.push(Evidence::TerminalLog {
            content: "kubectl get pods".to_string(),
            timestamp: Utc::now(),
        });
        bundle.push(Evidence::FileHash {
            path: "/etc/ssh/sshd_config".to_string(),
            sha256: "a".repeat(64),
            timestamp: Utc::now(),
        });
        bundle
    }

    fn sample_hardening() -> HardeningReport {
        let now = Utc::now();
        HardeningReport {
            run_id: Uuid::new_v4(),
            profile_id: "cis-k8s-control-plane".to_string(),
            node_id: "node-a".to_string(),
            started_at: now,
            completed_at: now,
            steps: vec![
                HardeningStepResult {
                    step_id: "disable-root-login".to_string(),
                    status: StepStatus::Passed,
                    message: "sshd_config updated".to_string(),
                    backup_id: Some(Uuid::new_v4()),
                    duration_ms: 42,
                    failed_command: None,
                },
                HardeningStepResult {
                    step_id: "audit-policy".to_string(),
                    status: StepStatus::PartiallyPassed,
                    message: "one warning retained for manual review".to_string(),
                    backup_id: None,
                    duration_ms: 17,
                    failed_command: Some("systemctl reload auditd".to_string()),
                },
            ],
            compliance_score: 87.5,
            total_checks: 8,
            passed_checks: 7,
        }
    }

    #[tokio::test]
    async fn dispatcher_generates_all_report_formats() -> Result<(), Box<dyn Error>> {
        let bundle = sample_bundle();
        let hardening = sample_hardening();
        let template = ReportTemplate::default();
        let dispatcher = ReportDispatcher::new();
        let artifacts = dispatcher
            .generate_all(
                &[
                    ReportFormat::Json,
                    ReportFormat::Csv,
                    ReportFormat::Pdf,
                    ReportFormat::Docx,
                    ReportFormat::Xlsx,
                ],
                &bundle,
                &hardening,
                &template,
            )
            .await?;

        assert_eq!(artifacts.len(), 5);
        let json = artifacts
            .iter()
            .find(|artifact| artifact.format == ReportFormat::Json)
            .expect("json artifact");
        assert!(String::from_utf8(json.bytes.clone())?.contains("cis-k8s-control-plane"));

        let csv = artifacts
            .iter()
            .find(|artifact| artifact.format == ReportFormat::Csv)
            .expect("csv artifact");
        let csv_text = String::from_utf8(csv.bytes.clone())?;
        assert!(csv_text.contains("run_id,profile_id,node_id"));
        assert!(csv_text.contains("disable-root-login"));

        let pdf = artifacts
            .iter()
            .find(|artifact| artifact.format == ReportFormat::Pdf)
            .expect("pdf artifact");
        assert!(pdf.bytes.starts_with(b"%PDF-1.4"));

        let docx = artifacts
            .iter()
            .find(|artifact| artifact.format == ReportFormat::Docx)
            .expect("docx artifact");
        assert!(docx.bytes.starts_with(b"PK"));

        let xlsx = artifacts
            .iter()
            .find(|artifact| artifact.format == ReportFormat::Xlsx)
            .expect("xlsx artifact");
        assert!(xlsx.bytes.starts_with(b"PK"));
        assert!(artifacts.iter().all(|artifact| {
            artifact.filename.contains(&hardening.run_id.to_string())
                && artifact.filename.ends_with(artifact.format.extension())
        }));
        Ok(())
    }

    #[test]
    fn report_format_metadata_is_stable() {
        assert_eq!(ReportFormat::Pdf.extension(), "pdf");
        assert_eq!(ReportFormat::Xlsx.extension(), "xlsx");
        assert_eq!(ReportFormat::Docx.extension(), "docx");
        assert_eq!(ReportFormat::Json.extension(), "json");
        assert_eq!(ReportFormat::Csv.extension(), "csv");
        assert_eq!(ReportFormat::Pdf.mime(), "application/pdf");
        assert_eq!(ReportFormat::Csv.mime(), "text/csv");
    }

    #[test]
    fn report_store_roundtrips_artifacts_and_share_tokens() -> Result<(), Box<dyn Error>> {
        let storage = Arc::new(IndrajalaStorage::new_temp()?);
        let root = std::env::temp_dir().join(format!("indrajala-report-test-{}", Uuid::new_v4()));
        let store = ReportStore::new(storage, root.clone())?;
        let artifact = ReportArtifact {
            format: ReportFormat::Json,
            bytes: br#"{"ok":true}"#.to_vec(),
            filename: "report.json".to_string(),
        };
        let run_id = Uuid::new_v4();
        let session_id = Uuid::new_v4();

        let saved = store.save(artifact, Some(run_id), Some(session_id))?;
        assert_eq!(saved.format, ReportFormat::Json);
        assert_eq!(saved.size_bytes, 11);
        assert_eq!(saved.run_id, Some(run_id));

        let (loaded, bytes) = store.read(saved.id)?;
        assert_eq!(loaded.id, saved.id);
        assert_eq!(bytes, br#"{"ok":true}"#);

        let token = store.mint_share_token(saved.id)?;
        assert_eq!(store.lookup_by_token(&token), Some(saved.id));
        assert_eq!(store.list().len(), 1);

        store.delete(saved.id)?;
        assert!(store.read(saved.id).is_err());
        assert_eq!(store.lookup_by_token(&token), None);
        let _ = std::fs::remove_dir_all(root);
        Ok(())
    }
}
