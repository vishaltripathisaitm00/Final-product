/* ───────────────────────────────────────────────────────────────────────────
 * /api/v1/diagrams · Citra REST API
 * ─────────────────────────────────────────────────────────────────────────── */

import { Router } from "express";
import { z } from "zod";
import {
  buildFromCatalog,
  buildGeneratorPrompt,
  buildHeuristicDsl,
  createDiagram,
  deleteDiagram,
  detectCatalogFromPrompt,
  extractDslFromText,
  getDiagram,
  listCatalogTemplates,
  listDiagrams,
  parseDsl,
  updateDiagram,
  validateDsl,
  type DiagramCategory,
  type DiagramStatus,
  type DiagramSource,
} from "../citra.js";
import { logger } from "../logger.js";
import { fetchAllProviders, selectModelForTask, classifyTask, type ModelChoice, type ProviderRegistry, type TaskType } from "../modelRegistry.js";

export const citra = Router();

// ── Live model registry endpoint — fetches latest models from each provider ──
// Cached 1h per (provider, key-prefix). Used by Settings → Providers UI and by
// the task router internally.
citra.post("/ai/models/available", async (req, res, next) => {
  try {
    const body = req.body as { vaultKeys?: Record<string, string>; vaultUrls?: Record<string, string> };
    const registry = await fetchAllProviders(body.vaultKeys ?? {}, body.vaultUrls ?? {});
    res.json({ registry, providerCount: Object.keys(registry).length, totalModels: Object.values(registry).reduce((acc, ms) => acc + ms.length, 0) });
  } catch (err) { next(err); }
});

// ── Best-model-for-task selector — public endpoint ───────────────────────────
citra.post("/ai/models/select", async (req, res, next) => {
  try {
    const body = req.body as { task?: TaskType; prompt?: string; vaultKeys?: Record<string, string>; vaultUrls?: Record<string, string> };
    const task: TaskType = body.task || (body.prompt ? classifyTask(body.prompt) : "default");
    const registry = await fetchAllProviders(body.vaultKeys ?? {}, body.vaultUrls ?? {});
    const choice = selectModelForTask(task, registry);
    res.json({ task, choice, available: Object.fromEntries(Object.entries(registry).map(([p, ms]) => [p, ms.slice(0, 6).map((m) => m.id)])) });
  } catch (err) { next(err); }
});

const DiagramCategoryZ = z.enum([
  "kubernetes", "openshift", "aws", "gcp", "azure",
  "microservices", "event-driven", "serverless",
  "data-platform", "ai-ml", "custom",
]);

const createSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(""),
  dsl: z.string().min(1).max(60_000),
  category: DiagramCategoryZ.optional().default("custom"),
  tags: z.array(z.string().max(40)).max(20).optional().default([]),
  status: z.enum(["draft", "published"]).optional().default("draft"),
  source: z.enum(["user", "ai", "catalog"]).optional().default("user"),
  catalogTemplateId: z.string().optional(),
});

const updateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  dsl: z.string().min(1).max(60_000).optional(),
  category: DiagramCategoryZ.optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  status: z.enum(["draft", "published"]).optional(),
});

const validateSchema = z.object({ dsl: z.string().min(1).max(60_000) });

const generateSchema = z.object({
  prompt: z.string().min(3).max(2000),
  vaultKeys: z.record(z.string()).optional().default({}),
  vaultUrls: z.record(z.string()).optional().default({}),
  preferredProvider: z.string().optional(),
  attachedText: z.string().max(120_000).optional().default(""),
  generateLld: z.boolean().optional().default(false),
});

const instantiateSchema = z.object({
  params: z.record(z.unknown()).optional().default({}),
  save: z.boolean().optional().default(false),
});

// ── List diagrams ────────────────────────────────────────────────────────────
citra.get("/diagrams", async (_req, res, next) => {
  try { res.json({ items: await listDiagrams() }); }
  catch (err) { next(err); }
});

// ── Catalog templates ────────────────────────────────────────────────────────
citra.get("/diagrams/catalog", (_req, res) => {
  res.json({ templates: listCatalogTemplates() });
});

// ── Instantiate from catalog (build DSL, optionally save as a Diagram) ──────
citra.post("/diagrams/catalog/:templateId/instantiate", async (req, res, next) => {
  try {
    const { params, save } = instantiateSchema.parse(req.body ?? {});
    const built = buildFromCatalog(req.params.templateId!, params);
    if (!built) {
      res.status(404).json({ error: "template_not_found" });
      return;
    }
    if (save) {
      const created = await createDiagram({
        title: built.template.title,
        description: built.template.description,
        dsl: built.dsl,
        category: built.template.category as DiagramCategory,
        tags: built.template.tags,
        status: "draft" as DiagramStatus,
        source: "catalog" as DiagramSource,
        catalogTemplateId: built.template.templateId,
      });
      res.status(201).json({ diagram: created, dsl: built.dsl });
      return;
    }
    res.json({ dsl: built.dsl, template: { ...built.template, build: undefined } });
  } catch (err) { next(err); }
});

// ── Validate a DSL string ───────────────────────────────────────────────────
citra.post("/diagrams/validate", (req, res, next) => {
  try {
    const { dsl } = validateSchema.parse(req.body ?? {});
    res.json(validateDsl(dsl));
  } catch (err) { next(err); }
});

// ── AI-generate DSL from a natural-language prompt ──────────────────────────
citra.post("/diagrams/generate", async (req, res, next) => {
  try {
    const { prompt, vaultKeys, vaultUrls, preferredProvider, attachedText, generateLld } = generateSchema.parse(req.body ?? {});

    // Fast path: catalog detection — works without any LLM key
    const det = detectCatalogFromPrompt(prompt);
    if (det && !attachedText) {
      const dsl = det.template.build(det.params);
      const validation = validateDsl(dsl);
      res.json({ source: "catalog", templateId: det.template.templateId, title: det.template.title, dsl, validation });
      return;
    }

    // Smart provider selection: any provider with a key + enabled, preferred first
    const usableProviders = ["gemini", "openai", "anthropic", "ollama"].filter((p) => vaultKeys[p] || p === "ollama");
    if (usableProviders.length === 0) {
      // No provider keys — generate locally with the heuristic builder so
      // generation NEVER hard-fails. User can refine in the editor.
      const heur = buildHeuristicDsl(prompt);
      const validation = validateDsl(heur.dsl);
      res.json({
        source: "heuristic",
        dsl: heur.dsl,
        title: heur.title,
        validation,
        note: "Generated locally (no LLM key configured). Add a Gemini/OpenAI/Anthropic key in Settings → Providers for richer AI generation, or refine this draft in the editor.",
      });
      return;
    }

    // Build a context-aware prompt — includes attached doc content if present
    const fullPrompt = attachedText
      ? `${buildGeneratorPrompt(prompt)}\n\n=== ATTACHED REFERENCE DOCUMENT (read carefully, use as primary source) ===\n\n${attachedText.slice(0, 100_000)}\n\n=== END DOCUMENT ===\n\nUse the attached document as the authoritative source for system components, names, ports, and flows. Produce the DSL grounded in this document.`
      : buildGeneratorPrompt(prompt);

    // Classify task → smart-route to best (provider, model) automatically
    const taskHint = classifyTask(prompt);
    const { text: reply, providerUsed, modelUsed, routeReason } = await callLlmForDslSmart(fullPrompt, vaultKeys, vaultUrls, preferredProvider, usableProviders, taskHint);
    const extracted = reply ? extractDslFromText(reply) : null;
    if (!extracted) {
      // LLM reached but produced no valid DSL — fall back to heuristic local
      // generation rather than hard-failing with a 502.
      const heur = buildHeuristicDsl(prompt);
      const validation = validateDsl(heur.dsl);
      res.json({
        source: "heuristic",
        dsl: heur.dsl,
        title: heur.title,
        validation,
        note: `The ${providerUsed || "model"} response didn't contain valid DSL, so a local draft was generated. Refine it in the editor or try a more specific prompt.`,
      });
      return;
    }
    const validation = validateDsl(extracted);
    const title = extractTitle(extracted) || "Custom Architecture";

    // Optionally generate an LLD as well
    let lldDsl: string | undefined;
    if (generateLld) {
      const lldPrompt = `Now produce a LOW-LEVEL (LLD) variant of the architecture you just designed. The HLD you produced was:\n\`\`\`arch\n${extracted}\n\`\`\`\n\nFor the LLD, EXPAND every node into sub-components running inside it using \`sub <id> "<label>" <icon>\` lines. For example, a Kubernetes node should expand into kubelet, kube-proxy, CRI-O, OVN-K, app pods. A database node should expand into the engine, replication, backup, monitoring sidecars. A web service should expand into the runtime, middleware, business logic, persistence client. Add internal flows between sub-components where meaningful. Keep the same groups and main nodes but show 4-8 sub-components inside each. Output ONLY the new DSL inside a single \`\`\`arch ... \`\`\` block.`;
      const { text: lldReply } = await callLlmForDslSmart(lldPrompt, vaultKeys, vaultUrls, providerUsed, usableProviders);
      if (lldReply) {
        const lldExtracted = extractDslFromText(lldReply);
        if (lldExtracted) lldDsl = lldExtracted;
      }
    }

    res.json({ source: "ai", dsl: extracted, validation, title, providerUsed, modelUsed, routeReason, taskHint, ...(lldDsl ? { lldDsl } : {}) });
  } catch (err) { next(err); }
});

// ── Save / fetch / update / delete diagrams ────────────────────────────────
citra.post("/diagrams", async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body ?? {});
    const validation = validateDsl(input.dsl);
    const created = await createDiagram({
      title: input.title,
      description: input.description,
      dsl: input.dsl,
      category: input.category,
      tags: input.tags,
      status: input.status,
      source: input.source,
      ...(input.catalogTemplateId !== undefined ? { catalogTemplateId: input.catalogTemplateId } : {}),
    });
    res.status(201).json({ diagram: created, validation });
  } catch (err) { next(err); }
});

citra.get("/diagrams/:id", async (req, res, next) => {
  try {
    const d = await getDiagram(req.params.id!);
    if (!d) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ diagram: d, validation: validateDsl(d.dsl) });
  } catch (err) { next(err); }
});

citra.patch("/diagrams/:id", async (req, res, next) => {
  try {
    const patch = updateSchema.parse(req.body ?? {});
    const updated = await updateDiagram(req.params.id!, patch);
    if (!updated) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ diagram: updated, validation: validateDsl(updated.dsl) });
  } catch (err) { next(err); }
});

// ── Nano Banana (Gemini 2.5 Flash Image) stylize ────────────────────────────
// Generates a photorealistic / isometric / blueprint-style version of the
// diagram using Google's Gemini Flash Image model. Output is a base64 data URL.
citra.post("/diagrams/stylize", async (req, res, next) => {
  try {
    const body = req.body as { dsl?: string; title?: string; style?: string; vaultKeys?: Record<string, string> };
    const dsl = body.dsl ?? "";
    const title = body.title ?? "Architecture";
    const style = body.style ?? "isometric";
    if (!dsl) { res.status(400).json({ error: "no_dsl" }); return; }

    // Extract component summary from DSL for the prompt
    const lines = dsl.split("\n");
    const nodes: string[] = [];
    const groups: string[] = [];
    for (const l of lines) {
      const t = l.trim();
      const nm = t.match(/^node\s+\S+\s+"([^"]+)"/i);
      if (nm && nm[1]) nodes.push(nm[1]);
      const gm = t.match(/^group\s+\S+\s+"([^"]+)"/i);
      if (gm && gm[1]) groups.push(gm[1]);
    }

    const styleDescs: Record<string, string> = {
      isometric: "3D isometric architecture diagram, blueprint cyber aesthetic, glowing neon data flow lines, dark navy background with electric blue and orange accents, technical illustration, ultra-detailed, vendor-accurate component icons, depth and lighting",
      photorealistic: "photorealistic 3D render of a data-center architecture, server racks and network cables, dramatic studio lighting, marketing-quality, hyper-detailed",
      blueprint: "technical blueprint architecture diagram, white lines on dark cyan grid background, hand-drafted schematic style with engineering annotations",
      whitepaper: "clean professional architecture diagram for a technical whitepaper, flat 2D vector style, neutral grays with subtle color accents, labeled boxes, axis-aligned",
      neon: "futuristic neon cyberpunk architecture diagram, vibrant magenta and cyan glows, holographic data streams, dark void background",
    };
    const stylePrompt = styleDescs[style] || styleDescs.isometric;

    const prompt = `${stylePrompt}. TITLE displayed prominently at the top: "${title.toUpperCase()}". The diagram MUST clearly show these labelled groups: ${groups.slice(0, 8).join(", ") || "main components"}. And these labelled components: ${nodes.slice(0, 16).join(", ") || "services"}. Show data flow with directional arrows between components. Crisp readable labels.`;

    const apiKey = body.vaultKeys?.gemini || body.vaultKeys?.google || process.env.GEMINI_API_KEY || "";
    if (!apiKey) {
      res.status(400).json({ error: "no_gemini_key", message: "Set a Gemini API key in vault (gemini or google) to use Nano Banana stylize." });
      return;
    }

    const { generateNanoBanana } = await import("../nanoBanana.js");
    const result = await generateNanoBanana({ prompt, apiKey, timeoutMs: 90_000 });
    if (!result.ok || !result.dataUrl) {
      res.status(502).json({ error: result.error || "gemini_error", message: result.textResponse?.slice(0, 400) });
      return;
    }
    res.json({ dataUrl: result.dataUrl, mime: result.mime, prompt, style });
  } catch (err) { next(err); }
});

// ── Export DSL to Mermaid syntax (legacy-tool compatibility) ────────────────
citra.post("/diagrams/export/mermaid", (req, res, next) => {
  try {
    const { dsl } = (req.body as { dsl?: string });
    if (!dsl) { res.status(400).json({ error: "no_dsl" }); return; }
    res.json({ mermaid: dslToMermaid(dsl) });
  } catch (err) { next(err); }
});

function dslToMermaid(dsl: string): string {
  const doc = parseDsl(dsl);
  const lines: string[] = [`flowchart ${doc.direction}`];
  for (const g of doc.groups.values()) {
    lines.push(`  subgraph ${g.id}["${g.label}"]`);
    for (const nid of g.nodeIds) {
      const n = doc.nodes.get(nid);
      if (!n) continue;
      const portSuffix = n.port ? `\\n${n.port}` : "";
      lines.push(`    ${n.id}["${n.label}${portSuffix}"]`);
      for (const s of n.subnodes) {
        lines.push(`    ${s.id}(("${s.label}"))`);
        lines.push(`    ${n.id} -.- ${s.id}`);
      }
    }
    lines.push(`  end`);
  }
  // Orphan nodes
  for (const n of doc.nodes.values()) {
    if (!n.groupId) {
      lines.push(`  ${n.id}["${n.label}"]`);
    }
  }
  for (const e of doc.edges) {
    const arrow = "-->";
    if (e.label) lines.push(`  ${e.from} ${arrow}|${e.label}| ${e.to}`);
    else lines.push(`  ${e.from} ${arrow} ${e.to}`);
  }
  return lines.join("\n");
}

// ── Duplicate / fork a diagram ──────────────────────────────────────────────
citra.post("/diagrams/:id/duplicate", async (req, res, next) => {
  try {
    const src = await getDiagram(req.params.id!);
    if (!src) { res.status(404).json({ error: "not_found" }); return; }
    const copy = await createDiagram({
      title: `${src.title} (copy)`,
      description: src.description,
      dsl: src.dsl,
      category: src.category,
      tags: src.tags,
      status: "draft",
      source: "user",
      ...(src.catalogTemplateId !== undefined ? { catalogTemplateId: src.catalogTemplateId } : {}),
    });
    res.status(201).json({ diagram: copy });
  } catch (err) { next(err); }
});

// ── Public share view (read-only, no auth) — for embedding / sharing URLs ──
citra.get("/diagrams/public/:id", async (req, res, next) => {
  try {
    const d = await getDiagram(req.params.id!);
    if (!d) { res.status(404).json({ error: "not_found" }); return; }
    if (d.status !== "published") { res.status(403).json({ error: "not_published", message: "Mark the diagram as published to share it." }); return; }
    res.json({
      id: d.id,
      title: d.title,
      description: d.description,
      dsl: d.dsl,
      category: d.category,
      tags: d.tags,
      version: d.version,
      updatedAt: d.updatedAt,
    });
  } catch (err) { next(err); }
});

citra.delete("/diagrams/:id", async (req, res, next) => {
  try {
    const ok = await deleteDiagram(req.params.id!);
    if (!ok) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
function extractTitle(dsl: string): string | undefined {
  const m = dsl.match(/^title\s*:\s*(.+)$/im);
  return m && m[1] ? m[1].trim() : undefined;
}

async function callLlmForDslSmart(
  fullPrompt: string,
  vaultKeys: Record<string, string>,
  vaultUrls: Record<string, string>,
  preferredProvider?: string,
  _usable?: string[],
  taskHint: TaskType = "diagram",
): Promise<{ text: string | null; providerUsed?: string; modelUsed?: string; routeReason?: string }> {
  // Fetch live model registry + pick the best (provider, model) for this task
  const registry = await fetchAllProviders(vaultKeys, vaultUrls);

  // If user pinned a preferred provider AND it has models, use its top model
  if (preferredProvider && registry[preferredProvider]?.length) {
    const top = registry[preferredProvider]![0]!;
    const text = await tryOneProvider(preferredProvider, vaultKeys[preferredProvider] || "", fullPrompt, vaultUrls, top.id);
    if (text) return { text, providerUsed: preferredProvider, modelUsed: top.id, routeReason: "user preference" };
  }

  // Otherwise, smart route by task → (provider, model)
  const choice: ModelChoice | null = selectModelForTask(taskHint, registry);
  if (choice) {
    const text = await tryOneProvider(choice.provider, vaultKeys[choice.provider] || "", fullPrompt, vaultUrls, choice.model.id);
    if (text) return { text, providerUsed: choice.provider, modelUsed: choice.model.id, routeReason: choice.reason };
  }

  // Final fallback — walk the registry by score
  for (const p of Object.keys(registry)) {
    const top = registry[p]?.[0];
    if (!top) continue;
    const text = await tryOneProvider(p, vaultKeys[p] || "", fullPrompt, vaultUrls, top.id);
    if (text) return { text, providerUsed: p, modelUsed: top.id, routeReason: "fallback walk" };
  }

  return { text: null };
}

async function tryOneProvider(
  p: string,
  k: string,
  fullPrompt: string,
  vaultUrls: Record<string, string>,
  modelId?: string,
): Promise<string | null> {
  try {
    if (p === "gemini" && k) {
      const model = modelId || "gemini-2.5-flash";
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(k)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: fullPrompt }] }] }),
      });
      if (!resp.ok) return null;
      const json = await resp.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return json?.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || null;
    }
    if (p === "openai" && k) {
      const model = modelId || "gpt-4o-mini";
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: fullPrompt }] }),
      });
      if (!resp.ok) return null;
      const json = await resp.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json?.choices?.[0]?.message?.content || null;
    }
    if (p === "anthropic" && k) {
      const model = modelId || "claude-3-5-sonnet-latest";
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json", "x-api-key": k, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: "user", content: fullPrompt }] }),
      });
      if (!resp.ok) return null;
      const json = await resp.json() as { content?: Array<{ text?: string }> };
      return json?.content?.map((c) => c.text || "").join("") || null;
    }
    if (p === "groq" && k) {
      const model = modelId || "llama-3.3-70b-versatile";
      const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: fullPrompt }] }),
      });
      if (!resp.ok) return null;
      const json = await resp.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json?.choices?.[0]?.message?.content || null;
    }
    if (p === "mistral" && k) {
      const model = modelId || "mistral-large-latest";
      const resp = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: fullPrompt }] }),
      });
      if (!resp.ok) return null;
      const json = await resp.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json?.choices?.[0]?.message?.content || null;
    }
    if (p === "ollama") {
      const base = vaultUrls.ollama || "http://localhost:11434";
      const model = modelId || "gemma2:2b";
      const resp = await fetch(`${base}/api/generate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt: fullPrompt, stream: false }),
      });
      if (!resp.ok) return null;
      const json = await resp.json() as { response?: string };
      return json?.response || null;
    }
    return null;
  } catch (err) {
    logger.warn(`Citra LLM ${p}/${modelId || "default"} error: ${(err as Error).message}`);
    return null;
  }
}

// Legacy wrapper kept for backward compat
async function callLlmForDsl(
  fullPrompt: string,
  vaultKeys: Record<string, string>,
  vaultUrls: Record<string, string>,
  preferredProvider?: string,
): Promise<string | null> {
  const order = preferredProvider
    ? [preferredProvider, "gemini", "openai", "anthropic", "ollama"]
    : ["gemini", "openai", "anthropic", "ollama"];
  for (const p of order) {
    const k = vaultKeys[p];
    if (!k && p !== "ollama") continue;
    try {
      if (p === "gemini" && k) {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(k)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: fullPrompt }] }] }),
        });
        if (!resp.ok) continue;
        const json = await resp.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        const text = json?.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "";
        if (text) return text;
      }
      if (p === "openai" && k) {
        const resp = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
          body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: fullPrompt }] }),
        });
        if (!resp.ok) continue;
        const json = await resp.json() as { choices?: Array<{ message?: { content?: string } }> };
        const text = json?.choices?.[0]?.message?.content || "";
        if (text) return text;
      }
      if (p === "anthropic" && k) {
        const resp = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": k, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: "claude-3-5-sonnet-latest", max_tokens: 4000, messages: [{ role: "user", content: fullPrompt }] }),
        });
        if (!resp.ok) continue;
        const json = await resp.json() as { content?: Array<{ text?: string }> };
        const text = json?.content?.map((c) => c.text || "").join("") || "";
        if (text) return text;
      }
      if (p === "ollama") {
        const base = vaultUrls.ollama || "http://localhost:11434";
        const resp = await fetch(`${base}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: "gemma2:2b", prompt: fullPrompt, stream: false }),
        });
        if (!resp.ok) continue;
        const json = await resp.json() as { response?: string };
        if (json?.response) return json.response;
      }
    } catch (err) {
      logger.warn(`Citra LLM ${p} error: ${(err as Error).message}`);
    }
  }
  return null;
}

// Re-export parseDsl for tests / internal consumers
export { parseDsl };
