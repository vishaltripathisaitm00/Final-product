/* ───────────────────────────────────────────────────────────────────────────
 * /api/v1/ai/* — refined AI feature endpoints:
 *   - Prompt library CRUD
 *   - Multi-model comparison
 *   - Cost estimate for a (prompt, output) pair
 * ─────────────────────────────────────────────────────────────────────────── */

import { Router } from "express";
import { z } from "zod";
import {
  createPrompt, deletePrompt, getPrompt, listPrompts, updatePrompt, bumpUsage,
  type PromptCategory,
} from "../promptLibrary.js";
import { computeCost, getPrice, approxTokens } from "../pricing.js";
import { fetchAllProviders, selectModelForTask, classifyTask } from "../modelRegistry.js";
import { logger } from "../logger.js";

export const aiFeatures = Router();

/* ─── Prompt library ───────────────────────────────────────────────────── */
const CategoryZ = z.enum(["general", "coding", "diagram", "writing", "analysis", "research", "devops", "security", "data", "creative", "custom"]);
const createPromptSchema = z.object({
  title: z.string().min(1).max(160),
  prompt: z.string().min(1).max(20_000),
  description: z.string().max(500).optional().default(""),
  category: CategoryZ.optional().default("general"),
  tags: z.array(z.string().max(40)).max(20).optional().default([]),
  pinned: z.boolean().optional().default(false),
});
const updatePromptSchema = createPromptSchema.partial();

aiFeatures.get("/ai/prompts", async (_req, res, next) => {
  try { res.json({ items: await listPrompts() }); }
  catch (err) { next(err); }
});
aiFeatures.get("/ai/prompts/:id", async (req, res, next) => {
  try {
    const p = await getPrompt(req.params.id!);
    if (!p) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ prompt: p });
  } catch (err) { next(err); }
});
aiFeatures.post("/ai/prompts", async (req, res, next) => {
  try {
    const input = createPromptSchema.parse(req.body ?? {});
    const created = await createPrompt(input);
    res.status(201).json({ prompt: created });
  } catch (err) { next(err); }
});
aiFeatures.patch("/ai/prompts/:id", async (req, res, next) => {
  try {
    const patch = updatePromptSchema.parse(req.body ?? {});
    const updated = await updatePrompt(req.params.id!, patch);
    if (!updated) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ prompt: updated });
  } catch (err) { next(err); }
});
aiFeatures.delete("/ai/prompts/:id", async (req, res, next) => {
  try {
    const ok = await deletePrompt(req.params.id!);
    if (!ok) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ deleted: true });
  } catch (err) { next(err); }
});
aiFeatures.post("/ai/prompts/:id/use", async (req, res, next) => {
  try { await bumpUsage(req.params.id!); res.json({ ok: true }); }
  catch (err) { next(err); }
});

/* ─── Multi-model comparison ──────────────────────────────────────────── */
const compareSchema = z.object({
  prompt: z.string().min(1).max(20_000),
  vaultKeys: z.record(z.string()).optional().default({}),
  vaultUrls: z.record(z.string()).optional().default({}),
  providers: z.array(z.string()).min(1).max(6).optional(),  // explicit list, else use available
  perRequestTimeoutMs: z.number().min(5000).max(120_000).optional().default(60_000),
});

aiFeatures.post("/ai/compare", async (req, res, next) => {
  try {
    const { prompt, vaultKeys, vaultUrls, providers, perRequestTimeoutMs } = compareSchema.parse(req.body ?? {});
    const registry = await fetchAllProviders(vaultKeys, vaultUrls);
    const targetProviders = providers && providers.length > 0
      ? providers.filter((p) => registry[p]?.length)
      : Object.keys(registry).slice(0, 4); // up to 4 by default

    if (targetProviders.length === 0) {
      res.status(400).json({ error: "no_providers", message: "Configure at least one provider API key, or specify providers explicitly." });
      return;
    }

    const startTime = Date.now();
    const calls = targetProviders.map(async (p) => {
      const top = registry[p]?.[0];
      if (!top) return { provider: p, error: "no_model" };
      const t0 = Date.now();
      try {
        const text = await callOne(p, vaultKeys[p] || "", top.id, prompt, vaultUrls, perRequestTimeoutMs);
        const elapsedMs = Date.now() - t0;
        if (!text) return { provider: p, model: top.id, error: "no_response", elapsedMs };
        const cost = computeCost(p, top.id, prompt, text);
        return { provider: p, model: top.id, modelDisplayName: top.displayName ?? top.id, text, elapsedMs, cost };
      } catch (err) {
        return { provider: p, model: top.id, error: (err as Error).message, elapsedMs: Date.now() - t0 };
      }
    });

    const results = await Promise.all(calls);
    res.json({ totalElapsedMs: Date.now() - startTime, results });
  } catch (err) { next(err); }
});

async function callOne(provider: string, key: string, model: string, prompt: string, vaultUrls: Record<string, string>, timeoutMs: number): Promise<string | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    if (provider === "gemini" && key) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || null;
    }
    if (provider === "openai" && key) {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json?.choices?.[0]?.message?.content || null;
    }
    if (provider === "anthropic" && key) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as { content?: Array<{ text?: string }> };
      return json?.content?.map((c) => c.text || "").join("") || null;
    }
    if (provider === "groq" && key) {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json?.choices?.[0]?.message?.content || null;
    }
    if (provider === "mistral" && key) {
      const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json?.choices?.[0]?.message?.content || null;
    }
    if (provider === "ollama") {
      const base = vaultUrls.ollama || "http://localhost:11434";
      const r = await fetch(`${base}/api/generate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt, stream: false }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as { response?: string };
      return json?.response || null;
    }
    return null;
  } catch (err) {
    logger.warn(`compare/${provider}/${model} error: ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ─── Cost estimate (offline math, no provider call) ──────────────────── */
aiFeatures.post("/ai/cost/estimate", (req, res, next) => {
  try {
    const body = req.body as { provider?: string; model?: string; inputText?: string; outputText?: string };
    if (!body.provider || !body.model) { res.status(400).json({ error: "provider_and_model_required" }); return; }
    const inputText = body.inputText || "";
    const outputText = body.outputText || "";
    const breakdown = computeCost(body.provider, body.model, inputText, outputText);
    res.json({ ...breakdown, pricing: getPrice(body.provider, body.model) });
  } catch (err) { next(err); }
});

aiFeatures.get("/ai/cost/pricing/:provider/:model", (req, res) => {
  res.json({ pricing: getPrice(req.params.provider!, req.params.model!) });
});

/* ─── Smart task classification (re-exposed conveniently) ──────────────── */
/* ─── @-mention resolver: expands `@card:abc12`, `@diagram:xyz789` etc. inline ── */
aiFeatures.post("/ai/mentions/resolve", async (req, res, next) => {
  try {
    const body = req.body as { text?: string };
    const text = body.text ?? "";
    const MENTION_RE = /@(card|diagram|prompt):([a-zA-Z0-9-]{4,40})/g;
    const matches: Array<{ kind: string; id: string; raw: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = MENTION_RE.exec(text)) !== null) matches.push({ kind: m[1]!, id: m[2]!, raw: m[0] });
    if (matches.length === 0) { res.json({ expanded: text, mentions: [] }); return; }

    const resolved: Array<{ raw: string; content: string }> = [];
    for (const mm of matches) {
      try {
        if (mm.kind === "card") {
          const r = await fetch(`http://localhost:${process.env.PORT || 4317}/api/v1/cards`);
          if (r.ok) {
            const j = await r.json() as { cards?: Array<{ id: string; title: string; description?: string; severity?: string; status?: string }> };
            const c = (j.cards || []).find((c) => c.id.startsWith(mm.id));
            if (c) resolved.push({ raw: mm.raw, content: `[Card #${c.id.slice(0, 8)}: "${c.title}"${c.severity ? `, ${c.severity}` : ""}${c.status ? `, ${c.status}` : ""}${c.description ? `, ${c.description.slice(0, 200)}` : ""}]` });
          }
        } else if (mm.kind === "diagram") {
          const { getDiagram } = await import("../citra.js");
          const items = await (await import("../citra.js")).listDiagrams();
          const d = items.find((x) => x.id.startsWith(mm.id));
          if (d) {
            const full = await getDiagram(d.id);
            if (full) resolved.push({ raw: mm.raw, content: `[Diagram "${full.title}" (${full.category}):\n\`\`\`arch\n${full.dsl.slice(0, 2000)}\n\`\`\`]` });
          }
        } else if (mm.kind === "prompt") {
          const { listPrompts } = await import("../promptLibrary.js");
          const items = await listPrompts();
          const p = items.find((x) => x.id.startsWith(mm.id));
          if (p) resolved.push({ raw: mm.raw, content: `[Saved Prompt "${p.title}":\n${p.prompt.slice(0, 1000)}]` });
        }
      } catch { /* skip unresolvable mention */ }
    }

    let expanded = text;
    for (const r of resolved) expanded = expanded.replace(r.raw, r.content);
    res.json({ expanded, mentions: matches, resolved: resolved.length });
  } catch (err) { next(err); }
});

/* ─── Image vision: send an image to the best vision-capable model ─── */
aiFeatures.post("/ai/vision", async (req, res, next) => {
  try {
    const body = req.body as {
      prompt?: string;
      imageDataUrl?: string;        // data:image/...;base64,...
      vaultKeys?: Record<string, string>;
      vaultUrls?: Record<string, string>;
    };
    const prompt = body.prompt ?? "Describe this image in detail.";
    const img = body.imageDataUrl ?? "";
    if (!img.startsWith("data:image/")) { res.status(400).json({ error: "image_required" }); return; }
    const m = img.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!m) { res.status(400).json({ error: "invalid_data_url" }); return; }
    const mime = m[1]!;
    const base64 = m[2]!;

    const { fetchAllProviders, selectModelForTask } = await import("../modelRegistry.js");
    const registry = await fetchAllProviders(body.vaultKeys ?? {}, body.vaultUrls ?? {});
    const choice = selectModelForTask("vision", registry);

    if (!choice) {
      res.status(400).json({
        error: "no_vision_model",
        message: "No vision-capable model configured. Add a Gemini, OpenAI (gpt-4o), or Anthropic (Claude) key in Settings → Providers.",
      });
      return;
    }

    const key = body.vaultKeys?.[choice.provider] ?? "";
    const t0 = Date.now();
    let text: string | null = null;

    try {
      if (choice.provider === "gemini" && key) {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(choice.model.id)}:generateContent?key=${encodeURIComponent(key)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }] }],
          }),
        });
        if (r.ok) {
          const j = await r.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
          text = j?.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || null;
        }
      } else if (choice.provider === "openai" && key) {
        const r = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: choice.model.id,
            messages: [{
              role: "user",
              content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: img } }],
            }],
          }),
        });
        if (r.ok) {
          const j = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
          text = j?.choices?.[0]?.message?.content || null;
        }
      } else if (choice.provider === "anthropic" && key) {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({
            model: choice.model.id, max_tokens: 2000,
            messages: [{
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: mime, data: base64 } },
                { type: "text", text: prompt },
              ],
            }],
          }),
        });
        if (r.ok) {
          const j = await r.json() as { content?: Array<{ text?: string }> };
          text = j?.content?.map((c) => c.text || "").join("") || null;
        }
      }
    } catch { /* will return error below */ }

    const elapsedMs = Date.now() - t0;
    if (!text) {
      res.status(502).json({ error: "vision_failed", provider: choice.provider, model: choice.model.id, elapsedMs });
      return;
    }
    res.json({ text, provider: choice.provider, model: choice.model.id, elapsedMs });
  } catch (err) { next(err); }
});

aiFeatures.post("/ai/classify", (req, res) => {
  const body = req.body as { prompt?: string };
  const task = classifyTask(body.prompt || "");
  res.json({ task });
});

/* ─── Conversation auto-summarization (LLM-based, smart-routed) ─────────── */
aiFeatures.post("/ai/conversations/summarize", async (req, res, next) => {
  try {
    const body = req.body as {
      messages?: Array<{ role: string; content: string }>;
      vaultKeys?: Record<string, string>;
      vaultUrls?: Record<string, string>;
      keepLastN?: number;
    };
    const messages = body.messages ?? [];
    const keepN = Math.max(2, body.keepLastN ?? 6);
    if (messages.length <= keepN + 2) {
      res.json({ summary: null, kept: messages, dropped: 0, reason: "conversation too short" });
      return;
    }
    const toSummarize = messages.slice(0, -keepN);
    const kept = messages.slice(-keepN);

    const conv = toSummarize.map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 800)}`).join("\n\n");
    const summaryPrompt = `Summarize the following earlier conversation in concise bullet points, preserving: user goals, decisions made, technical facts established, and outstanding questions. Keep it under 250 words.\n\n${conv}\n\nSummary:`;

    const { fetchAllProviders, selectModelForTask } = await import("../modelRegistry.js");
    const registry = await fetchAllProviders(body.vaultKeys ?? {}, body.vaultUrls ?? {});
    const choice = selectModelForTask("fast-chat", registry);

    let summary = "(Auto-summary unavailable — configure an LLM provider key.)";
    if (choice) {
      const k = body.vaultKeys?.[choice.provider] ?? "";
      const text = await tryOneSummary(choice.provider, k, choice.model.id, summaryPrompt, body.vaultUrls ?? {});
      if (text) summary = text;
    }
    res.json({ summary, kept, dropped: toSummarize.length, provider: choice?.provider, model: choice?.model.id });
  } catch (err) { next(err); }
});

async function tryOneSummary(p: string, k: string, modelId: string, prompt: string, vaultUrls: Record<string, string>): Promise<string | null> {
  try {
    if (p === "gemini" && k) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(k)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      if (!r.ok) return null;
      const j = await r.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return j?.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || null;
    }
    if ((p === "openai" || p === "groq" || p === "mistral") && k) {
      const base = p === "openai" ? "https://api.openai.com/v1" : p === "groq" ? "https://api.groq.com/openai/v1" : "https://api.mistral.ai/v1";
      const r = await fetch(`${base}/chat/completions`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model: modelId, messages: [{ role: "user", content: prompt }] }),
      });
      if (!r.ok) return null;
      const j = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
      return j?.choices?.[0]?.message?.content || null;
    }
    if (p === "anthropic" && k) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json", "x-api-key": k, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: modelId, max_tokens: 1500, messages: [{ role: "user", content: prompt }] }),
      });
      if (!r.ok) return null;
      const j = await r.json() as { content?: Array<{ text?: string }> };
      return j?.content?.map((c) => c.text || "").join("") || null;
    }
    if (p === "ollama") {
      const base = vaultUrls.ollama || "http://localhost:11434";
      const r = await fetch(`${base}/api/generate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: modelId, prompt, stream: false }),
      });
      if (!r.ok) return null;
      const j = await r.json() as { response?: string };
      return j?.response || null;
    }
    return null;
  } catch { return null; }
}

/* ─── Hallucination heuristics ──────────────────────────────────────────── */
// Catches common signals that an AI may have fabricated something. Not
// authoritative — just useful flags for the user to scrutinize a response.
aiFeatures.post("/ai/hallucination-check", (req, res) => {
  const body = req.body as { text?: string };
  const text = body.text || "";
  const flags: Array<{ kind: string; evidence: string; severity: "info" | "warn" | "high" }> = [];

  // Fabricated URLs (very long random-looking paths)
  const urlRe = /\bhttps?:\/\/[^\s)]+/g;
  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(text)) !== null) {
    const url = m[0];
    if (/example\.com|placeholder|TODO|TBD/.test(url)) flags.push({ kind: "placeholder_url", evidence: url, severity: "high" });
    if (url.length > 200) flags.push({ kind: "suspicious_url", evidence: url.slice(0, 80) + "...", severity: "warn" });
  }
  // Hedging language often correlates with low confidence
  const hedges = ["I think", "I believe", "probably", "might be", "I'm not sure", "could be", "if I recall", "as far as I know", "to my knowledge"];
  for (const h of hedges) {
    if (text.toLowerCase().includes(h.toLowerCase())) flags.push({ kind: "hedging_language", evidence: h, severity: "info" });
  }
  // Made-up version numbers (very high or zero versions)
  const versionRe = /\bv?(\d{1,4})\.(\d{1,4})(?:\.(\d{1,4}))?\b/g;
  while ((m = versionRe.exec(text)) !== null) {
    const major = parseInt(m[1]!, 10);
    if (major > 50) flags.push({ kind: "suspicious_version", evidence: m[0], severity: "warn" });
  }
  // Future dates (years that haven't happened yet — possible fabrication if claimed historic)
  const currentYear = new Date().getFullYear();
  const yearRe = /\b(20\d{2})\b/g;
  while ((m = yearRe.exec(text)) !== null) {
    const year = parseInt(m[1]!, 10);
    if (year > currentYear + 1) flags.push({ kind: "future_year", evidence: m[0], severity: "info" });
  }
  // Suspicious citations (e.g. "according to a 2024 study" without source)
  const fakeStudyRe = /\baccording\s+to\s+(?:a\s+)?(?:recent\s+)?(?:study|paper|article|report)/gi;
  while ((m = fakeStudyRe.exec(text)) !== null) {
    flags.push({ kind: "unsourced_citation", evidence: m[0], severity: "warn" });
  }

  const score = flags.reduce((acc, f) => acc + (f.severity === "high" ? 3 : f.severity === "warn" ? 2 : 1), 0);
  const confidence = Math.max(0, 100 - score * 6);
  res.json({ flags, score, confidence });
});

/* ─── Cost-aware routing recommendation ────────────────────────────────── */
// Given a budget per request, pick the cheapest model that meets task needs.
aiFeatures.post("/ai/cost-aware-route", async (req, res, next) => {
  try {
    const body = req.body as { task?: string; maxCostPerCallUsd?: number; vaultKeys?: Record<string, string>; vaultUrls?: Record<string, string> };
    const max = body.maxCostPerCallUsd ?? 0.01;
    const { fetchAllProviders } = await import("../modelRegistry.js");
    const { getPrice } = await import("../pricing.js");
    const registry = await fetchAllProviders(body.vaultKeys ?? {}, body.vaultUrls ?? {});
    const candidates: Array<{ provider: string; model: string; estimatedCostPerCall: number }> = [];
    for (const p of Object.keys(registry)) {
      for (const m of registry[p] ?? []) {
        const price = getPrice(p, m.id);
        // Estimate: 1000 input + 500 output tokens
        const estCost = (1000 / 1_000_000) * price.input + (500 / 1_000_000) * price.output;
        if (estCost <= max) candidates.push({ provider: p, model: m.id, estimatedCostPerCall: estCost });
      }
    }
    candidates.sort((a, b) => a.estimatedCostPerCall - b.estimatedCostPerCall);
    res.json({ budget: max, candidates: candidates.slice(0, 10), cheapest: candidates[0] || null });
  } catch (err) { next(err); }
});
