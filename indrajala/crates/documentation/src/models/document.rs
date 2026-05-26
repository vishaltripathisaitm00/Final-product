use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::{Section, SectionBlock};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Document {
    pub id: Uuid,
    pub title: String,
    pub subtitle: Option<String>,
    pub summary: Option<String>,
    pub classification: String,
    pub created_at: DateTime<Utc>,
    pub metadata: BTreeMap<String, String>,
    pub sections: Vec<Section>,
}

impl Document {
    pub fn new(title: impl Into<String>) -> Self {
        Self {
            id: Uuid::new_v4(),
            title: title.into(),
            subtitle: None,
            summary: None,
            classification: "INTERNAL".to_string(),
            created_at: Utc::now(),
            metadata: BTreeMap::new(),
            sections: Vec::new(),
        }
    }

    pub fn with_subtitle(mut self, subtitle: impl Into<String>) -> Self {
        self.subtitle = Some(subtitle.into());
        self
    }

    pub fn with_summary(mut self, summary: impl Into<String>) -> Self {
        self.summary = Some(summary.into());
        self
    }

    pub fn with_classification(mut self, classification: impl Into<String>) -> Self {
        self.classification = classification.into();
        self
    }

    pub fn with_metadata(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.metadata.insert(key.into(), value.into());
        self
    }

    pub fn add_section(mut self, section: Section) -> Self {
        self.sections.push(section);
        self
    }

    pub fn prepend_section(&mut self, section: Section) {
        self.sections.insert(0, section);
    }

    pub fn add_section_mut(&mut self, section: Section) {
        self.sections.push(section);
    }

    pub fn from_plain_text(title: impl Into<String>, text: &str) -> Self {
        let mut document = Self::new(title);
        let blocks = text
            .split("\n\n")
            .map(str::trim)
            .filter(|chunk| !chunk.is_empty())
            .map(SectionBlock::paragraph)
            .collect::<Vec<_>>();
        if blocks.is_empty() {
            document.sections.push(Section::new("Overview"));
        } else {
            document.sections.push(Section {
                heading: "Overview".to_string(),
                level: 2,
                blocks,
            });
        }
        document
    }

    pub fn from_markdown(title: impl Into<String>, markdown: &str) -> Self {
        let mut document = Self::new(title);
        let mut sections: Vec<Section> = Vec::new();
        let mut current = Section {
            heading: String::new(),
            level: 2,
            blocks: Vec::new(),
        };
        let mut paragraph_lines: Vec<String> = Vec::new();
        let mut bullet_lines: Vec<String> = Vec::new();
        let mut table_lines: Vec<String> = Vec::new();
        let mut code_language: Option<String> = None;
        let mut code_lines: Vec<String> = Vec::new();
        let mut in_code_block = false;

        for raw_line in markdown.lines().chain(std::iter::once("")) {
            let line = raw_line.trim_end();
            let trimmed = line.trim();

            if in_code_block {
                if trimmed.starts_with("```") {
                    flush_code(&mut current, &mut code_language, &mut code_lines);
                    in_code_block = false;
                } else {
                    code_lines.push(line.to_string());
                }
                continue;
            }

            if trimmed.starts_with("```") {
                flush_pending(
                    &mut current,
                    &mut paragraph_lines,
                    &mut bullet_lines,
                    &mut table_lines,
                );
                code_language = trimmed
                    .trim_start_matches("```")
                    .split_whitespace()
                    .next()
                    .filter(|value| !value.is_empty())
                    .map(str::to_string);
                in_code_block = true;
                continue;
            }

            if let Some((level, heading)) = parse_heading(trimmed) {
                flush_pending(
                    &mut current,
                    &mut paragraph_lines,
                    &mut bullet_lines,
                    &mut table_lines,
                );
                if !current.heading.is_empty() || !current.blocks.is_empty() {
                    if current.heading.is_empty() {
                        current.heading = "Overview".to_string();
                    }
                    sections.push(current);
                }
                current = Section::new(heading).with_level(level);
                continue;
            }

            if trimmed.is_empty() {
                flush_pending(
                    &mut current,
                    &mut paragraph_lines,
                    &mut bullet_lines,
                    &mut table_lines,
                );
                continue;
            }

            if let Some(item) = parse_bullet(trimmed) {
                flush_paragraph(&mut current, &mut paragraph_lines);
                flush_table(&mut current, &mut table_lines);
                bullet_lines.push(item.to_string());
                continue;
            }

            if trimmed.starts_with('|') && trimmed.ends_with('|') {
                flush_paragraph(&mut current, &mut paragraph_lines);
                flush_bullets(&mut current, &mut bullet_lines);
                table_lines.push(trimmed.to_string());
                continue;
            }

            flush_bullets(&mut current, &mut bullet_lines);
            flush_table(&mut current, &mut table_lines);
            paragraph_lines.push(trimmed.to_string());
        }

        if in_code_block {
            flush_code(&mut current, &mut code_language, &mut code_lines);
        }
        flush_pending(
            &mut current,
            &mut paragraph_lines,
            &mut bullet_lines,
            &mut table_lines,
        );
        if !current.heading.is_empty() || !current.blocks.is_empty() {
            if current.heading.is_empty() {
                current.heading = "Overview".to_string();
            }
            sections.push(current);
        }
        if sections.is_empty() {
            sections.push(Section::new("Overview"));
        }
        document.sections = sections;
        document
    }

    pub fn to_markdown(&self) -> String {
        let mut out = String::new();
        out.push_str("# ");
        out.push_str(&self.title);
        out.push('\n');
        out.push('\n');

        if let Some(subtitle) = &self.subtitle {
            out.push_str(&format!("_{}_\n\n", subtitle));
        }
        out.push_str(&format!(
            "> Classification: {}\n> Generated: {}\n\n",
            self.classification,
            self.created_at.to_rfc3339()
        ));
        if let Some(summary) = &self.summary {
            out.push_str("## Summary\n\n");
            out.push_str(summary);
            out.push_str("\n\n");
        }

        for section in &self.sections {
            let heading_level = "#".repeat(section.level as usize);
            out.push_str(&format!("{heading_level} {}\n\n", section.heading));
            for block in &section.blocks {
                render_block_markdown(&mut out, block);
                out.push('\n');
                out.push('\n');
            }
        }

        out.trim().to_string()
    }

    pub fn to_plain_text(&self) -> String {
        let mut out = String::new();
        out.push_str(&self.title);
        out.push('\n');
        if let Some(summary) = &self.summary {
            out.push_str(summary);
            out.push('\n');
        }
        for section in &self.sections {
            out.push('\n');
            out.push_str(&section.heading);
            out.push('\n');
            for block in &section.blocks {
                match block {
                    SectionBlock::Paragraph { text } => {
                        out.push_str(text);
                        out.push('\n');
                    }
                    SectionBlock::BulletList { items } => {
                        for item in items {
                            out.push_str("- ");
                            out.push_str(item);
                            out.push('\n');
                        }
                    }
                    SectionBlock::KeyValues { pairs } => {
                        for pair in pairs {
                            out.push_str(&pair.key);
                            out.push_str(": ");
                            out.push_str(&pair.value);
                            out.push('\n');
                        }
                    }
                    SectionBlock::Table { headers, rows } => {
                        out.push_str(&headers.join(" | "));
                        out.push('\n');
                        for row in rows {
                            out.push_str(&row.join(" | "));
                            out.push('\n');
                        }
                    }
                    SectionBlock::Diagram(diagram) => {
                        out.push_str(&diagram.title);
                        out.push('\n');
                        if let Some(alt) = &diagram.alt_text {
                            out.push_str(alt);
                            out.push('\n');
                        }
                    }
                    SectionBlock::Callout { title, body, .. } => {
                        if let Some(title) = title {
                            out.push_str(title);
                            out.push_str(": ");
                        }
                        out.push_str(body);
                        out.push('\n');
                    }
                    SectionBlock::Metrics { items } => {
                        for item in items {
                            out.push_str(&item.label);
                            out.push_str(": ");
                            out.push_str(&item.value);
                            out.push('\n');
                        }
                    }
                    SectionBlock::Code { code, .. } => {
                        out.push_str(code);
                        out.push('\n');
                    }
                }
            }
        }
        out.trim().to_string()
    }
}

fn render_block_markdown(out: &mut String, block: &SectionBlock) {
    match block {
        SectionBlock::Paragraph { text } => out.push_str(text),
        SectionBlock::BulletList { items } => {
            for item in items {
                out.push_str("- ");
                out.push_str(item);
                out.push('\n');
            }
            if !items.is_empty() {
                out.pop();
            }
        }
        SectionBlock::KeyValues { pairs } => {
            out.push_str("| Key | Value |\n|---|---|\n");
            for pair in pairs {
                out.push_str(&format!("| {} | {} |\n", pair.key, pair.value));
            }
            out.pop();
        }
        SectionBlock::Table { headers, rows } => {
            out.push('|');
            out.push(' ');
            out.push_str(&headers.join(" | "));
            out.push_str(" |\n|");
            for _ in headers {
                out.push_str(" --- |");
            }
            out.push('\n');
            for row in rows {
                out.push('|');
                out.push(' ');
                out.push_str(&row.join(" | "));
                out.push_str(" |\n");
            }
            out.pop();
        }
        SectionBlock::Diagram(diagram) => {
            out.push_str("```mermaid\n");
            out.push_str(&diagram.source);
            out.push_str("\n```");
        }
        SectionBlock::Callout { tone, title, body } => {
            out.push_str(&format!("> {:?}: ", tone));
            if let Some(title) = title {
                out.push_str(title);
                out.push_str(" — ");
            }
            out.push_str(body);
        }
        SectionBlock::Metrics { items } => {
            out.push_str("| Metric | Value | Score |\n|---|---|---|\n");
            for item in items {
                let score = item
                    .score
                    .map(|value| value.to_string())
                    .unwrap_or_else(|| "—".to_string());
                out.push_str(&format!(
                    "| {} | {} | {} |\n",
                    item.label, item.value, score
                ));
            }
            out.pop();
        }
        SectionBlock::Code { language, code } => {
            out.push_str("```");
            if let Some(language) = language {
                out.push_str(language);
            }
            out.push('\n');
            out.push_str(code);
            out.push_str("\n```");
        }
    }
}

fn flush_pending(
    current: &mut Section,
    paragraph_lines: &mut Vec<String>,
    bullet_lines: &mut Vec<String>,
    table_lines: &mut Vec<String>,
) {
    flush_paragraph(current, paragraph_lines);
    flush_bullets(current, bullet_lines);
    flush_table(current, table_lines);
}

fn flush_paragraph(current: &mut Section, lines: &mut Vec<String>) {
    if lines.is_empty() {
        return;
    }
    current
        .blocks
        .push(SectionBlock::paragraph(lines.join(" ").trim().to_string()));
    lines.clear();
}

fn flush_bullets(current: &mut Section, lines: &mut Vec<String>) {
    if lines.is_empty() {
        return;
    }
    current
        .blocks
        .push(SectionBlock::bullet_list(std::mem::take(lines)));
}

fn flush_table(current: &mut Section, lines: &mut Vec<String>) {
    if lines.is_empty() {
        return;
    }
    let parsed = parse_table(lines);
    current.blocks.push(parsed);
    lines.clear();
}

fn flush_code(current: &mut Section, language: &mut Option<String>, lines: &mut Vec<String>) {
    current.blocks.push(SectionBlock::code(
        language.take(),
        std::mem::take(lines).join("\n"),
    ));
}

fn parse_heading(line: &str) -> Option<(u8, &str)> {
    let hashes = line.chars().take_while(|ch| *ch == '#').count();
    if hashes == 0 || hashes > 6 {
        return None;
    }
    let heading = line[hashes..].trim();
    if heading.is_empty() {
        None
    } else {
        Some((hashes as u8, heading))
    }
}

fn parse_bullet(line: &str) -> Option<&str> {
    line.strip_prefix("- ")
        .or_else(|| line.strip_prefix("* "))
        .map(str::trim)
}

fn parse_table(lines: &[String]) -> SectionBlock {
    let rows = lines
        .iter()
        .map(|line| {
            line.trim_matches('|')
                .split('|')
                .map(|cell| cell.trim().to_string())
                .collect::<Vec<_>>()
        })
        .collect::<Vec<_>>();

    if rows.is_empty() {
        return SectionBlock::table(Vec::<String>::new(), Vec::<Vec<String>>::new());
    }

    let headers = rows[0].clone();
    let data_start = if rows.len() > 1 && rows[1].iter().all(|cell| is_markdown_table_rule(cell)) {
        2
    } else {
        1
    };
    SectionBlock::table(headers, rows[data_start..].to_vec())
}

fn is_markdown_table_rule(value: &str) -> bool {
    let trimmed = value.trim();
    !trimmed.is_empty() && trimmed.chars().all(|ch| ch == '-' || ch == ':')
}
