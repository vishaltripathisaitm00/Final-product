use serde::{Deserialize, Serialize};

use super::diagram::DiagramAsset;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Section {
    pub heading: String,
    pub level: u8,
    pub blocks: Vec<SectionBlock>,
}

impl Section {
    pub fn new(heading: impl Into<String>) -> Self {
        Self {
            heading: heading.into(),
            level: 2,
            blocks: Vec::new(),
        }
    }

    pub fn with_level(mut self, level: u8) -> Self {
        self.level = level.clamp(1, 6);
        self
    }

    pub fn add_block(mut self, block: SectionBlock) -> Self {
        self.blocks.push(block);
        self
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CalloutTone {
    Info,
    Warning,
    Error,
    Success,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeyValueItem {
    pub key: String,
    pub value: String,
}

impl KeyValueItem {
    pub fn new(key: impl Into<String>, value: impl Into<String>) -> Self {
        Self {
            key: key.into(),
            value: value.into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetricCard {
    pub label: String,
    pub value: String,
    pub score: Option<u32>,
}

impl MetricCard {
    pub fn new(label: impl Into<String>, value: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            value: value.into(),
            score: None,
        }
    }

    pub fn with_score(mut self, score: u32) -> Self {
        self.score = Some(score.min(100));
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum SectionBlock {
    Paragraph {
        text: String,
    },
    BulletList {
        items: Vec<String>,
    },
    KeyValues {
        pairs: Vec<KeyValueItem>,
    },
    Table {
        headers: Vec<String>,
        rows: Vec<Vec<String>>,
    },
    Diagram(DiagramAsset),
    Callout {
        tone: CalloutTone,
        title: Option<String>,
        body: String,
    },
    Metrics {
        items: Vec<MetricCard>,
    },
    Code {
        language: Option<String>,
        code: String,
    },
}

impl SectionBlock {
    pub fn paragraph(text: impl Into<String>) -> Self {
        Self::Paragraph { text: text.into() }
    }

    pub fn bullet_list(items: Vec<impl Into<String>>) -> Self {
        Self::BulletList {
            items: items.into_iter().map(Into::into).collect(),
        }
    }

    pub fn key_values(items: Vec<KeyValueItem>) -> Self {
        Self::KeyValues { pairs: items }
    }

    pub fn table(headers: Vec<impl Into<String>>, rows: Vec<Vec<impl Into<String>>>) -> Self {
        Self::Table {
            headers: headers.into_iter().map(Into::into).collect(),
            rows: rows
                .into_iter()
                .map(|row| row.into_iter().map(Into::into).collect())
                .collect(),
        }
    }

    pub fn callout(
        tone: CalloutTone,
        title: Option<impl Into<String>>,
        body: impl Into<String>,
    ) -> Self {
        Self::Callout {
            tone,
            title: title.map(Into::into),
            body: body.into(),
        }
    }

    pub fn metrics(items: Vec<MetricCard>) -> Self {
        Self::Metrics { items }
    }

    pub fn code(language: Option<impl Into<String>>, code: impl Into<String>) -> Self {
        Self::Code {
            language: language.map(Into::into),
            code: code.into(),
        }
    }
}
