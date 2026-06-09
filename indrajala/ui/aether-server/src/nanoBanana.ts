/* ───────────────────────────────────────────────────────────────────────────
 * Nano Banana (Gemini 2.5 Flash Image) integration
 * ───────────────────────────────────────────────────────────────────────────
 * Generates images using Google's Gemini image preview model. Returns a
 * base64 data URL the client can render inline. Reads the API key from the
 * caller's vault keys (gemini / google) and falls back to GEMINI_API_KEY env.
 *
 * Supports:
 *   - Text → image generation
 *   - Image editing (provide inputImage as base64 data URL)
 *   - Multi-image composition (provide multiple inputImages)
 * ─────────────────────────────────────────────────────────────────────────── */

import { logger } from "./logger.js";

const NANO_BANANA_MODEL_DEFAULT = "gemini-2.5-flash-image-preview";
const ENDPOINT = (key: string, modelId: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(key)}`;

export interface NanoBananaInput {
  prompt: string;
  apiKey?: string;
  inputImages?: string[]; // base64 data URLs or raw base64
  timeoutMs?: number;
  modelId?: string; // override the default model — populated from registry
}

export interface NanoBananaResult {
  ok: boolean;
  dataUrl?: string;
  mime?: string;
  textResponse?: string;
  error?: string;
}

function dataUrlToInline(dataUrlOrB64: string): { mimeType: string; data: string } {
  const m = dataUrlOrB64.match(/^data:([^;]+);base64,(.+)$/);
  if (m && m[1] && m[2]) return { mimeType: m[1], data: m[2] };
  return { mimeType: "image/png", data: dataUrlOrB64 };
}

export async function generateNanoBanana(input: NanoBananaInput): Promise<NanoBananaResult> {
  const apiKey = input.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "no_api_key" };
  }
  const timeoutMs = input.timeoutMs ?? 60_000;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);

  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [{ text: input.prompt }];
  for (const img of input.inputImages ?? []) {
    if (img) parts.push({ inlineData: dataUrlToInline(img) });
  }

  // Build the list of Gemini image models to try (latest/most-capable first).
  // A single explicit model overrides; otherwise we probe several so a premium
  // key lands on whichever image model it has access to.
  let models: string[];
  if (input.modelId) {
    models = [input.modelId];
  } else {
    const discovered: string[] = [];
    try {
      const { fetchGeminiModels } = await import("./modelRegistry.js");
      const reg = await fetchGeminiModels(apiKey);
      for (const m of reg) if (m.capabilities.includes("image-gen")) discovered.push(m.id);
    } catch { /* ignore — use the static list below */ }
    // Static fallbacks cover newer image models that may not be in the registry yet.
    const statics = [
      "gemini-3-pro-image-preview",
      "gemini-2.5-flash-image",
      "gemini-2.5-flash-image-preview",
      "gemini-2.0-flash-preview-image-generation",
      "gemini-2.0-flash-exp",
    ];
    models = Array.from(new Set([...discovered, ...statics]));
  }

  let lastErr = "";
  try {
    for (const model of models) {
      try {
        const resp = await fetch(ENDPOINT(apiKey, model), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
          }),
          signal: ac.signal,
        });
        if (!resp.ok) {
          const text = await resp.text().catch(() => "");
          lastErr = `${model}: HTTP ${resp.status} ${text.slice(0, 120)}`;
          // 404 = model not on this key → try the next; 429/quota → also try next model.
          continue;
        }
        const data = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string; inlineData?: { mimeType?: string; data?: string } }> } }>;
        };
        const candidateParts = data?.candidates?.[0]?.content?.parts ?? [];
        let imagePart: { mimeType?: string; data?: string } | undefined;
        let textPart = "";
        for (const p of candidateParts) {
          if (p.inlineData?.data) imagePart = p.inlineData;
          if (p.text) textPart += p.text;
        }
        if (imagePart?.data) {
          const mime = imagePart.mimeType || "image/png";
          return { ok: true, dataUrl: `data:${mime};base64,${imagePart.data}`, mime, textResponse: textPart || undefined };
        }
        lastErr = `${model}: responded without an image (text-only)`;
      } catch (e) {
        lastErr = `${model}: ${(e as Error).message}`;
      }
    }
    logger.warn(`NanoBanana: all models failed — ${lastErr}`);
    return { ok: false, error: lastErr || "no image model produced output" };
  } finally {
    clearTimeout(timer);
  }
}
