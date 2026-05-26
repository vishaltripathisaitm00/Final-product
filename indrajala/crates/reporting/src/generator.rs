// crates/reporting/src/generator.rs — INDRAJĀLA
//! ReportGenerator trait + dispatcher.

use std::collections::HashMap;

use async_trait::async_trait;
use indrajala_core::IndrajalaError;
use indrajala_evidence::EvidenceBundle;
use indrajala_hardening::HardeningReport;
use serde::{Deserialize, Serialize};

use super::template::ReportTemplate;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReportFormat {
    Pdf,
    Xlsx,
    Docx,
    Json,
    Csv,
}

impl ReportFormat {
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
            Self::Xlsx => "xlsx",
            Self::Docx => "docx",
            Self::Json => "json",
            Self::Csv => "csv",
        }
    }

    pub fn mime(&self) -> &'static str {
        match self {
            Self::Pdf => "application/pdf",
            Self::Xlsx => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            Self::Docx => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            Self::Json => "application/json",
            Self::Csv => "text/csv",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ReportArtifact {
    pub format: ReportFormat,
    pub bytes: Vec<u8>,
    pub filename: String,
}

/// All inputs available to a generator.
pub struct ReportContext<'a> {
    pub bundle: &'a EvidenceBundle,
    pub hardening: &'a HardeningReport,
    pub template: &'a ReportTemplate,
}

#[async_trait]
pub trait ReportGenerator: Send + Sync {
    fn format(&self) -> ReportFormat;
    async fn generate(&self, ctx: ReportContext<'_>) -> Result<Vec<u8>, IndrajalaError>;
}

/// Concurrent dispatcher.
pub struct ReportDispatcher {
    generators: HashMap<ReportFormat, Box<dyn ReportGenerator>>,
}

impl ReportDispatcher {
    pub fn new() -> Self {
        let mut d = Self {
            generators: HashMap::new(),
        };
        d.register(Box::new(super::json::JsonGenerator));
        d.register(Box::new(super::csv_report::CsvGenerator));
        d.register(Box::new(super::xlsx::XlsxGenerator));
        d.register(Box::new(super::pdf::PdfGenerator));
        d.register(Box::new(super::docx::DocxGenerator));
        d
    }

    pub fn register(&mut self, gen: Box<dyn ReportGenerator>) {
        self.generators.insert(gen.format(), gen);
    }

    pub async fn generate_all(
        &self,
        formats: &[ReportFormat],
        bundle: &EvidenceBundle,
        hardening: &HardeningReport,
        template: &ReportTemplate,
    ) -> Result<Vec<ReportArtifact>, IndrajalaError> {
        let mut tasks = Vec::with_capacity(formats.len());
        for fmt in formats {
            let Some(gen) = self.generators.get(fmt) else {
                return Err(IndrajalaError::Reporting {
                    format: format!("{fmt:?}"),
                    detail: "no generator registered".into(),
                });
            };
            let ctx = ReportContext {
                bundle,
                hardening,
                template,
            };
            // Generators are `&dyn` so we sequentially await each — this
            // is bounded by len(formats) (<=5). For genuinely parallel
            // execution wrap each generator's data in owned types and
            // spawn tasks; the current sequential model keeps memory
            // bounded and avoids cloning evidence bundles.
            let bytes = gen.generate(ctx).await?;
            tasks.push(ReportArtifact {
                format: *fmt,
                bytes,
                filename: format!("indrajala-report-{}.{}", hardening.run_id, fmt.extension()),
            });
        }
        Ok(tasks)
    }
}

impl Default for ReportDispatcher {
    fn default() -> Self {
        Self::new()
    }
}
