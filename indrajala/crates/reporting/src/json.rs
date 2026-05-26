// crates/reporting/src/json.rs — INDRAJĀLA
use async_trait::async_trait;
use indrajala_core::IndrajalaError;
use serde::Serialize;

use crate::generator::{ReportContext, ReportFormat, ReportGenerator};

pub struct JsonGenerator;

#[derive(Serialize)]
struct Combined<'a> {
    template: &'a crate::template::ReportTemplate,
    bundle: &'a indrajala_evidence::EvidenceBundle,
    hardening: &'a indrajala_hardening::HardeningReport,
}

#[async_trait]
impl ReportGenerator for JsonGenerator {
    fn format(&self) -> ReportFormat {
        ReportFormat::Json
    }

    async fn generate(&self, ctx: ReportContext<'_>) -> Result<Vec<u8>, IndrajalaError> {
        let combined = Combined {
            template: ctx.template,
            bundle: ctx.bundle,
            hardening: ctx.hardening,
        };
        serde_json::to_vec_pretty(&combined).map_err(|e| IndrajalaError::Reporting {
            format: "json".into(),
            detail: e.to_string(),
        })
    }
}
