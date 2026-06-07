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

/** Try Pollinations / Flux across hosts with retries + backoff (server-side). */
async function tryPollinations(prompt: string): Promise<string | null> {
  const enhanced = `${prompt}, highly detailed, professional, cinematic lighting, 8k, masterpiece`;
  const q = encodeURIComponent(enhanced);
  // Multiple hosts/params — the queue limit is per-IP+concurrency, so serial
  // retries with backoff usually succeed within a few seconds.
  const hosts = [
    "https://image.pollinations.ai/prompt",
    "https://image.pollinations.ai/prompt", // retry same host
  ];
  for (let attempt = 0; attempt < hosts.length; attempt++) {
    const seed = Math.floor(Math.random() * 1_000_000);
    const url = `${hosts[attempt]}/${q}?width=1024&height=1024&model=flux&nologo=true&enhance=true&seed=${seed}`;
    const dataUrl = await fetchAsDataUrl(url);
    if (dataUrl) return dataUrl;
    if (attempt < hosts.length - 1) await sleep(2500); // let the per-IP queue drain
  }
  return null;
}

/**
 * Generate an image server-side. Order:
 *   1. Gemini Nano Banana (if key + quota)
 *   2. Pollinations / Flux (free, server-fetched with retry)
 * Returns null if all fail → caller uses local generative art.
 */
export async function generateImageServerSide(prompt: string, geminiKey?: string): Promise<ImageGenResult> {
  // 1. Nano Banana
  if (geminiKey) {
    try {
      const { generateNanoBanana } = await import("./nanoBanana.js");
      const r = await generateNanoBanana({ prompt, apiKey: geminiKey, timeoutMs: 75_000 });
      if (r.ok && r.dataUrl) return { ok: true, dataUrl: r.dataUrl, provider: "nano-banana" };
      logger.info?.(`Nano Banana unavailable (${r.error ?? "?"}) — trying Flux`);
    } catch (e) {
      logger.warn(`Nano Banana error: ${(e as Error).message}`);
    }
  }

  // 2. Pollinations / Flux (server-fetched → base64, never exposes a 429 URL)
  const flux = await tryPollinations(prompt);
  if (flux) return { ok: true, dataUrl: flux, provider: "flux" };

  return { ok: false, error: "all_providers_unavailable" };
}
