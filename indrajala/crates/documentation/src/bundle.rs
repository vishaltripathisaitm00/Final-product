//! Disconnected documentation bundle and fine-tuning dataset export.
//!
//! [`DocBundle`] collects documents from the knowledge base into a single
//! self-contained archive (tar.gz) suitable for air-gapped deployments.
//!
//! [`FineTuneExporter`] writes JSONL files in the OpenAI fine-tuning format
//! (chat-completion prompts) from a corpus of ingested documents, ready for
//! further processing or upload to a fine-tuning job.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};

// ── Doc bundle ────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BundleEntry {
    pub title: String,
    pub path: String,
    pub content: String,
    pub mime_type: String,
}

#[derive(Debug, Default)]
pub struct DocBundle {
    entries: Vec<BundleEntry>,
}

impl DocBundle {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, entry: BundleEntry) {
        self.entries.push(entry);
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Serialise the bundle as a JSONL manifest + content files packed into a
    /// tar.gz archive at `output_path`.
    pub fn write_archive(&self, output_path: &Path) -> Result<()> {
        let file = std::fs::File::create(output_path)
            .with_context(|| format!("creating archive {}", output_path.display()))?;
        let enc = flate2::write::GzEncoder::new(file, flate2::Compression::default());
        let mut ar = tar::Builder::new(enc);

        // Write manifest as bundle.json
        let manifest = serde_json::to_vec_pretty(&self.entries)
            .context("serialising bundle manifest")?;
        append_bytes(&mut ar, "bundle.json", &manifest)?;

        // Write each entry as docs/<sanitised-path>
        for entry in &self.entries {
            let safe_path = format!("docs/{}", entry.path.replace(['/', '\\'], "_"));
            append_bytes(&mut ar, &safe_path, entry.content.as_bytes())?;
        }

        ar.finish().context("finalising tar archive")?;
        Ok(())
    }
}

fn append_bytes<W: Write>(
    ar: &mut tar::Builder<W>,
    path: &str,
    data: &[u8],
) -> Result<()> {
    let mut header = tar::Header::new_gnu();
    header.set_size(data.len() as u64);
    header.set_mode(0o644);
    header.set_cksum();
    ar.append_data(&mut header, path, data)
        .with_context(|| format!("appending {path} to archive"))
}

// ── Fine-tuning dataset exporter ──────────────────────────────────────────────

/// A single fine-tuning example in OpenAI chat-completion format.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FineTuneExample {
    pub messages: Vec<FineTuneMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FineTuneMessage {
    pub role: String,
    pub content: String,
}

pub struct FineTuneExporter {
    examples: Vec<FineTuneExample>,
    system_prompt: String,
}

impl FineTuneExporter {
    pub fn new(system_prompt: impl Into<String>) -> Self {
        Self {
            examples: Vec::new(),
            system_prompt: system_prompt.into(),
        }
    }

    /// Add a Q/A pair as one training example.
    pub fn add_example(&mut self, user_question: &str, assistant_answer: &str) {
        self.examples.push(FineTuneExample {
            messages: vec![
                FineTuneMessage {
                    role: "system".to_string(),
                    content: self.system_prompt.clone(),
                },
                FineTuneMessage {
                    role: "user".to_string(),
                    content: user_question.to_string(),
                },
                FineTuneMessage {
                    role: "assistant".to_string(),
                    content: assistant_answer.to_string(),
                },
            ],
        });
    }

    pub fn len(&self) -> usize {
        self.examples.len()
    }

    pub fn is_empty(&self) -> bool {
        self.examples.is_empty()
    }

    /// Write the dataset to `output_path` as JSONL (one JSON object per line).
    pub fn write_jsonl(&self, output_path: &Path) -> Result<()> {
        let mut f = std::fs::File::create(output_path)
            .with_context(|| format!("creating JSONL file {}", output_path.display()))?;
        for example in &self.examples {
            let line = serde_json::to_string(example).context("serialising example")?;
            writeln!(f, "{line}").context("writing JSONL line")?;
        }
        Ok(())
    }

    /// Build a dataset from a slice of (title, content) documents by generating
    /// a summary question for each one.
    pub fn from_documents(
        system_prompt: impl Into<String>,
        docs: &[(String, String)],
    ) -> Self {
        let mut exporter = Self::new(system_prompt);
        for (title, content) in docs {
            let question = format!("What does the document '{title}' describe?");
            let summary = content.chars().take(500).collect::<String>();
            let answer = if summary.is_empty() {
                "No content available.".to_string()
            } else {
                format!("{summary}…")
            };
            exporter.add_example(&question, &answer);
        }
        exporter
    }
}

// ── Convenience function ──────────────────────────────────────────────────────

/// Export the disconnected bundle and the fine-tuning dataset in one call.
///
/// Returns `(archive_path, jsonl_path)`.
pub fn export_disconnected_bundle(
    entries: Vec<BundleEntry>,
    fine_tune_docs: &[(String, String)],
    out_dir: &Path,
    system_prompt: &str,
) -> Result<(PathBuf, PathBuf)> {
    std::fs::create_dir_all(out_dir).context("creating output directory")?;

    let archive_path = out_dir.join("indrajala-docs.tar.gz");
    let mut bundle = DocBundle::new();
    for entry in entries {
        bundle.add(entry);
    }
    bundle.write_archive(&archive_path)?;

    let jsonl_path = out_dir.join("fine-tune-dataset.jsonl");
    let exporter = FineTuneExporter::from_documents(system_prompt, fine_tune_docs);
    exporter.write_jsonl(&jsonl_path)?;

    Ok((archive_path, jsonl_path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn doc_bundle_add_and_len() {
        let mut bundle = DocBundle::new();
        assert!(bundle.is_empty());
        bundle.add(BundleEntry {
            title: "Runbook".to_string(),
            path: "runbook.md".to_string(),
            content: "# Runbook".to_string(),
            mime_type: "text/markdown".to_string(),
        });
        assert_eq!(bundle.len(), 1);
    }

    #[test]
    fn doc_bundle_writes_archive() {
        let tmp = tempdir().unwrap();
        let mut bundle = DocBundle::new();
        bundle.add(BundleEntry {
            title: "Guide".to_string(),
            path: "guide.md".to_string(),
            content: "Hello, world".to_string(),
            mime_type: "text/markdown".to_string(),
        });
        let path = tmp.path().join("bundle.tar.gz");
        bundle.write_archive(&path).unwrap();
        assert!(path.exists());
        assert!(path.metadata().unwrap().len() > 0);
    }

    #[test]
    fn fine_tune_exporter_add_example() {
        let mut exp = FineTuneExporter::new("You are an SRE assistant.");
        exp.add_example("What is OOMKill?", "OOMKill happens when a pod exceeds its memory limit.");
        assert_eq!(exp.len(), 1);
        assert!(!exp.examples[0].messages.is_empty());
        assert_eq!(exp.examples[0].messages[0].role, "system");
    }

    #[test]
    fn fine_tune_exporter_writes_jsonl() {
        let tmp = tempdir().unwrap();
        let mut exp = FineTuneExporter::new("SRE assistant");
        exp.add_example("Q1", "A1");
        exp.add_example("Q2", "A2");
        let path = tmp.path().join("dataset.jsonl");
        exp.write_jsonl(&path).unwrap();
        let content = std::fs::read_to_string(&path).unwrap();
        assert_eq!(content.lines().count(), 2);
    }

    #[test]
    fn from_documents_generates_examples() {
        let docs = vec![
            ("Pod OOMKill".to_string(), "A pod is killed when it exceeds its memory limit.".to_string()),
            ("CrashLoopBackOff".to_string(), "Container crashes and Kubernetes retries.".to_string()),
        ];
        let exp = FineTuneExporter::from_documents("Assistant", &docs);
        assert_eq!(exp.len(), 2);
    }

    #[test]
    fn export_disconnected_bundle_creates_both_files() {
        let tmp = tempdir().unwrap();
        let entries = vec![BundleEntry {
            title: "Doc".to_string(),
            path: "doc.md".to_string(),
            content: "Content".to_string(),
            mime_type: "text/markdown".to_string(),
        }];
        let docs = vec![("Doc".to_string(), "Content".to_string())];
        let (archive, jsonl) =
            export_disconnected_bundle(entries, &docs, tmp.path(), "SRE assistant").unwrap();
        assert!(archive.exists());
        assert!(jsonl.exists());
    }
}
