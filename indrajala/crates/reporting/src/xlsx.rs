// crates/reporting/src/xlsx.rs — INDRAJĀLA
//! Excel report — six sheets: Summary, Commands, Compliance, Evidence, Audit, Raw Data.

use async_trait::async_trait;
use indrajala_core::IndrajalaError;
use rust_xlsxwriter::{Color, Format, FormatBorder, Workbook};

use crate::generator::{ReportContext, ReportFormat, ReportGenerator};

pub struct XlsxGenerator;

#[async_trait]
impl ReportGenerator for XlsxGenerator {
    fn format(&self) -> ReportFormat {
        ReportFormat::Xlsx
    }

    async fn generate(&self, ctx: ReportContext<'_>) -> Result<Vec<u8>, IndrajalaError> {
        let mut wb = Workbook::new();

        let header = Format::new()
            .set_bold()
            .set_background_color(Color::RGB(0x0A1F44))
            .set_font_color(Color::White)
            .set_border(FormatBorder::Thin);
        let pass = Format::new().set_background_color(Color::RGB(0xE8F5E9));
        let fail = Format::new().set_background_color(Color::RGB(0xFFEBEE));
        let warn = Format::new().set_background_color(Color::RGB(0xFFF8E1));

        // — Summary —
        {
            let s = wb.add_worksheet().set_name("Summary").map_err(rep_err)?;
            s.write_string_with_format(0, 0, "Field", &header)
                .map_err(rep_err)?;
            s.write_string_with_format(0, 1, "Value", &header)
                .map_err(rep_err)?;
            let rows: Vec<(&str, String)> = vec![
                ("Run ID", ctx.hardening.run_id.to_string()),
                ("Profile", ctx.hardening.profile_id.clone()),
                ("Node", ctx.hardening.node_id.clone()),
                ("Started", ctx.hardening.started_at.to_rfc3339()),
                ("Completed", ctx.hardening.completed_at.to_rfc3339()),
                ("Steps Total", ctx.hardening.steps.len().to_string()),
                (
                    "Compliance Score",
                    format!("{:.2}%", ctx.hardening.compliance_score),
                ),
                (
                    "Checks Passed",
                    format!(
                        "{}/{}",
                        ctx.hardening.passed_checks, ctx.hardening.total_checks
                    ),
                ),
            ];
            for (i, (k, v)) in rows.iter().enumerate() {
                let r = (i + 1) as u32;
                s.write_string(r, 0, *k).map_err(rep_err)?;
                s.write_string(r, 1, v).map_err(rep_err)?;
            }
        }

        // — Commands / Steps —
        {
            let s = wb.add_worksheet().set_name("Commands").map_err(rep_err)?;
            for (i, h) in [
                "Step ID",
                "Status",
                "Duration (ms)",
                "Message",
                "Failed Command",
                "Backup ID",
            ]
            .iter()
            .enumerate()
            {
                s.write_string_with_format(0, i as u16, *h, &header)
                    .map_err(rep_err)?;
            }
            for (i, step) in ctx.hardening.steps.iter().enumerate() {
                let r = (i + 1) as u32;
                let fmt = match format!("{:?}", step.status).as_str() {
                    "Passed" | "PartiallyPassed" => &pass,
                    "Failed" | "RolledBack" | "Rejected" => &fail,
                    _ => &warn,
                };
                s.write_string_with_format(r, 0, &step.step_id, fmt)
                    .map_err(rep_err)?;
                s.write_string_with_format(r, 1, format!("{:?}", step.status), fmt)
                    .map_err(rep_err)?;
                s.write_number_with_format(r, 2, step.duration_ms as f64, fmt)
                    .map_err(rep_err)?;
                s.write_string_with_format(r, 3, &step.message, fmt)
                    .map_err(rep_err)?;
                s.write_string_with_format(r, 4, step.failed_command.as_deref().unwrap_or(""), fmt)
                    .map_err(rep_err)?;
                s.write_string_with_format(
                    r,
                    5,
                    step.backup_id.map(|i| i.to_string()).unwrap_or_default(),
                    fmt,
                )
                .map_err(rep_err)?;
            }
        }

        // — Evidence —
        {
            let s = wb.add_worksheet().set_name("Evidence").map_err(rep_err)?;
            for (i, h) in ["Index", "Kind", "Detail"].iter().enumerate() {
                s.write_string_with_format(0, i as u16, *h, &header)
                    .map_err(rep_err)?;
            }
            for (i, ev) in ctx.bundle.evidence.iter().enumerate() {
                let r = (i + 1) as u32;
                let (kind, detail) = match ev {
                    indrajala_evidence::Evidence::TerminalLog { content, .. } => {
                        ("TerminalLog", content.chars().take(200).collect::<String>())
                    }
                    indrajala_evidence::Evidence::Screenshot { label, .. } => {
                        ("Screenshot", label.clone())
                    }
                    indrajala_evidence::Evidence::StateSnapshot { node_id, .. } => {
                        ("StateSnapshot", node_id.clone())
                    }
                    indrajala_evidence::Evidence::CommandResult { result } => {
                        ("CommandResult", result.command.clone())
                    }
                    indrajala_evidence::Evidence::FileHash { path, sha256, .. } => {
                        ("FileHash", format!("{path}={sha256}"))
                    }
                    indrajala_evidence::Evidence::AuditNote { operator, note, .. } => {
                        ("AuditNote", format!("{operator}: {note}"))
                    }
                };
                s.write_number(r, 0, (i + 1) as f64).map_err(rep_err)?;
                s.write_string(r, 1, kind).map_err(rep_err)?;
                s.write_string(r, 2, &detail).map_err(rep_err)?;
            }
        }

        let bytes = wb.save_to_buffer().map_err(rep_err)?;
        Ok(bytes)
    }
}

fn rep_err<E: std::fmt::Display>(e: E) -> IndrajalaError {
    IndrajalaError::Reporting {
        format: "xlsx".into(),
        detail: e.to_string(),
    }
}
