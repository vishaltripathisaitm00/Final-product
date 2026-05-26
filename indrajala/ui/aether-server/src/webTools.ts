// ui/aether-server/src/webTools.ts
//
// Two agentic tools — web_search and web_fetch — gated by the central
// SecurityPolicy. Both:
//   • Pass every outbound URL through `vetEgressUrl` (allowlist + SSRF guard)
//   • Strip operator credentials from outbound headers
//   • Bound response size (1 MB max, 24 KB → context)
//   • Redact secrets from responses before returning to the model
//   • Audit-log every invocation
//
// web_search:
//   - Provider auto-detected from env: Tavily (TAVILY_API_KEY) or
//     Brave (BRAVE_SEARCH_API_KEY), otherwise DuckDuckGo HTML (no key)
//   - Returns structured `{ results: [{title, url, snippet}] }`
//
// web_fetch:
//   - GET only, follows redirects to allowlisted hosts
//   - Strips scripts/styles/iframes, returns clean text + extracted links

import { safeFetch, clampToolOutput, htmlToText, auditTool, redactSecrets } from "./securityPolicy.js";

// ─── web_search ──────────────────────────────────────────────────────

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

interface SearchOk {
  ok: true;
  provider: "tavily" | "brave" | "duckduckgo" | "yahoo";
  query: string;
  count: number;
  results: SearchResult[];
}

interface SearchErr {
  ok: false;
  error: string;
  detail?: string;
}

export function rankSearchResults(results: SearchResult[], limit: number): SearchResult[] {
  const scored = results.map(r => {
    const url = (r.url ?? "").toLowerCase();
    const title = (r.title ?? "").toLowerCase();
    const snippet = (r.snippet ?? "").toLowerCase();
    
    let score = 0;
    
    // Priority 1: Official docs, vendor advisories, status pages
    if (
      url.includes("access.redhat.com") ||
      url.includes("docs.openshift.com") ||
      url.includes("kubernetes.io") ||
      url.includes("nvd.nist.gov") ||
      url.includes("cve.org") ||
      url.includes("github.com/kubernetes") ||
      url.includes("github.com/openshift") ||
      url.includes("status.redhat.com") ||
      url.includes("k8s.io")
    ) {
      score += 100;
    } 
    // Priority 2: Primary tech repositories, major vendors
    else if (
      url.includes("github.com") ||
      url.includes("microsoft.com") ||
      url.includes("aws.amazon.com") ||
      url.includes("google.com") ||
      url.includes("oracle.com") ||
      url.includes("docker.com") ||
      url.includes("hashicorp.com")
    ) {
      score += 50;
    }
    
    // Specific keywords
    if (title.includes("official") || snippet.includes("official")) {
      score += 10;
    }
    if (title.includes("advisory") || snippet.includes("advisory") || title.includes("security bulletin")) {
      score += 20;
    }
    if (title.includes("documentation") || title.includes("docs") || snippet.includes("documentation")) {
      score += 15;
    }
    if (title.includes("status page") || snippet.includes("status page") || url.includes("status")) {
      score += 30;
    }
    
    return { result: r, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map(s => s.result).slice(0, limit);
}

export async function webSearchTool(args: { query: string; limit?: number }): Promise<SearchOk | SearchErr> {
  const query = (args.query ?? "").trim();
  if (!query) {
    auditTool({ actor: "agent", tool: "web_search", outcome: "denied", reason: "empty query" });
    return { ok: false, error: "empty_query", detail: "Pass a non-empty `query` string." };
  }
  const limit = Math.max(1, Math.min(20, args.limit ?? 5));

  // Retrieve raw search results using preferred backend
  let res: SearchOk | SearchErr;
  if (process.env.TAVILY_API_KEY) {
    res = await searchViaTavily(query, limit * 2); // fetch slightly more to allow re-ranking room
  } else if (process.env.BRAVE_SEARCH_API_KEY) {
    res = await searchViaBrave(query, limit * 2);
  } else {
    const yahooRes = await searchViaYahoo(query, limit * 2);
    if (yahooRes.ok && yahooRes.results.length > 0) {
      res = yahooRes;
    } else {
      res = await searchViaDuckDuckGo(query, limit * 2);
    }
  }

  if (res.ok) {
    res.results = rankSearchResults(res.results, limit);
    res.count = res.results.length;
  }
  return res;
}

async function searchViaTavily(query: string, limit: number): Promise<SearchOk | SearchErr> {
  const body = JSON.stringify({
    api_key:        process.env.TAVILY_API_KEY,
    query,
    max_results:    limit,
    include_answer: false,
    search_depth:   "basic",
  });
  const resp = await safeFetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    timeoutMs: 10_000,
  });
  if (!resp.ok) {
    auditTool({ actor: "agent", tool: "web_search", outcome: "error", url: "tavily", reason: resp.error });
    return { ok: false, error: "tavily_failed", detail: resp.error ?? `HTTP ${resp.status}` };
  }
  try {
    const j = JSON.parse(resp.body) as { results?: Array<{ title?: string; url?: string; content?: string }> };
    const results: SearchResult[] = (j.results ?? [])
      .slice(0, limit)
      .filter((r) => typeof r.url === "string")
      .map((r) => ({
        title:   String(r.title ?? "").slice(0, 200),
        url:     String(r.url ?? ""),
        snippet: redactSecrets(String(r.content ?? "")).slice(0, 400),
      }));
    auditTool({ actor: "agent", tool: "web_search", outcome: "ok", url: "tavily" });
    return { ok: true, provider: "tavily", query, count: results.length, results };
  } catch (err) {
    return { ok: false, error: "tavily_parse_failed", detail: err instanceof Error ? err.message : String(err) };
  }
}

async function searchViaBrave(query: string, limit: number): Promise<SearchOk | SearchErr> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`;
  const resp = await safeFetch(url, {
    headers: {
      accept: "application/json",
      "x-subscription-token": process.env.BRAVE_SEARCH_API_KEY ?? "",
    },
    timeoutMs: 10_000,
  });
  if (!resp.ok) {
    auditTool({ actor: "agent", tool: "web_search", outcome: "error", url: "brave", reason: resp.error });
    return { ok: false, error: "brave_failed", detail: resp.error ?? `HTTP ${resp.status}` };
  }
  try {
    const j = JSON.parse(resp.body) as { web?: { results?: Array<{ title?: string; url?: string; description?: string }> } };
    const results: SearchResult[] = (j.web?.results ?? [])
      .slice(0, limit)
      .filter((r) => typeof r.url === "string")
      .map((r) => ({
        title:   String(r.title ?? "").slice(0, 200),
        url:     String(r.url ?? ""),
        snippet: redactSecrets(String(r.description ?? "")).slice(0, 400),
      }));
    auditTool({ actor: "agent", tool: "web_search", outcome: "ok", url: "brave" });
    return { ok: true, provider: "brave", query, count: results.length, results };
  } catch (err) {
    return { ok: false, error: "brave_parse_failed", detail: err instanceof Error ? err.message : String(err) };
  }
}

async function searchViaDuckDuckGo(query: string, limit: number): Promise<SearchOk | SearchErr> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const resp = await safeFetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.5",
    },
    timeoutMs: 10_000,
  });
  if (!resp.ok) {
    auditTool({ actor: "agent", tool: "web_search", outcome: "error", url: "duckduckgo", reason: resp.error });
    return { ok: false, error: "ddg_failed", detail: resp.error ?? `HTTP ${resp.status}` };
  }

  const html = resp.body;
  const results: SearchResult[] = [];
  try {
    const bodyBlocks = html.split('class="links_main links_deep result__body"');
    for (let i = 1; i < bodyBlocks.length && results.length < limit; i++) {
      const block = bodyBlocks[i];
      if (!block) continue;
      const aMatch = block.match(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!aMatch || !aMatch[1] || !aMatch[2]) continue;

      let href = aMatch[1];
      if (href.includes("uddg=")) {
        const match = href.match(/uddg=([^&]+)/);
        if (match && match[1]) {
          try {
            href = decodeURIComponent(match[1]);
          } catch {
            // fallback
          }
        }
      }
      if (href.startsWith("//")) {
        href = "https:" + href;
      }
      const title = htmlToText(aMatch[2]).replace(/\s+/g, " ").trim();
      const snippetMatch = block.match(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i);
      const snippet = snippetMatch && snippetMatch[1]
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

    if (results.length > 0) {
      auditTool({ actor: "agent", tool: "web_search", outcome: "ok", url: "duckduckgo" });
      return { ok: true, provider: "duckduckgo", query, count: results.length, results };
    }
    return { ok: false, error: "ddg_empty", detail: "No results parsed from HTML." };
  } catch (err) {
    return { ok: false, error: "ddg_parse_failed", detail: err instanceof Error ? err.message : String(err) };
  }
}

async function searchViaYahoo(query: string, limit: number): Promise<SearchOk | SearchErr> {
  const url = `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`;
  const resp = await safeFetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    timeoutMs: 10_000,
  });
  if (!resp.ok) {
    auditTool({ actor: "agent", tool: "web_search", outcome: "error", url: "yahoo", reason: resp.error });
    return { ok: false, error: "yahoo_failed", detail: resp.error ?? `HTTP ${resp.status}` };
  }

  const results: SearchResult[] = [];
  try {
    const html = resp.body;

    // 1. Check for Yahoo Weather Card
    const wMatch = html.match(/<div class="compWeatherInfo[^>]*>([\s\S]*?)<div class="imperial-metric[^>]*>([\s\S]*?)<\/div>/i);
    if (wMatch) {
      const cleanW = htmlToText(wMatch[0]).replace(/\s+/g, " ").trim();
      results.push({
        title: "Yahoo Direct Weather Card",
        url: `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`,
        snippet: redactSecrets(cleanW).slice(0, 400),
      });
    }

    // 2. Extract paired compTitle (h3) and compText (snippet) blocks
    const itemPat = /<h3[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<div class="compText[^>]*>([\s\S]*?)<\/div>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemPat.exec(html)) && results.length < limit) {
      const h3Content = m[1]!;
      const snippetContent = m[2]!;
      
      const linkMatch = h3Content.match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (linkMatch) {
        let href = linkMatch[1]!;
        if (href.includes("RU=")) {
          const ruMatch = href.match(/RU=([^/&]+)/);
          if (ruMatch && ruMatch[1]) {
            try {
              href = decodeURIComponent(ruMatch[1]);
            } catch {
              // fallback if decode fails
            }
          }
        }
        const title = htmlToText(linkMatch[2]!).replace(/\s+/g, " ").trim();
        const snippet = htmlToText(snippetContent).replace(/\s+/g, " ").trim();
        if (title && snippet && !snippet.toLowerCase().includes("powered by") && !snippet.toLowerCase().includes("more from yahoo")) {
          results.push({
            title,
            url: href,
            snippet: redactSecrets(snippet).slice(0, 400),
          });
        }
      }
    }

    // 3. Fallback to independent list extraction and zip if paired matching returned nothing
    if (results.length === 0) {
      const linkPat = /<h3[^>]*><a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const links: Array<{ url: string; title: string }> = [];
      let lm: RegExpExecArray | null;
      while ((lm = linkPat.exec(html)) && links.length < limit) {
        let href = lm[1]!;
        if (href.includes("RU=")) {
          const ruMatch = href.match(/RU=([^/&]+)/);
          if (ruMatch && ruMatch[1]) {
            try {
              href = decodeURIComponent(ruMatch[1]);
            } catch {}
          }
        }
        const title = htmlToText(lm[2]!).replace(/\s+/g, " ").trim();
        if (title && href) {
          links.push({ url: href, title });
        }
      }

      const compTextPat = /<div class="compText[^>]*>([\s\S]*?)<\/div>/gi;
      const snippets: string[] = [];
      let sm: RegExpExecArray | null;
      while ((sm = compTextPat.exec(html)) && snippets.length < limit) {
        const snippet = htmlToText(sm[1]!).replace(/\s+/g, " ").trim();
        if (snippet && !snippet.toLowerCase().includes("powered by") && !snippet.toLowerCase().includes("more from yahoo")) {
          snippets.push(snippet);
        }
      }

      for (let i = 0; i < Math.max(links.length, snippets.length) && results.length < limit; i++) {
        const link = links[i];
        const snippet = snippets[i];
        if (link && snippet) {
          results.push({
            title: link.title,
            url: link.url,
            snippet: redactSecrets(snippet).slice(0, 400),
          });
        }
      }
    }

    if (results.length > 0) {
      auditTool({ actor: "agent", tool: "web_search", outcome: "ok", url: "yahoo" });
      return { ok: true, provider: "yahoo", query, count: results.length, results };
    }
    return { ok: false, error: "yahoo_empty", detail: "No organic results parsed from Yahoo Search." };
  } catch (err) {
    return { ok: false, error: "yahoo_parse_failed", detail: err instanceof Error ? err.message : String(err) };
  }
}


// ─── web_fetch ───────────────────────────────────────────────────────

interface FetchOk {
  ok: true;
  url: string;
  status: number;
  content_type: string;
  title: string;
  text: string;
  links: Array<{ href: string; text: string }>;
  truncated: boolean;
}
interface FetchErr {
  ok: false;
  error: string;
  detail?: string;
}

export async function webFetchTool(args: { url: string; max_chars?: number }): Promise<FetchOk | FetchErr> {
  const url = (args.url ?? "").trim();
  if (!url) {
    auditTool({ actor: "agent", tool: "web_fetch", outcome: "denied", reason: "empty url" });
    return { ok: false, error: "empty_url", detail: "Pass a `url` string." };
  }
  const maxChars = Math.max(500, Math.min(20_000, args.max_chars ?? 6_000));

  const resp = await safeFetch(url, {
    headers: { accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5" },
    timeoutMs: 10_000,
  });
  if (!resp.ok) {
    auditTool({ actor: "agent", tool: "web_fetch", outcome: resp.error ? "denied" : "error", url, reason: resp.error });
    return { ok: false, error: resp.error ? "egress_denied" : "fetch_failed", detail: resp.error ?? `HTTP ${resp.status}` };
  }

  const contentType = (resp.headers["content-type"] ?? "").toLowerCase();
  let text = "";
  let title = "";
  let links: Array<{ href: string; text: string }> = [];

  if (contentType.includes("html")) {
    // Extract <title>
    const titleMatch = resp.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    title = titleMatch ? htmlToText(titleMatch[1]!).slice(0, 200) : "";
    // Extract first 24 anchors before stripping tags
    const anchorPat = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((m = anchorPat.exec(resp.body)) && links.length < 24) {
      const href = m[1]!;
      // Drop in-page anchors and javascript: hrefs
      if (href.startsWith("#") || /^javascript:/i.test(href)) continue;
      let absolute = href;
      try { absolute = new URL(href, url).toString(); } catch { continue; }
      if (seen.has(absolute)) continue;
      seen.add(absolute);
      const linkText = htmlToText(m[2] ?? "").slice(0, 120) || absolute;
      links.push({ href: absolute, text: linkText });
    }
    text = htmlToText(resp.body);
  } else if (contentType.startsWith("application/json") || contentType.startsWith("text/")) {
    text = resp.body;
  } else {
    auditTool({ actor: "agent", tool: "web_fetch", outcome: "denied", url, reason: `unsupported content-type ${contentType}` });
    return { ok: false, error: "unsupported_content_type", detail: `Refusing to return ${contentType} to the agent` };
  }

  const clamped = clampToolOutput(text);
  const finalText = clamped.content.slice(0, maxChars);
  const truncated = clamped.truncated || resp.truncated || finalText.length < clamped.content.length;

  auditTool({ actor: "agent", tool: "web_fetch", outcome: "ok", url });
  return {
    ok: true,
    url,
    status: resp.status,
    content_type: contentType,
    title,
    text: finalText,
    links,
    truncated,
  };
}
