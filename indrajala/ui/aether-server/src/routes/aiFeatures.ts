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
aiFeatures.post("/ai/classify", (req, res) => {
  const body = req.body as { prompt?: string };
  const task = classifyTask(body.prompt || "");
  res.json({ task });
});
