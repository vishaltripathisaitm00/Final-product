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

// ─── Search provider keys (set from stored settings, fall back to env) ──────
// The chat-stream calls setSearchKeys() with the operator's saved Tavily/Brave
// keys so web search works without env vars — paste once in Settings.
let _searchKeys: { tavily?: string; brave?: string; gemini?: string } = {};
export function setSearchKeys(keys: { tavily?: string; brave?: string; gemini?: string }): void {
  if (keys.tavily) _searchKeys.tavily = keys.tavily;
  if (keys.brave) _searchKeys.brave = keys.brave;
  if (keys.gemini) _searchKeys.gemini = keys.gemini;
}
const tavilyKey = () => _searchKeys.tavily || process.env.TAVILY_API_KEY;
const braveKey = () => _searchKeys.brave || process.env.BRAVE_SEARCH_API_KEY;
const geminiSearchKey = () => _searchKeys.gemini || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

// ─── web_search ──────────────────────────────────────────────────────

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

interface SearchOk {
  ok: true;
  provider: "gemini-google" | "tavily" | "brave" | "duckduckgo" | "yahoo";
  query: string;
  count: number;
  results: SearchResult[];
  /** Grounded summary answer (Gemini Google Search provides this directly). */
  answer?: string;
}

interface SearchErr {
  ok: false;
  error: string;
  detail?: string;
}

// ── Query refinement — turn a natural-language question into an effective
// search query, the way a skilled researcher would. Removes conversational
// filler, detects the technical domain, and appends disambiguating context so
// "why are my pods crashlooping" no longer surfaces "PODS the moving company".
const STOPWORDS = new Set(["the","a","an","is","are","am","do","does","did","my","your","our","i","we","you","why","how","what","when","where","which","please","help","me","to","of","in","on","for","and","or","with","that","this","it","its","be","can","could","should","would","get","got","getting","there","their"]);

// Domain signatures → context terms appended to disambiguate the search.
const DOMAIN_CONTEXT: Array<{ re: RegExp; add: string }> = [
  { re: /\bpod(s)?\b|crashloop|kubelet|namespace|deployment|kubectl|helm|ingress|\bk8s\b|kubernetes|openshift|\bocp\b|node ?not ?ready|imagepull|oomkill/i, add: "kubernetes" },
  { re: /\bcve\b|vulnerab|exploit|rce\b|sql ?inject|\bxss\b|\bssrf\b|privilege escal|security advisory/i, add: "security advisory CVE" },
  { re: /terraform|\bhcl\b|provider block|tfstate/i, add: "terraform" },
  { re: /docker|container image|dockerfile|registry/i, add: "docker container" },
  { re: /prometheus|grafana|alertmanager|promql|metrics/i, add: "observability prometheus" },
  { re: /postgres|mysql|mongodb|database|\bsql\b|query plan|index/i, add: "database" },
];

export function refineSearchQuery(raw: string): string {
  const q = raw.trim();
  if (!q) return q;
  // If the user already wrote a tight keyword query, leave it alone.
  const wordCount = q.split(/\s+/).length;
  // Strip leading "why/how/what is ..." framing + trailing punctuation.
  let core = q.replace(/^\s*(why|how|what|when|where|can|could|should|do|does|is|are)\b.*?\b(my|the|a|an|is|are|do|does|to)\b/i, "").trim() || q;
  // Drop conversational filler words, keep technical tokens.
  const tokens = core.split(/\s+/).filter((t) => {
    const w = t.toLowerCase().replace(/[^a-z0-9+.\-/]/g, "");
    return w.length > 1 && !STOPWORDS.has(w);
  });
  let refined = tokens.join(" ") || q;
  // Append a domain context term if recognised and not already present.
  for (const d of DOMAIN_CONTEXT) {
    if (d.re.test(q) && !new RegExp(d.add.split(" ")[0]!, "i").test(refined)) {
      refined = `${refined} ${d.add}`;
      break;
    }
  }
  // Very short queries: keep original (refinement adds little).
  return wordCount <= 3 ? q : refined.slice(0, 180);
}

// Relevance: how well a result matches the query's meaningful terms (0..1).
function relevanceScore(queryTerms: string[], r: SearchResult): number {
  if (queryTerms.length === 0) return 0.5;
  const hay = `${r.title ?? ""} ${r.snippet ?? ""}`.toLowerCase();
  let hits = 0;
  for (const t of queryTerms) if (hay.includes(t)) hits++;
  return hits / queryTerms.length;
}

export function rankSearchResults(results: SearchResult[], limit: number, queryForRelevance = ""): SearchResult[] {
  const qTerms = queryForRelevance.toLowerCase().split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9+.\-]/g, ""))
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
  return rankSearchResultsInner(results, limit, qTerms);
}

function rankSearchResultsInner(results: SearchResult[], limit: number, qTerms: string[]): SearchResult[] {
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

    // Relevance: reward query-term overlap heavily, penalize off-topic results.
    const rel = relevanceScore(qTerms, r);
    const authoritative = score >= 50; // tech/vendor/docs domain bonus already applied
    score += rel * 120;            // strong pull toward on-topic results
    if (qTerms.length >= 2 && rel === 0) score -= 120; // clearly off-topic

    return { result: r, score, rel, authoritative };
  });

  scored.sort((a, b) => b.score - a.score);
  // Relevance threshold: with a multi-term query, a result must either cover a
  // meaningful share of the query terms OR come from an authoritative domain.
  // A single ambiguous-term match ("PODS the moving company") is dropped.
  const minRel = qTerms.length >= 3 ? 0.5 : qTerms.length === 2 ? 0.5 : 0;
  const relevant = scored.filter((s) => s.rel >= minRel || (s.authoritative && s.rel > 0));
  const pool = relevant.length > 0 ? relevant : scored; // never return empty
  return pool.map(s => s.result).slice(0, limit);
}

export async function webSearchTool(args: { query: string; limit?: number }): Promise<SearchOk | SearchErr> {
  const query = (args.query ?? "").trim();
  if (!query) {
    auditTool({ actor: "agent", tool: "web_search", outcome: "denied", reason: "empty query" });
    return { ok: false, error: "empty_query", detail: "Pass a non-empty `query` string." };
  }
  const limit = Math.max(1, Math.min(20, args.limit ?? 5));

  // Refine the natural-language question into an effective search query.
  const refined = refineSearchQuery(query);
  const searchQuery = refined || query;

  // Retrieve raw search results using preferred backend (fetch extra to re-rank).
  // PRIORITY: Gemini Google Search grounding — FREE with the user's existing
  // Gemini key, real Google results + a grounded summary + citations. No paid
  // service. Falls back to Tavily/Brave (if configured) then HTML scrapers.
  let res: SearchOk | SearchErr;
  if (geminiSearchKey()) {
    res = await searchViaGeminiGoogle(query, geminiSearchKey()!, limit);
    if (!res.ok) {
      // Gemini unavailable → fall through to the next backend.
      res = tavilyKey() ? await searchViaTavily(searchQuery, limit * 3)
          : braveKey() ? await searchViaBrave(searchQuery, limit * 3)
          : await searchViaYahoo(searchQuery, limit * 3);
      if (!res.ok) res = await searchViaDuckDuckGo(searchQuery, limit * 3);
    }
  } else if (tavilyKey()) {
    res = await searchViaTavily(searchQuery, limit * 3);
  } else if (braveKey()) {
    res = await searchViaBrave(searchQuery, limit * 3);
  } else {
    const yahooRes = await searchViaYahoo(searchQuery, limit * 3);
    if (yahooRes.ok && yahooRes.results.length > 0) {
      res = yahooRes;
    } else {
      res = await searchViaDuckDuckGo(searchQuery, limit * 3);
    }
  }

  // Gemini already returns Google-ranked, relevant results — skip re-ranking it.
  if (res.ok && res.provider === "gemini-google") {
    res.query = query;
    return res;
  }

  if (res.ok) {
    // Rank + relevance-filter against the ORIGINAL query's intent.
    res.results = rankSearchResults(res.results, limit, `${query} ${searchQuery}`);
    res.count = res.results.length;
    res.query = query; // report the user's intent, not the refined string
  }
  return res;
}

/**
 * Gemini Google Search grounding — the FREE, best-quality web search using the
 * operator's existing Gemini key. Gemini runs a real Google search, grounds its
 * answer, and returns citation chunks (title + uri). We surface both the grounded
 * summary AND the source list. No paid search service required.
 * Docs: generativelanguage.googleapis.com …:generateContent with the
 * `google_search` tool (Gemini 2.0+) — falls back to `google_search_retrieval`.
 */
async function searchViaGeminiGoogle(query: string, key: string, limit: number): Promise<SearchOk | SearchErr> {
  // Models that support Search grounding, newest first.
  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-pro"];
  const toolVariants = [{ google_search: {} }, { google_search_retrieval: {} }];
  let lastErr = "";

  for (const model of models) {
    for (const tool of toolVariants) {
      try {
        const resp = await safeFetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: query }] }],
              tools: [tool],
            }),
            timeoutMs: 20_000,
          },
        );
        if (!resp.ok) { lastErr = `HTTP ${resp.status}`; continue; }
        const j = JSON.parse(resp.body) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
            groundingMetadata?: {
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
              webSearchQueries?: string[];
            };
          }>;
        };
        const cand = j.candidates?.[0];
        if (!cand) { lastErr = "no candidate"; continue; }
        const answer = (cand.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
        const chunks = cand.groundingMetadata?.groundingChunks ?? [];
        const results: SearchResult[] = chunks
          .map((c) => ({ title: c.web?.title ?? "", url: c.web?.uri ?? "", snippet: "" }))
          .filter((r) => r.url)
          .slice(0, limit);

        // Success if we got either grounded sources OR a grounded answer.
        if (results.length > 0 || answer) {
          auditTool({ actor: "agent", tool: "web_search", outcome: "ok", url: "gemini-google" });
          return { ok: true, provider: "gemini-google", query, count: results.length, results, answer: answer || undefined };
        }
        lastErr = "no grounding returned";
      } catch (e) {
        lastErr = (e as Error).message;
      }
    }
  }
  auditTool({ actor: "agent", tool: "web_search", outcome: "error", url: "gemini-google", reason: lastErr });
  return { ok: false, error: "gemini_search_failed", detail: lastErr };
}

async function searchViaTavily(query: string, limit: number): Promise<SearchOk | SearchErr> {
  const body = JSON.stringify({
    api_key:        tavilyKey(),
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
      "x-subscription-token": braveKey() ?? "",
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

    // 2. Scan via <h3> tags
    const h3Regex = /<h3[^>]*>([\s\S]*?)<\/h3>/gi;
    let match: RegExpExecArray | null;
    while ((match = h3Regex.exec(html)) !== null && results.length < limit) {
      const h3Full = match[0];
      const h3Content = match[1] ?? "";
      const h3Index = match.index;

      const title = htmlToText(h3Content).replace(/\s+/g, " ").trim();
      if (!title) continue;

      // Skip non-organic titles
      if (
        title === "Videos" ||
        title === "Related searches" ||
        title.includes("Images for") ||
        title.includes("Feedback")
      ) {
        continue;
      }

      // Extract href link
      let href = "";
      const innerLinkMatch = h3Content.match(/<a[^>]*href="([^"]+)"/i);
      if (innerLinkMatch) {
        href = innerLinkMatch[1] ?? "";
      } else {
        // Enclosing <a> tag case: look back 1000 characters for the nearest <a href=
        const startIdx = Math.max(0, h3Index - 1000);
        const preSlice = html.substring(startIdx, h3Index);
        const lastAMatch = [...preSlice.matchAll(/<a[^>]*href="([^"]+)"/gi)].pop();
        if (lastAMatch) {
          href = lastAMatch[1] ?? "";
        }
      }

      if (!href) continue;

      // Decode Yahoo redirection URL
      if (href.includes("RU=")) {
        const ruMatch = href.match(/RU=([^/&]+)/);
        if (ruMatch && ruMatch[1]) {
          try {
            href = decodeURIComponent(ruMatch[1]);
          } catch {
            // fallback
          }
        }
      }

      // Extract closest following snippet
      const endIdx = h3Index + h3Full.length;
      const postSlice = html.substring(endIdx, endIdx + 1200);
      let snippet = "";

      const compTextMatch = postSlice.match(/<div class="[^"]*compText[^"]*">([\s\S]*?)<\/div>/i);
      if (compTextMatch) {
        snippet = htmlToText(compTextMatch[1] ?? "");
      } else {
        const pMatch = postSlice.match(/<p class="[^"]*fc-dustygray[^"]*">([\s\S]*?)<\/p>/i);
        if (pMatch) {
          snippet = htmlToText(pMatch[1] ?? "");
        }
      }

      snippet = snippet.replace(/\s+/g, " ").trim();

      if (
        href &&
        title &&
        snippet &&
        !snippet.toLowerCase().includes("powered by") &&
        !snippet.toLowerCase().includes("more from yahoo")
      ) {
        results.push({
          title,
          url: href,
          snippet: redactSecrets(snippet).slice(0, 400),
        });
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
