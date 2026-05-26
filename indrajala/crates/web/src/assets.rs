#[allow(dead_code)]
pub fn holonova_html() -> &'static str {
    aether_redirect_html()
}

pub fn classic_html() -> &'static str {
    aether_redirect_html()
}

pub fn mermaid_js() -> &'static str {
    ""
}

pub fn three_js() -> &'static str {
    ""
}

fn aether_redirect_html() -> &'static str {
    r#"<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="refresh" content="0; url=http://localhost:5173" />
    <title>INDRAJALA AETHER</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #05060f; color: #f0f4ff; }
      a { color: #5fc8ff; }
    </style>
  </head>
  <body>
    <main>
      <h1>INDRAJALA AETHER</h1>
      <p>The embedded legacy UI has been retired. Open the AETHER app at <a href="http://localhost:5173">localhost:5173</a>.</p>
    </main>
  </body>
</html>"#
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_assets_point_to_aether_without_shipping_embedded_bundles() {
        assert_eq!(holonova_html(), classic_html());
        let html = classic_html();
        assert!(html.starts_with("<!doctype html>"));
        assert!(html.contains("localhost:5173"));
        assert!(html.contains("INDRAJALA AETHER"));
        assert_eq!(mermaid_js(), "");
        assert_eq!(three_js(), "");
    }
}
