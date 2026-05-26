// crates/reporting/src/pdf.rs — INDRAJĀLA
//! Minimal hand-written PDF generator.
//!
//! Implements the PDF 1.4 object graph manually so we don't depend on a heavy
//! PDF library (printpdf 0.7 needs a font file at runtime; pdf-writer adds
//! another transitive set). Uses Helvetica (a Type-1 standard font built into
//! every viewer), one page per logical section. Layout is single-column,
//! 10pt with simple line wrapping at ~90 chars.

use std::fmt::Write as FmtWrite;

use async_trait::async_trait;
use indrajala_core::IndrajalaError;

use crate::generator::{ReportContext, ReportFormat, ReportGenerator};

const PAGE_W: f32 = 612.0; // US Letter, 72 dpi
const PAGE_H: f32 = 792.0;
const MARGIN: f32 = 50.0;
const LINE_HEIGHT: f32 = 13.0;
const FONT_SIZE: f32 = 10.0;
const TITLE_SIZE: f32 = 18.0;
const MAX_LINE_CHARS: usize = 92;

pub struct PdfGenerator;

#[async_trait]
impl ReportGenerator for PdfGenerator {
    fn format(&self) -> ReportFormat {
        ReportFormat::Pdf
    }

    async fn generate(&self, ctx: ReportContext<'_>) -> Result<Vec<u8>, IndrajalaError> {
        let lines = build_lines(&ctx);
        let pages_text = paginate(&lines);
        let pdf = render_pdf(&ctx.template.brand, &pages_text);
        Ok(pdf.into_bytes())
    }
}

fn build_lines(ctx: &ReportContext<'_>) -> Vec<Line> {
    let mut out: Vec<Line> = Vec::new();
    out.push(Line::title(format!(
        "{} Hardening Report",
        ctx.template.brand
    )));
    out.push(Line::text(format!(
        "Classification: {}",
        ctx.template.classification
    )));
    out.push(Line::text(format!("Run ID:     {}", ctx.hardening.run_id)));
    out.push(Line::text(format!(
        "Profile:    {}",
        ctx.hardening.profile_id
    )));
    out.push(Line::text(format!("Node:       {}", ctx.hardening.node_id)));
    out.push(Line::text(format!(
        "Started:    {}",
        ctx.hardening.started_at.to_rfc3339()
    )));
    out.push(Line::text(format!(
        "Completed:  {}",
        ctx.hardening.completed_at.to_rfc3339()
    )));
    out.push(Line::text(format!(
        "Compliance: {:.2}%   ({}/{} checks passed)",
        ctx.hardening.compliance_score, ctx.hardening.passed_checks, ctx.hardening.total_checks
    )));
    out.push(Line::blank());

    out.push(Line::heading("Step-by-Step Execution Log".into()));
    for s in &ctx.hardening.steps {
        let stat = format!("{:?}", s.status);
        out.push(Line::text(format!(
            " - [{stat:>10}] {} ({} ms)",
            s.step_id, s.duration_ms
        )));
        if !s.message.is_empty() {
            for chunk in wrap(&format!("     · {}", s.message)) {
                out.push(Line::text(chunk));
            }
        }
        if let Some(fc) = &s.failed_command {
            for chunk in wrap(&format!("     ! failed: {fc}")) {
                out.push(Line::text(chunk));
            }
        }
    }
    out.push(Line::blank());

    out.push(Line::heading("Evidence Summary".into()));
    out.push(Line::text(format!(
        "Bundle: {}    Nodes: {}    Items: {}",
        ctx.bundle.bundle_id,
        ctx.bundle.node_ids.join(","),
        ctx.bundle.evidence.len()
    )));
    out.push(Line::text(format!("Operator: {}", ctx.bundle.operator)));

    out
}

#[derive(Clone)]
struct Line {
    kind: LineKind,
    text: String,
}
#[derive(Clone)]
enum LineKind {
    Title,
    Heading,
    Text,
    Blank,
}
impl Line {
    fn title(s: String) -> Self {
        Self {
            kind: LineKind::Title,
            text: s,
        }
    }
    fn heading(s: String) -> Self {
        Self {
            kind: LineKind::Heading,
            text: s,
        }
    }
    fn text(s: String) -> Self {
        Self {
            kind: LineKind::Text,
            text: s,
        }
    }
    fn blank() -> Self {
        Self {
            kind: LineKind::Blank,
            text: String::new(),
        }
    }
}

fn wrap(s: &str) -> Vec<String> {
    if s.len() <= MAX_LINE_CHARS {
        return vec![s.to_string()];
    }
    let mut out = Vec::new();
    let mut buf = String::new();
    for w in s.split_whitespace() {
        if buf.len() + w.len() + 1 > MAX_LINE_CHARS {
            out.push(std::mem::take(&mut buf));
        }
        if !buf.is_empty() {
            buf.push(' ');
        }
        buf.push_str(w);
    }
    if !buf.is_empty() {
        out.push(buf);
    }
    out
}

fn paginate(lines: &[Line]) -> Vec<String> {
    // available vertical = PAGE_H - MARGIN*2; capacity ≈ 50 lines
    let cap = ((PAGE_H - MARGIN * 2.0) / LINE_HEIGHT).floor() as usize;
    let mut pages: Vec<String> = Vec::new();
    let mut buf = String::new();
    let mut y = PAGE_H - MARGIN;
    let mut lines_on_page = 0usize;

    for ln in lines {
        if lines_on_page == 0 {
            buf.push_str("BT\n");
        }
        let (font, size) = match ln.kind {
            LineKind::Title => ("F1", TITLE_SIZE),
            LineKind::Heading => ("F1", 12.0),
            _ => ("F1", FONT_SIZE),
        };
        let _ = writeln!(
            buf,
            "/{font} {size} Tf 1 0 0 1 {} {} Tm ({}) Tj",
            MARGIN,
            y,
            pdf_escape(&ln.text)
        );
        let advance = match ln.kind {
            LineKind::Title => TITLE_SIZE + 6.0,
            LineKind::Heading => 16.0,
            LineKind::Blank => LINE_HEIGHT / 2.0,
            _ => LINE_HEIGHT,
        };
        y -= advance;
        lines_on_page += 1;
        if lines_on_page >= cap || y < MARGIN {
            buf.push_str("ET\n");
            pages.push(std::mem::take(&mut buf));
            y = PAGE_H - MARGIN;
            lines_on_page = 0;
        }
    }
    if !buf.is_empty() {
        buf.push_str("ET\n");
        pages.push(buf);
    }
    if pages.is_empty() {
        pages.push("BT ET\n".to_string());
    }
    pages
}

fn pdf_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            '\r' => out.push_str("\\r"),
            '\n' => out.push_str("\\n"),
            c if (c as u32) < 0x20 => { /* skip */ }
            c if (c as u32) < 0x80 => out.push(c),
            _ => out.push('?'), // non-ASCII falls back; full WinAnsi mapping omitted
        }
    }
    out
}

fn render_pdf(_brand: &str, page_streams: &[String]) -> String {
    let mut objects: Vec<String> = Vec::new();
    let mut offsets: Vec<usize> = Vec::new();
    let mut doc = String::new();
    doc.push_str("%PDF-1.4\n%\u{00B5}\u{00B5}\u{00B5}\u{00B5}\n");

    let push_obj = |doc: &mut String, offsets: &mut Vec<usize>, body: &str, idx: usize| {
        offsets.push(doc.len());
        let _ = write!(doc, "{} 0 obj\n{}\nendobj\n", idx, body);
    };

    // We'll number objects:
    //   1: Catalog
    //   2: Pages
    //   3..3+N-1: Page objects
    //   3+N..3+2N-1: Content streams
    //   3+2N: Font
    let n = page_streams.len();
    let font_obj_id = 3 + 2 * n;
    let pages_kids: Vec<String> = (0..n).map(|i| format!("{} 0 R", 3 + i)).collect();
    let kids = pages_kids.join(" ");
    let pages_body = format!("<< /Type /Pages /Kids [{kids}] /Count {n} >>");

    push_obj(
        &mut doc,
        &mut offsets,
        "<< /Type /Catalog /Pages 2 0 R >>",
        1,
    );
    push_obj(&mut doc, &mut offsets, &pages_body, 2);

    for (i, _stream) in page_streams.iter().enumerate() {
        let page_id = 3 + i;
        let content_id = 3 + n + i;
        let page_body = format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] /Contents {content_id} 0 R /Resources << /Font << /F1 {font_obj_id} 0 R >> >> >>"
        );
        push_obj(&mut doc, &mut offsets, &page_body, page_id);
    }
    for (i, stream) in page_streams.iter().enumerate() {
        let content_id = 3 + n + i;
        let body = format!(
            "<< /Length {} >>\nstream\n{}endstream",
            stream.len(),
            stream
        );
        push_obj(&mut doc, &mut offsets, &body, content_id);
    }
    push_obj(
        &mut doc,
        &mut offsets,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        font_obj_id,
    );
    objects.clear(); // suppress unused warning

    let xref_offset = doc.len();
    let total_objs = font_obj_id + 1;
    let _ = writeln!(doc, "xref\n0 {total_objs}");
    doc.push_str("0000000000 65535 f \n");
    for off in &offsets {
        let _ = writeln!(doc, "{:010} 00000 n ", off);
    }
    let _ = write!(
        doc,
        "trailer\n<< /Size {total_objs} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n"
    );
    doc
}
