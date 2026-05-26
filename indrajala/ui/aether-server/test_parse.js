import fs from "fs";
import { htmlToText, redactSecrets } from "./src/securityPolicy.js";

function parseHtml(html, limit = 5) {
  const results = [];
  const bodyBlocks = html.split('class="links_main links_deep result__body"');
  for (let i = 1; i < bodyBlocks.length && results.length < limit; i++) {
    const block = bodyBlocks[i];
    const aMatch = block.match(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!aMatch) continue;
    
    let href = aMatch[1];
    if (href.includes("uddg=")) {
      const match = href.match(/uddg=([^&]+)/);
      if (match && match[1]) {
        try {
          href = decodeURIComponent(match[1]);
        } catch {}
      }
    }
    if (href.startsWith("//")) {
      href = "https:" + href;
    }
    const title = htmlToText(aMatch[2]).replace(/\s+/g, " ").trim();
    const snippetMatch = block.match(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i);
    const snippet = snippetMatch 
      ? htmlToText(snippetMatch[1]).replace(/\s+/g, " ").trim()
      : "";
      
    if (title && href) {
      results.push({
        title,
        url: href,
        snippet: redactSecrets(snippet).slice(0, 400),
      });
    }
  }
  return results;
}

const html = fs.readFileSync("ddg_html_out.html", "utf-8");
const results = parseHtml(html, 3);
console.log("Parsed results:", JSON.stringify(results, null, 2));
