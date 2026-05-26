// crates/reporting/src/csv_report.rs — INDRAJĀLA
//! Flat-table CSV: one row per HardeningStepResult.

use async_trait::async_trait;
use indrajala_core::IndrajalaError;

use crate::generator::{ReportContext, ReportFormat, ReportGenerator};

pub struct CsvGenerator;

#[async_trait]
impl ReportGenerator for CsvGenerator {
    fn format(&self) -> ReportFormat {
        ReportFormat::Csv
    }

    async fn generate(&self, ctx: ReportContext<'_>) -> Result<Vec<u8>, IndrajalaError> {
        let mut buf = Vec::with_capacity(4096);
        {
            let mut wtr = csv::Writer::from_writer(&mut buf);
            wtr.write_record([
                "run_id",
                "profile_id",
                "node_id",
                "step_id",
                "status",
                "duration_ms",
                "message",
                "failed_command",
                "backup_id",
            ])
            .map_err(|e| IndrajalaError::Reporting {
                format: "csv".into(),
                detail: e.to_string(),
            })?;
            for step in &ctx.hardening.steps {
                wtr.write_record([
                    ctx.hardening.run_id.to_string(),
                    ctx.hardening.profile_id.clone(),
                    ctx.hardening.node_id.clone(),
                    step.step_id.clone(),
                    format!("{:?}", step.status),
                    step.duration_ms.to_string(),
                    step.message.clone(),
                    step.failed_command.clone().unwrap_or_default(),
                    step.backup_id.map(|i| i.to_string()).unwrap_or_default(),
                ])
                .map_err(|e| IndrajalaError::Reporting {
                    format: "csv".into(),
                    detail: e.to_string(),
                })?;
            }
            wtr.flush().map_err(|e| IndrajalaError::Reporting {
                format: "csv".into(),
                detail: e.to_string(),
            })?;
        }
        Ok(buf)
    }
}
