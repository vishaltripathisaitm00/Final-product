use html_escape::encode_text;

use crate::models::{CalloutTone, DiagramAsset, Document, SectionBlock};

pub fn render_html(document: &Document) -> String {
    let mut body = String::new();
    body.push_str("<header class=\"hero\">");
    body.push_str(&format!(
        "<p class=\"classification\">{}</p>",
        encode_text(&document.classification)
    ));
    body.push_str(&format!("<h1>{}</h1>", encode_text(&document.title)));
    if let Some(subtitle) = &document.subtitle {
        body.push_str(&format!(
            "<p class=\"subtitle\">{}</p>",
            encode_text(subtitle)
        ));
    }
    if let Some(summary) = &document.summary {
        body.push_str(&format!(
            "<section class=\"summary\"><h2>Summary</h2><p>{}</p></section>",
            encode_text(summary)
        ));
    }
    body.push_str("</header>");

    for section in &document.sections {
        body.push_str("<section class=\"doc-section\">");
        body.push_str(&format!(
            "<h{}>{}</h{}>",
            section.level,
            encode_text(&section.heading),
            section.level
        ));
        for block in &section.blocks {
            body.push_str(&render_block(block));
        }
        body.push_str("</section>");
    }

    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{}</title><style>{}</style></head><body>{}</body></html>",
        encode_text(&document.title),
        base_css(),
        body
    )
}

fn render_block(block: &SectionBlock) -> String {
    match block {
        SectionBlock::Paragraph { text } => {
            format!("<p>{}</p>", encode_text(text))
        }
        SectionBlock::BulletList { items } => {
            let items_html = items
                .iter()
                .map(|item| format!("<li>{}</li>", encode_text(item)))
                .collect::<String>();
            format!("<ul>{items_html}</ul>")
        }
        SectionBlock::KeyValues { pairs } => {
            let rows = pairs
                .iter()
                .map(|pair| {
                    format!(
                        "<tr><th>{}</th><td>{}</td></tr>",
                        encode_text(&pair.key),
                        encode_text(&pair.value)
                    )
                })
                .collect::<String>();
            format!("<table class=\"key-values\">{rows}</table>")
        }
        SectionBlock::Table { headers, rows } => {
            let header_html = headers
                .iter()
                .map(|header| format!("<th>{}</th>", encode_text(header)))
                .collect::<String>();
            let body_html = rows
                .iter()
                .map(|row| {
                    let cells = row
                        .iter()
                        .map(|cell| format!("<td>{}</td>", encode_text(cell)))
                        .collect::<String>();
                    format!("<tr>{cells}</tr>")
                })
                .collect::<String>();
            format!(
                "<table class=\"matrix\"><thead><tr>{header_html}</tr></thead><tbody>{body_html}</tbody></table>"
            )
        }
        SectionBlock::Diagram(diagram) => render_diagram(diagram),
        SectionBlock::Callout { tone, title, body } => {
            let class = match tone {
                CalloutTone::Info => "info",
                CalloutTone::Warning => "warning",
                CalloutTone::Error => "error",
                CalloutTone::Success => "success",
            };
            let title_html = title
                .as_ref()
                .map(|value| format!("<strong>{}</strong>", encode_text(value)))
                .unwrap_or_default();
            format!(
                "<aside class=\"callout {class}\">{title_html}<p>{}</p></aside>",
                encode_text(body)
            )
        }
        SectionBlock::Metrics { items } => {
            let cards = items
                .iter()
                .map(|item| {
                    let score = item
                        .score
                        .map(|value| format!("<span class=\"score\">{value}</span>"))
                        .unwrap_or_default();
                    format!(
                        "<article class=\"metric\"><span class=\"label\">{}</span><span class=\"value\">{}</span>{score}</article>",
                        encode_text(&item.label),
                        encode_text(&item.value)
                    )
                })
                .collect::<String>();
            format!("<div class=\"metrics\">{cards}</div>")
        }
        SectionBlock::Code { language, code } => {
            let class = language
                .as_ref()
                .map(|value| format!("language-{}", encode_text(value)))
                .unwrap_or_default();
            format!(
                "<pre><code class=\"{class}\">{}</code></pre>",
                encode_text(code)
            )
        }
    }
}

fn render_diagram(diagram: &DiagramAsset) -> String {
    let inner = diagram
        .rendered_svg
        .clone()
        .unwrap_or_else(|| format!("<pre>{}</pre>", encode_text(&diagram.source)));
    let alt = diagram
        .alt_text
        .as_ref()
        .map(|value| format!("<p class=\"diagram-alt\">{}</p>", encode_text(value)))
        .unwrap_or_default();
    format!(
        "<figure class=\"diagram\"><figcaption>{}</figcaption>{inner}{alt}</figure>",
        encode_text(&diagram.title)
    )
}

fn base_css() -> &'static str {
    r#"
body { font-family: Georgia, 'Times New Roman', serif; margin: 40px; color: #172033; background: linear-gradient(180deg, #f9fbff 0%, #ffffff 100%); }
.hero { border-bottom: 2px solid #d6e0f5; margin-bottom: 24px; padding-bottom: 16px; }
.classification { text-transform: uppercase; letter-spacing: 0.18em; color: #587099; font-size: 12px; margin: 0 0 8px 0; }
h1, h2, h3, h4, h5, h6 { color: #0b1f44; margin-bottom: 12px; }
.subtitle { color: #4b5b77; font-style: italic; }
.summary { background: #eef4ff; border: 1px solid #d6e0f5; border-radius: 12px; padding: 16px; margin: 16px 0 24px; }
.doc-section { margin-bottom: 28px; }
table { border-collapse: collapse; width: 100%; margin: 12px 0; }
th, td { border: 1px solid #d6e0f5; padding: 8px 10px; text-align: left; vertical-align: top; }
th { background: #f1f5fb; color: #102345; }
.callout { border-left: 4px solid #5f7db5; background: #f6f8fc; padding: 12px 16px; margin: 12px 0; border-radius: 8px; }
.callout.warning { border-left-color: #c78d19; background: #fff9eb; }
.callout.error { border-left-color: #bb2e3c; background: #fff3f2; }
.callout.success { border-left-color: #1f8f5b; background: #eefaf4; }
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 16px 0; }
.metric { border: 1px solid #d6e0f5; background: #ffffff; border-radius: 12px; padding: 14px; }
.metric .label { display: block; color: #587099; font-size: 13px; }
.metric .value { display: block; font-size: 28px; font-weight: 700; color: #0b1f44; margin-top: 6px; }
.metric .score { display: inline-block; margin-top: 10px; background: #0b1f44; color: white; border-radius: 999px; padding: 4px 10px; font-size: 12px; }
.diagram { margin: 18px 0; padding: 14px; background: #ffffff; border: 1px solid #d6e0f5; border-radius: 14px; }
.diagram figcaption { font-weight: 600; color: #0b1f44; margin-bottom: 10px; }
pre { background: #0f1728; color: #f8fbff; padding: 16px; border-radius: 12px; overflow: auto; }
code { font-family: 'SFMono-Regular', Consolas, monospace; }
"#
}
