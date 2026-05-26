// crates/reporting/src/docx.rs — INDRAJĀLA
//! Minimal DOCX (Office Open XML) generator built from scratch.
//!
//! A DOCX file is a ZIP archive containing a few well-known XML parts:
//!   * [Content_Types].xml
//!   * _rels/.rels
//!   * word/document.xml
//!   * word/_rels/document.xml.rels
//!   * word/styles.xml
//!
//! We assemble these directly and zip-stream them. Output opens cleanly in
//! Word, LibreOffice, and Google Docs.

use std::io::Write;

use async_trait::async_trait;
use html_escape::encode_text;
use indrajala_core::IndrajalaError;

use crate::generator::{ReportContext, ReportFormat, ReportGenerator};

pub struct DocxGenerator;

#[async_trait]
impl ReportGenerator for DocxGenerator {
    fn format(&self) -> ReportFormat {
        ReportFormat::Docx
    }

    async fn generate(&self, ctx: ReportContext<'_>) -> Result<Vec<u8>, IndrajalaError> {
        let document_xml = build_document_xml(&ctx);
        let bytes = build_zip(&document_xml).map_err(|e| IndrajalaError::Reporting {
            format: "docx".into(),
            detail: e.to_string(),
        })?;
        Ok(bytes)
    }
}

fn build_document_xml(ctx: &ReportContext<'_>) -> String {
    let mut body = String::new();
    body.push_str(&para_heading(&format!(
        "{} Hardening Report",
        ctx.template.brand
    )));
    body.push_str(&para(&format!(
        "Classification: {}",
        ctx.template.classification
    )));
    body.push_str(&para(&format!("Run ID: {}", ctx.hardening.run_id)));
    body.push_str(&para(&format!("Profile: {}", ctx.hardening.profile_id)));
    body.push_str(&para(&format!("Node: {}", ctx.hardening.node_id)));
    body.push_str(&para(&format!(
        "Compliance: {:.2}% ({}/{} checks)",
        ctx.hardening.compliance_score, ctx.hardening.passed_checks, ctx.hardening.total_checks
    )));
    body.push_str(&para_heading("Step-by-Step Execution Log"));
    for s in &ctx.hardening.steps {
        body.push_str(&para(&format!(
            "{} [{:?}] — {} ({}ms)",
            s.step_id, s.status, s.message, s.duration_ms
        )));
    }
    body.push_str(&para_heading("Evidence"));
    body.push_str(&para(&format!(
        "Bundle: {}, items: {}",
        ctx.bundle.bundle_id,
        ctx.bundle.evidence.len()
    )));

    format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>{body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>"#
    )
}

fn para(text: &str) -> String {
    format!(
        "<w:p><w:r><w:t xml:space=\"preserve\">{}</w:t></w:r></w:p>",
        encode_text(text)
    )
}

fn para_heading(text: &str) -> String {
    format!(
        "<w:p><w:pPr><w:pStyle w:val=\"Heading1\"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>{}</w:t></w:r></w:p>",
        encode_text(text)
    )
}

fn build_zip(document_xml: &str) -> std::io::Result<Vec<u8>> {
    // Minimal Store-only ZIP (no compression) — DOCX readers accept this.
    let mut out = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    let mut offset: u32 = 0;

    let entries: [(&str, &str); 5] = [
        ("[Content_Types].xml", CONTENT_TYPES_XML),
        ("_rels/.rels", RELS_XML),
        ("word/document.xml", document_xml),
        ("word/_rels/document.xml.rels", DOC_RELS_XML),
        ("word/styles.xml", STYLES_XML),
    ];

    for (name, body) in &entries {
        let data = body.as_bytes();
        let crc = crc32(data);
        let size = data.len() as u32;
        // local file header
        let local_offset = offset;
        out.write_all(&0x04034b50u32.to_le_bytes())?;
        out.write_all(&20u16.to_le_bytes())?; // ver needed
        out.write_all(&0u16.to_le_bytes())?; // flags
        out.write_all(&0u16.to_le_bytes())?; // method = stored
        out.write_all(&0u16.to_le_bytes())?; // time
        out.write_all(&0u16.to_le_bytes())?; // date
        out.write_all(&crc.to_le_bytes())?;
        out.write_all(&size.to_le_bytes())?; // compressed size
        out.write_all(&size.to_le_bytes())?; // uncompressed size
        out.write_all(&(name.len() as u16).to_le_bytes())?;
        out.write_all(&0u16.to_le_bytes())?; // extra len
        out.write_all(name.as_bytes())?;
        out.write_all(data)?;
        let local_size: u32 = 30 + name.len() as u32 + size;

        // central directory entry
        central.extend_from_slice(&0x02014b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes()); // ver made by
        central.extend_from_slice(&20u16.to_le_bytes()); // ver needed
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&(name.len() as u16).to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes()); // comment len
        central.extend_from_slice(&0u16.to_le_bytes()); // disk
        central.extend_from_slice(&0u16.to_le_bytes()); // int attr
        central.extend_from_slice(&0u32.to_le_bytes()); // ext attr
        central.extend_from_slice(&local_offset.to_le_bytes());
        central.extend_from_slice(name.as_bytes());

        offset += local_size;
    }

    let central_offset = offset;
    let central_size = central.len() as u32;
    out.extend_from_slice(&central);
    // end-of-central-directory record
    out.write_all(&0x06054b50u32.to_le_bytes())?;
    out.write_all(&0u16.to_le_bytes())?;
    out.write_all(&0u16.to_le_bytes())?;
    out.write_all(&(entries.len() as u16).to_le_bytes())?;
    out.write_all(&(entries.len() as u16).to_le_bytes())?;
    out.write_all(&central_size.to_le_bytes())?;
    out.write_all(&central_offset.to_le_bytes())?;
    out.write_all(&0u16.to_le_bytes())?; // comment len
    Ok(out)
}

fn crc32(data: &[u8]) -> u32 {
    let mut table = [0u32; 256];
    for (i, slot) in table.iter_mut().enumerate() {
        let mut c = i as u32;
        for _ in 0..8 {
            c = if c & 1 == 1 {
                0xEDB88320 ^ (c >> 1)
            } else {
                c >> 1
            };
        }
        *slot = c;
    }
    let mut crc = 0xFFFFFFFFu32;
    for &b in data {
        crc = table[((crc ^ b as u32) & 0xFF) as usize] ^ (crc >> 8);
    }
    crc ^ 0xFFFFFFFF
}

const CONTENT_TYPES_XML: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>"#;

const RELS_XML: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

const DOC_RELS_XML: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#;

const STYLES_XML: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/></w:style>
</w:styles>"#;
