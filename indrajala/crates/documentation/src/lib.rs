//! Documentation and report-generation orchestration for INDRAJĀLA.
//!
//! This crate is the foundation layer for the broader documentation engine
//! described in `DOC_ENGINE_PLAN.md`: a unified document AST, import/export
//! wrappers over the vetted `doc-repo` engines, diagram rendering, a pragmatic
//! regeneration pipeline, and a persistent document store.

pub mod ai_pipeline;
pub mod bundle;
pub mod diagrams;
pub mod engine;
pub mod formats;
pub mod ingestion;
pub mod models;
pub mod storage;

pub use ai_pipeline::{AiPipeline, RegenerationContext};
pub use bundle::{
    export_disconnected_bundle, BundleEntry, DocBundle, FineTuneExample, FineTuneExporter,
    FineTuneMessage,
};
pub use engine::{DocumentEngine, GeneratedArtifact};
pub use formats::{ArtifactFormat, PdfBackend, RenderOptions};
pub use ingestion::IngestedDocument;
pub use models::{
    CalloutTone, DiagramAsset, DiagramDialect, Document, DocumentTemplate, KeyValueItem,
    MetricCard, Section, SectionBlock,
};
pub use storage::{DocumentRecord, DocumentStore};

#[cfg(test)]
mod tests {
    use std::error::Error;

    use serde_json::json;

    use crate::diagrams::c4::PlatformNode;
    use crate::engine::DocumentEngine;
    use crate::formats::{ArtifactFormat, PdfBackend, RenderOptions};
    use crate::models::{CalloutTone, Document, KeyValueItem, MetricCard, Section, SectionBlock};

    fn sample_document() -> Document {
        let diagram = crate::diagrams::c4::render_platform_overview(
            "Production Cluster",
            vec![
                PlatformNode::new("prod_cluster", "Production Cluster", "cluster"),
                PlatformNode::new("payments_api", "Payments API", "service"),
            ],
        )
        .expect("diagram");

        Document::new("Production Cluster HLD")
            .with_summary("High-level architecture view for the current production environment.")
            .with_classification("CONFIDENTIAL")
            .with_metadata("owner", "platform-engineering")
            .add_section(
                Section::new("Overview")
                    .add_block(SectionBlock::paragraph(
                        "INDRAJĀLA assembled this document from structured platform context.",
                    ))
                    .add_block(SectionBlock::bullet_list(vec![
                        "Document engine wired to local doc-repo crates.",
                        "Architecture diagram rendered air-gapped via mermaid-rs.",
                    ]))
                    .add_block(SectionBlock::metrics(vec![
                        MetricCard::new("Readiness", "92").with_score(92),
                        MetricCard::new("Active Services", "27").with_score(78),
                    ])),
            )
            .add_section(
                Section::new("Topology")
                    .add_block(SectionBlock::Diagram(diagram))
                    .add_block(SectionBlock::table(
                        vec!["Component", "Tier", "Owner"],
                        vec![
                            vec!["Payments API", "Service", "Platform"],
                            vec!["Postgres", "Data", "DBA"],
                        ],
                    ))
                    .add_block(SectionBlock::callout(
                        CalloutTone::Info,
                        Some("Operational note"),
                        "Traffic enters through the cluster ingress before reaching the service mesh.",
                    )),
            )
            .add_section(
                Section::new("Metadata").add_block(SectionBlock::key_values(vec![
                    KeyValueItem::new("Region", "us-east-1"),
                    KeyValueItem::new("Environment", "production"),
                ])),
            )
    }

    #[test]
    fn document_roundtrips_through_markdown_parser() {
        let document = sample_document();
        let markdown = document.to_markdown();
        let reparsed = Document::from_markdown("Roundtrip", &markdown);
        let plain = reparsed.to_plain_text();
        assert!(plain.contains("Production Cluster"));
        assert!(plain.contains("Payments API"));
    }

    #[test]
    fn c4_diagram_renders_svg() -> Result<(), Box<dyn Error>> {
        let diagram = crate::diagrams::c4::render_platform_overview(
            "Topology",
            vec![
                PlatformNode::new("aether", "AETHER", "dashboard"),
                PlatformNode::new("oracle", "NARADA", "model"),
            ],
        )?;
        assert!(diagram
            .rendered_svg
            .as_deref()
            .unwrap_or_default()
            .contains("<svg"));
        Ok(())
    }

    #[test]
    fn heuristic_regeneration_enriches_with_live_context() {
        let imported = crate::ingestion::IngestedDocument {
            title: "Audit Input".to_string(),
            source_format: "markdown".to_string(),
            source_path: None,
            plain_text: "Original audit notes.".to_string(),
            markdown: Some("# Audit Input\n\nOriginal audit notes.".to_string()),
            html: None,
            metadata: Default::default(),
        };
        let regenerated = crate::ai_pipeline::AiPipeline.regenerate(
            &imported,
            &crate::ai_pipeline::RegenerationContext::new(
                "Summarize this into a formal audit letter and enrich it",
            )
            .with_live_context(json!({
                "cluster": "prod-us-east-1",
                "open_findings": 3
            })),
        );
        let plain = regenerated.to_plain_text();
        assert!(plain.contains("formal audit letter"));
        assert!(plain.contains("prod-us-east-1"));
    }

    #[test]
    fn engine_renders_all_primary_formats() -> Result<(), Box<dyn Error>> {
        let engine = DocumentEngine::default();
        let document = sample_document();

        let pdf = engine.render(
            &document,
            ArtifactFormat::Pdf,
            &RenderOptions::default().with_pdf_backend(PdfBackend::Ironpress),
        )?;
        assert!(pdf.bytes.starts_with(b"%PDF"));

        let docx = engine.render(&document, ArtifactFormat::Docx, &RenderOptions::default())?;
        assert!(docx.bytes.starts_with(b"PK"));

        let xlsx = engine.render(&document, ArtifactFormat::Xlsx, &RenderOptions::default())?;
        assert!(xlsx.bytes.starts_with(b"PK"));

        let pptx = engine.render(&document, ArtifactFormat::Pptx, &RenderOptions::default())?;
        assert!(pptx.bytes.starts_with(b"PK"));

        let html = engine.render(&document, ArtifactFormat::Html, &RenderOptions::default())?;
        let html_text = String::from_utf8(html.bytes)?;
        assert!(html_text.contains("<html"));
        assert!(html_text.contains("Production Cluster HLD"));

        Ok(())
    }

    #[test]
    fn document_store_roundtrips_saved_artifacts() -> Result<(), Box<dyn Error>> {
        let storage = std::sync::Arc::new(indrajala_storage::IndrajalaStorage::new_temp()?);
        let root = tempfile::tempdir()?;
        let store = crate::storage::DocumentStore::new(storage, root.path().to_path_buf())?;
        let engine = DocumentEngine::default();
        let artifact = engine.render(
            &sample_document(),
            ArtifactFormat::Markdown,
            &RenderOptions::default(),
        )?;

        let saved = store.save(
            artifact,
            "Production Cluster HLD",
            "CONFIDENTIAL",
            Some("seed import".to_string()),
        )?;
        let (_, bytes) = store.read(saved.id)?;
        assert!(String::from_utf8(bytes)?.contains("Production Cluster HLD"));
        assert_eq!(store.list().len(), 1);
        Ok(())
    }
}
