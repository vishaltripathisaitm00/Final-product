/* ───────────────────────────────────────────────────────────────────────────
 * Server-side image generation — zero-error by design.
 * ───────────────────────────────────────────────────────────────────────────
 * The browser must NEVER fetch a flaky external image URL directly (it gets
 * 429 / x402 paywalls and shows a broken image). Instead the BFF fetches the
 * image server-side with retries across providers, returns a base64 data URL
 * on success, and the caller falls back to local generative art otherwise.
 * Result: the client always receives something that renders — no broken images.
 * ─────────────────────────────────────────────────────────────────────────── */

import { logger } from "./logger.js";

export interface ImageGenResult {
  ok: boolean;
  dataUrl?: string;
  provider?: string;
  error?: string;
  attempts?: Array<{ provider: string; outcome: string }>; // diagnostics
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch raw image bytes from a URL, returning a base64 data URL or null. */
async function fetchAsDataUrl(url: string, timeoutMs = 45_000): Promise<string | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: ac.signal,
      headers: {
        // A real UA reduces the chance of being bounced by edge filters.
        "User-Agent": "Mozilla/5.0 (compatible; Indrajala/1.0; +https://indrajala.local)",
        Accept: "image/*",
      },
    });
    if (!resp.ok) return null;
    const ct = resp.headers.get("content-type") || "";
    if (!ct.startsWith("image/")) return null; // 429/x402 returns JSON, not an image
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 512) return null; // too small to be a real image
    return `data:${ct};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const ENHANCE = (p: string) => `${p}, highly detailed, professional, cinematic lighting, 8k, masterpiece`;

/** Google Imagen — the production image model for PAID Gemini keys. Uses the
 * :predict endpoint (different from Nano Banana's :generateContent). Has real
 * paid quota, unlike the preview image model which 429s even on billed keys.
 * Tries Imagen 4 → 3, returns base64 data URL or throws with the real reason. */
async function tryGeminiImagen(prompt: string, key: string): Promise<string | null> {
  const models = ["imagen-4.0-generate-001", "imagen-3.0-generate-002", "imagen-3.0-generate-001"];
  let lastDetail = "";
  for (const model of models) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 75_000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instances: [{ prompt: ENHANCE(prompt) }],
            parameters: { sampleCount: 1, aspectRatio: "1:1" },
          }),
          signal: ac.signal,
        },
      );
      if (!resp.ok) {
        const body = (await resp.text().catch(() => "")).slice(0, 140);
        lastDetail = resp.status === 404 ? `${model} not on this key`
          : resp.status === 429 ? `Imagen rate-limited`
          : `Imagen HTTP ${resp.status}: ${body}`;
        continue;
      }
      const json = await resp.json() as { predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }> };
      const pred = json?.predictions?.[0];
      if (pred?.bytesBase64Encoded) {
        return `data:${pred.mimeType || "image/png"};base64,${pred.bytesBase64Encoded}`;
      }
      lastDetail = `${model} returned no image`;
    } catch (e) {
      lastDetail = `${model} → ${(e as Error).message}`;
    } finally { clearTimeout(timer); }
  }
  if (lastDetail) throw new Error(lastDetail);
  return null;
}

/** OpenAI DALL-E / gpt-image — returns base64 data URL or null. */
async function tryOpenAI(prompt: string, key: string): Promise<string | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 75_000);
  try {
    // Try the newest model first, fall back to dall-e-3.
    for (const model of ["gpt-image-1", "dall-e-3"]) {
      try {
        const resp = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, prompt: ENHANCE(prompt), n: 1, size: "1024x1024", response_format: "b64_json" }),
          signal: ac.signal,
        });
        if (!resp.ok) continue;
        const json = await resp.json() as { data?: Array<{ b64_json?: string; url?: string }> };
        const b64 = json?.data?.[0]?.b64_json;
        if (b64) return `data:image/png;base64,${b64}`;
        const url = json?.data?.[0]?.url;
        if (url) { const d = await fetchAsDataUrl(url); if (d) return d; }
      } catch { /* try next model */ }
    }
    return null;
  } finally { clearTimeout(timer); }
}

/** Stability AI (SDXL / SD3) — returns base64 data URL or null. */
async function tryStability(prompt: string, key: string): Promise<string | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 75_000);
  try {
    const form = new FormData();
    form.append("prompt", ENHANCE(prompt));
    form.append("output_format", "png");
    const resp = await fetch("https://api.stability.ai/v2beta/stable-image/generate/core", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, Accept: "image/*" },
      body: form,
      signal: ac.signal,
    });
    if (!resp.ok) return null;
    const ct = resp.headers.get("content-type") || "image/png";
    if (!ct.startsWith("image/")) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 512) return null;
    return `data:${ct};base64,${buf.toString("base64")}`;
  } catch { return null; }
  finally { clearTimeout(timer); }
}

/** Together AI — has a FREE Flux model (FLUX.1-schnell-Free). Real images, no cost. */
async function tryTogether(prompt: string, key: string): Promise<string | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 60_000);
  try {
    for (const model of ["black-forest-labs/FLUX.1-schnell-Free", "black-forest-labs/FLUX.1-schnell"]) {
      try {
        const resp = await fetch("https://api.together.xyz/v1/images/generations", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, prompt: ENHANCE(prompt), width: 1024, height: 1024, n: 1, response_format: "b64_json" }),
          signal: ac.signal,
        });
        if (!resp.ok) continue;
        const json = await resp.json() as { data?: Array<{ b64_json?: string; url?: string }> };
        const b64 = json?.data?.[0]?.b64_json;
        if (b64) return `data:image/png;base64,${b64}`;
        const url = json?.data?.[0]?.url;
        if (url) { const d = await fetchAsDataUrl(url); if (d) return d; }
      } catch { /* next model */ }
    }
    return null;
  } finally { clearTimeout(timer); }
}

/** Replicate — Flux/SDXL. Async prediction API: create → poll until done. */
async function tryReplicate(prompt: string, key: string): Promise<string | null> {
  try {
    const create = await fetch("https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, Prefer: "wait" },
      body: JSON.stringify({ input: { prompt: ENHANCE(prompt), aspect_ratio: "1:1", output_format: "png" } }),
    });
    if (!create.ok) return null;
    let pred = await create.json() as { status?: string; output?: string | string[]; urls?: { get?: string } };
    // With Prefer: wait it's usually done; otherwise poll up to ~50s.
    for (let i = 0; i < 25 && pred.status && !["succeeded", "failed", "canceled"].includes(pred.status); i++) {
      await sleep(2000);
      if (!pred.urls?.get) break;
      const poll = await fetch(pred.urls.get, { headers: { Authorization: `Bearer ${key}` } });
      if (!poll.ok) break;
      pred = await poll.json() as typeof pred;
    }
    if (pred.status !== "succeeded") return null;
    const out = Array.isArray(pred.output) ? pred.output[0] : pred.output;
    if (out) return fetchAsDataUrl(out);
    return null;
  } catch { return null; }
}

/** OpenRouter — routes to image-capable models. Bills OpenRouter credits (NOT
 * the user's Gemini quota), so it works even when direct Gemini is 429'd.
 * Throws with the API detail on failure so the caller can show a real reason. */
async function tryOpenRouter(prompt: string, key: string): Promise<string | null> {
  // Image-output models on OpenRouter — FREE model first (no credit needed),
  // then the higher-quality paid previews.
  const models = [
    "google/gemini-2.0-flash-exp:free",
    "google/gemini-2.5-flash-image-preview",
    "google/gemini-2.5-flash-image",
  ];
  let lastDetail = "";
  for (const model of models) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 60_000);
    try {
      const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
          "HTTP-Referer": "https://indrajala.local",
          "X-Title": "Indrajala",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: `Generate an image: ${ENHANCE(prompt)}` }],
          modalities: ["image", "text"],
        }),
        signal: ac.signal,
      });
      if (!resp.ok) {
        const human = resp.status === 402 ? "needs OpenRouter credits (add a few $ at openrouter.ai/credits)"
          : resp.status === 401 ? "invalid OpenRouter key"
          : resp.status === 429 ? "rate-limited"
          : resp.status === 404 ? "model not available on your account"
          : `HTTP ${resp.status}`;
        lastDetail = `OpenRouter ${human}`;
        continue;
      }
      const json = await resp.json() as {
        choices?: Array<{ message?: {
          images?: Array<{ image_url?: { url?: string }; url?: string; type?: string }>;
          content?: unknown;
        } }>;
      };
      const msg = json?.choices?.[0]?.message;
      // Image can appear in several shapes across OpenRouter model adapters.
      const fromImages = msg?.images?.[0]?.image_url?.url || msg?.images?.[0]?.url;
      if (fromImages) return fromImages.startsWith("data:") ? fromImages : await fetchAsDataUrl(fromImages);
      // Some adapters embed a data URL or markdown image in the text content.
      const content = typeof msg?.content === "string" ? msg.content
        : Array.isArray(msg?.content) ? (msg.content as Array<{ image_url?: { url?: string }; text?: string }>).map((c) => c.image_url?.url || c.text || "").join(" ")
        : "";
      const m = content.match(/(data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+)|(https?:\/\/\S+\.(?:png|jpe?g|webp))/i);
      if (m) { const u = m[0]; return u.startsWith("data:") ? u : await fetchAsDataUrl(u); }
      lastDetail = `${model} → responded but no image (model may be text-only on this account)`;
    } catch (e) {
      lastDetail = `${model} → ${(e as Error).message}`;
    } finally { clearTimeout(timer); }
  }
  throw new Error(lastDetail || "openrouter: no image-capable model available");
}

/** Local sovereign image model via the BrainCore Python service (FLUX/SDXL-Turbo).
 * No key, no internet, no per-image cost — the true sovereign path. Returns a
 * base64 data URL or throws with a setup hint if the model isn't installed. */
async function tryLocalImage(prompt: string): Promise<string | null> {
  const base = process.env.BRAINCORE_URL || "http://127.0.0.1:8000";
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 240_000); // local diffusion can be slow on CPU
  try {
    const resp = await fetch(`${base}/image/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: ENHANCE(prompt), steps: 4, width: 1024, height: 1024 }),
      signal: ac.signal,
    });
    if (!resp.ok) {
      const body = (await resp.text().catch(() => "")).slice(0, 160);
      if (resp.status === 404) throw new Error("local model endpoint not found (update BrainCore)");
      if (resp.status === 503) throw new Error("local model not installed — run the one-time setup");
      throw new Error(`local HTTP ${resp.status}: ${body}`);
    }
    const json = await resp.json() as { ok?: boolean; dataUrl?: string; error?: string };
    if (json?.ok && json.dataUrl) return json.dataUrl;
    throw new Error(json?.error || "local model returned no image");
  } finally { clearTimeout(timer); }
}

/** Hugging Face Inference — free FLUX with a free token (no billing/card).
 * Best free path to real premium photos. Returns base64 data URL or throws. */
async function tryHuggingFace(prompt: string, key: string): Promise<string | null> {
  // FLUX.1-schnell is fast + free; SDXL is the fallback if FLUX is busy.
  // HF migrated off api-inference.huggingface.co → router.huggingface.co.
  const models = ["black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"];
  let lastDetail = "";
  for (const model of models) {
    // PRODUCTION-GRADE cold-start handling: serverless models unload when idle
    // and return 503 "loading". `x-wait-for-model: true` makes HF HOLD the
    // request until the model is ready instead of 503ing. We still retry once
    // on an explicit 503 (honoring estimated_time) as a belt-and-suspenders.
    for (let attempt = 0; attempt < 2; attempt++) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 120_000);
      try {
        const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            Accept: "image/png",
            "x-wait-for-model": "true",  // block until loaded — kills cold-start 503s
            "x-use-cache": "false",      // fresh generation each time
          },
          body: JSON.stringify({ inputs: ENHANCE(prompt), parameters: { num_inference_steps: model.includes("schnell") ? 4 : 25 } }),
          signal: ac.signal,
        });
        const ct = resp.headers.get("content-type") || "";
        if (resp.ok && ct.startsWith("image/")) {
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length > 512) return `data:${ct};base64,${buf.toString("base64")}`;
          lastDetail = `${model}: empty image`;
          break; // try next model
        }
        const body = (await resp.text().catch(() => "")).slice(0, 200);
        if (resp.status === 503 && attempt === 0) {
          // Cold start despite the wait header — honor estimated_time and retry.
          let waitMs = 15_000;
          try { const j = JSON.parse(body) as { estimated_time?: number }; if (j.estimated_time) waitMs = Math.min(Math.ceil(j.estimated_time * 1000), 60_000); } catch { /* default */ }
          await new Promise((r) => setTimeout(r, waitMs));
          continue; // retry same model
        }
        lastDetail = resp.status === 401 ? "invalid Hugging Face token"
          : resp.status === 503 ? `${model} still loading after retry`
          : resp.status === 429 ? "HF rate-limited (free tier) — add a paid HF plan or another image key"
          : `${model}: HTTP ${resp.status} ${body}`;
        break; // non-retryable → next model
      } catch (e) {
        lastDetail = `${model} → ${(e as Error).message}`;
        break;
      } finally { clearTimeout(timer); }
    }
  }
  throw new Error(lastDetail || "Hugging Face: no image");
}

/** Pollinations / Flux — free, no key. Often paywalled (402) now, so one quick try. */
async function tryPollinations(prompt: string): Promise<string | null> {
  const seed = Math.floor(Math.random() * 1_000_000);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(ENHANCE(prompt))}?width=1024&height=1024&model=flux&nologo=true&enhance=true&seed=${seed}`;
  return fetchAsDataUrl(url, 30_000);
}

/**
 * Generate an image server-side across EVERY configured provider, auto-falling
 * back on each failure. Accepts the raw vault keys record (any provider names).
 * Order favors free/reliable then paid:
 *   Gemini Nano Banana → Together FLUX-free → OpenAI DALL·E → Replicate →
 *   OpenRouter → Stability → Pollinations. Returns diagnostics for every attempt.
 */
export async function generateImageServerSide(prompt: string, keys: Record<string, string> = {}): Promise<ImageGenResult> {
  // Map common provider aliases → the key we need. The settings UI stores Gemini
  // under "google"; accept both. env vars are a fallback for headless setups.
  // Ignore masked sentinels ("••••••••") and implausibly short values so a
  // placeholder never gets sent to a provider (which would 401).
  const isReal = (v?: string): v is string =>
    !!v && v.length >= 8 && !/^[•*]+$/.test(v) && v !== "••••••••";
  const k = (...names: string[]): string | undefined => {
    for (const n of names) if (isReal(keys[n])) return keys[n];
    return undefined;
  };
  const geminiKey = k("gemini", "google", "googleai", "google-ai") || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const togetherKey = k("together", "togetherai", "together-ai") || process.env.TOGETHER_API_KEY;
  const openaiKey = k("openai") || process.env.OPENAI_API_KEY;
  const replicateKey = k("replicate") || process.env.REPLICATE_API_TOKEN;
  const openrouterKey = k("openrouter") || process.env.OPENROUTER_API_KEY;
  const stabilityKey = k("stability", "stabilityai", "stability-ai") || process.env.STABILITY_API_KEY;
  const hfKey = k("huggingface", "hf", "huggingface-hub", "huggingfacehub") || process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY;
  // Local sovereign model is opt-in via env (enabled once the model is installed).
  const localEnabled = process.env.LOCAL_IMAGE_ENABLED === "1" || process.env.LOCAL_IMAGE_ENABLED === "true";

  const attempts: Array<[string, () => Promise<string | null>]> = [];
  // 1) Local sovereign model first — free, offline, no per-image cost.
  if (localEnabled) attempts.push(["local-flux", () => tryLocalImage(prompt)]);
  // 2) Free Hugging Face FLUX (free token).
  if (hfKey) attempts.push(["hugging-face", () => tryHuggingFace(prompt, hfKey)]);
  if (geminiKey) {
    // Imagen first (paid quota, no preview-model 429), then Nano Banana preview.
    attempts.push(["imagen", () => tryGeminiImagen(prompt, geminiKey)]);
    attempts.push(["nano-banana", async () => {
      const { generateNanoBanana } = await import("./nanoBanana.js");
      const r = await generateNanoBanana({ prompt, apiKey: geminiKey, timeoutMs: 75_000 });
      if (r.ok && r.dataUrl) return r.dataUrl;
      throw new Error(r.error || "no image");
    }]);
  }
  if (togetherKey)   attempts.push(["together-flux", () => tryTogether(prompt, togetherKey)]);
  if (openaiKey)     attempts.push(["dall-e", () => tryOpenAI(prompt, openaiKey)]);
  if (replicateKey)  attempts.push(["replicate-flux", () => tryReplicate(prompt, replicateKey)]);
  if (openrouterKey) attempts.push(["openrouter", () => tryOpenRouter(prompt, openrouterKey)]);
  if (stabilityKey)  attempts.push(["stability", () => tryStability(prompt, stabilityKey)]);
  attempts.push(["pollinations", () => tryPollinations(prompt)]);

  const diag: Array<{ provider: string; outcome: string }> = [];
  for (const [provider, fn] of attempts) {
    try {
      const dataUrl = await fn();
      if (dataUrl) { diag.push({ provider, outcome: "ok" }); return { ok: true, dataUrl, provider, attempts: diag }; }
      diag.push({ provider, outcome: "no image returned" });
    } catch (e) {
      const msg = (e as Error).message || "error";
      diag.push({ provider, outcome: msg.slice(0, 80) });
      logger.warn(`image provider ${provider}: ${msg.slice(0, 120)}`);
    }
  }
  return { ok: false, error: "all_providers_unavailable", attempts: diag };
}
