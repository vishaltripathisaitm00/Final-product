use serde_json::Value;

use crate::models::{CalloutTone, Document, KeyValueItem, Section, SectionBlock};
use crate::IngestedDocument;

/// Deterministic first-pass regeneration pipeline.
///
/// The long-term plan is to route enhancement steps through `model-router`.
/// For the first implementation slice we keep the behavior predictable:
/// parse imported content into the unified AST, apply instruction heuristics,
/// and optionally enrich with live platform context.
#[derive(Debug, Default, Clone)]
pub struct AiPipeline;

#[derive(Debug, Clone, Default)]
pub struct RegenerationContext {
    pub instruction: String,
    pub live_context: Option<Value>,
}

impl RegenerationContext {
    pub fn new(instruction: impl Into<String>) -> Self {
        Self {
            instruction: instruction.into(),
            live_context: None,
        }
    }

    pub fn with_live_context(mut self, live_context: Value) -> Self {
        self.live_context = Some(live_context);
        self
    }
}

impl AiPipeline {
    pub fn regenerate(
        &self,
        imported: &IngestedDocument,
        context: &RegenerationContext,
    ) -> Document {
        let base_title = imported.title.trim();
        let title = if base_title.is_empty() {
            "Imported Document"
        } else {
            base_title
        };

        let mut document = if let Some(markdown) = &imported.markdown {
            Document::from_markdown(title, markdown)
        } else {
            Document::from_plain_text(title, &imported.plain_text)
        };

        let instruction = context.instruction.trim();
        let instruction_lower = instruction.to_ascii_lowercase();

        document = document
            .with_metadata("source_format", &imported.source_format)
            .with_metadata("regeneration_instruction", instruction);

        if let Some(summary) = summarize_text(&document.to_plain_text()) {
            document = document.with_summary(summary);
        }

        if instruction_lower.contains("audit") || instruction_lower.contains("compliance") {
            document = document.with_classification("CONFIDENTIAL");
            document.prepend_section(Section::new("Cover Note").add_block(SectionBlock::callout(
                CalloutTone::Info,
                Some("Formal audit letter"),
                format!(
                    "This regenerated document follows the request: {}.",
                    context.instruction
                ),
            )));
        }

        if instruction_lower.contains("formal") || instruction_lower.contains("letter") {
            document.prepend_section(Section::new("Executive Framing").add_block(
                SectionBlock::paragraph(
                    "Prepared in formal language for stakeholder review and archival use.",
                ),
            ));
        }

        if instruction_lower.contains("summarize") || instruction_lower.contains("one-page") {
            condense_document(&mut document);
        }

        if let Some(live_context) = &context.live_context {
            let section = live_context_section(live_context);
            document.add_section_mut(section);
        }

        document
    }
}

fn summarize_text(text: &str) -> Option<String> {
    let clean = text
        .split_whitespace()
        .take(40)
        .collect::<Vec<_>>()
        .join(" ");
    if clean.is_empty() {
        None
    } else {
        Some(clean)
    }
}

fn condense_document(document: &mut Document) {
    if document.sections.len() > 3 {
        document.sections.truncate(3);
    }
    for section in &mut document.sections {
        if section.blocks.len() > 3 {
            section.blocks.truncate(3);
        }
    }
}

fn live_context_section(value: &Value) -> Section {
    match value {
        Value::Object(map) => {
            let pairs = map
                .iter()
                .map(|(key, value)| KeyValueItem::new(key, stringify_value(value)))
                .collect::<Vec<_>>();
            Section::new("Live Platform Context").add_block(SectionBlock::key_values(pairs))
        }
        _ => Section::new("Live Platform Context").add_block(SectionBlock::code(
            Some("json"),
            serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string()),
        )),
    }
}

fn stringify_value(value: &Value) -> String {
    match value {
        Value::Null => "null".to_string(),
        Value::Bool(v) => v.to_string(),
        Value::Number(v) => v.to_string(),
        Value::String(v) => v.clone(),
        other => serde_json::to_string(other).unwrap_or_else(|_| other.to_string()),
    }
}
