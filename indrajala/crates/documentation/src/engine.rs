use std::path::Path;
use std::sync::Arc;

use indrajala_core::IndrajalaError;
use indrajala_storage::IndrajalaStorage;

use crate::ai_pipeline::{AiPipeline, RegenerationContext};
use crate::formats::{render_document, ArtifactFormat, RenderOptions};
use crate::ingestion::{ingest_path, IngestedDocument};
use crate::models::{DiagramDialect, Document, SectionBlock};
use crate::storage::{DocumentRecord, DocumentStore};

#[derive(Debug, Clone)]
pub struct GeneratedArtifact {
    pub format: ArtifactFormat,
    pub bytes: Vec<u8>,
    pub filename: String,
}

#[derive(Default, Clone)]
pub struct DocumentEngine {
    ai_pipeline: AiPipeline,
    store: Option<Arc<DocumentStore>>,
}

impl DocumentEngine {
    pub fn with_store(
        storage: Arc<IndrajalaStorage>,
        artifact_root: impl Into<std::path::PathBuf>,
    ) -> Result<Self, IndrajalaError> {
        let store = Arc::new(DocumentStore::new(storage, artifact_root.into())?);
        Ok(Self {
            ai_pipeline: AiPipeline,
            store: Some(store),
        })
    }

    pub fn store(&self) -> Option<&Arc<DocumentStore>> {
        self.store.as_ref()
    }

    pub fn import_path(&self, path: &Path) -> Result<IngestedDocument, IndrajalaError> {
        ingest_path(path)
    }

    pub fn regenerate(
        &self,
        imported: &IngestedDocument,
        context: &RegenerationContext,
    ) -> Document {
        self.ai_pipeline.regenerate(imported, context)
    }

    pub fn render(
        &self,
        document: &Document,
        format: ArtifactFormat,
        options: &RenderOptions,
    ) -> Result<GeneratedArtifact, IndrajalaError> {
        let resolved = self.resolve_diagrams(document)?;
        let bytes = render_document(&resolved, format, options)?;
        Ok(GeneratedArtifact {
            format,
            filename: build_filename(&resolved.title, format),
            bytes,
        })
    }

    pub fn render_and_store(
        &self,
        document: &Document,
        format: ArtifactFormat,
        options: &RenderOptions,
        source_instruction: Option<String>,
    ) -> Result<DocumentRecord, IndrajalaError> {
        let artifact = self.render(document, format, options)?;
        let store = self
            .store
            .as_ref()
            .ok_or_else(|| IndrajalaError::Storage("document store not configured".to_string()))?;
        store.save(
            artifact,
            &document.title,
            &document.classification,
            source_instruction,
        )
    }

    fn resolve_diagrams(&self, document: &Document) -> Result<Document, IndrajalaError> {
        let mut resolved = document.clone();
        for section in &mut resolved.sections {
            for block in &mut section.blocks {
                if let SectionBlock::Diagram(diagram) = block {
                    if diagram.rendered_svg.is_none() {
                        diagram.rendered_svg = Some(match diagram.dialect {
                            DiagramDialect::Mermaid => {
                                crate::diagrams::mermaid::render_mermaid_svg(&diagram.source)?
                            }
                            DiagramDialect::Svg => diagram.source.clone(),
                        });
                    }
                }
            }
        }
        Ok(resolved)
    }
}

fn build_filename(title: &str, format: ArtifactFormat) -> String {
    let slug = title
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .split('-')
        .filter(|segment| !segment.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    format!(
        "{}.{}",
        if slug.is_empty() { "document" } else { &slug },
        format.extension()
    )
}
