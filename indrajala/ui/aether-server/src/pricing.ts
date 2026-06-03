/* ───────────────────────────────────────────────────────────────────────────
 * Provider Pricing (USD per 1M tokens) — kept current with provider pages.
 * Used by the cost tracker to compute per-message + running-total spend.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface PriceEntry { input: number; output: number; per?: "1M" | "1K" }

// Prices in USD per 1M tokens unless noted. When unknown, fall back to a generic
// midrange so we don't silently report $0.
const PRICES: Record<string, Record<string, PriceEntry>> = {
  gemini: {
    "gemini-3.5-flash":         { input: 0.075, output: 0.30 },
    "gemini-3.5-pro":           { input: 1.25,  output: 5.00 },
    "gemini-2.5-flash":         { input: 0.075, output: 0.30 },
    "gemini-2.5-pro":           { input: 1.25,  output: 5.00 },
    "gemini-2.0-flash":         { input: 0.075, output: 0.30 },
    "gemini-2.0-flash-exp":     { input: 0.075, output: 0.30 },
    "gemini-1.5-flash":         { input: 0.075, output: 0.30 },
    "gemini-1.5-flash-8b":      { input: 0.0375,output: 0.15 },
    "gemini-1.5-pro":           { input: 1.25,  output: 5.00 },
    "gemini-2.5-flash-image-preview": { input: 0.30, output: 30.0 }, // Nano Banana
    DEFAULT:                    { input: 0.30,  output: 1.20 },
  },
  openai: {
    "gpt-4o":                   { input: 2.50,  output: 10.0 },
    "gpt-4o-mini":              { input: 0.15,  output: 0.60 },
    "gpt-4-turbo":              { input: 10.0,  output: 30.0 },
    "gpt-4":                    { input: 30.0,  output: 60.0 },
    "o1":                       { input: 15.0,  output: 60.0 },
    "o1-preview":               { input: 15.0,  output: 60.0 },
    "o1-mini":                  { input: 3.00,  output: 12.0 },
    "o3":                       { input: 30.0,  output: 60.0 },
    "o3-mini":                  { input: 1.10,  output: 4.40 },
    "gpt-3.5-turbo":            { input: 0.50,  output: 1.50 },
    DEFAULT:                    { input: 2.50,  output: 10.0 },
  },
  anthropic: {
    "claude-opus-4-7-20251015": { input: 15.0,  output: 75.0 },
    "claude-opus-4-7":          { input: 15.0,  output: 75.0 },
    "claude-opus-4":            { input: 15.0,  output: 75.0 },
    "claude-3-5-sonnet-latest": { input: 3.00,  output: 15.0 },
    "claude-3-5-sonnet-20241022": { input: 3.00, output: 15.0 },
    "claude-3-5-haiku-latest":  { input: 1.00,  output: 5.00 },
    "claude-3-opus-latest":     { input: 15.0,  output: 75.0 },
    "claude-3-sonnet-latest":   { input: 3.00,  output: 15.0 },
    "claude-3-haiku-latest":    { input: 0.25,  output: 1.25 },
    DEFAULT:                    { input: 3.00,  output: 15.0 },
  },
  groq: {
    "llama-3.3-70b-versatile":  { input: 0.59,  output: 0.79 },
    "llama-3.1-70b-versatile":  { input: 0.59,  output: 0.79 },
    "llama-3.1-8b-instant":     { input: 0.05,  output: 0.08 },
    "mixtral-8x7b-32768":       { input: 0.24,  output: 0.24 },
    "gemma2-9b-it":             { input: 0.20,  output: 0.20 },
    DEFAULT:                    { input: 0.59,  output: 0.79 },
  },
  mistral: {
    "mistral-large-latest":     { input: 2.00,  output: 6.00 },
    "mistral-small-latest":     { input: 0.20,  output: 0.60 },
    "codestral-latest":         { input: 0.20,  output: 0.60 },
    DEFAULT:                    { input: 0.50,  output: 1.50 },
  },
  ollama: {
    DEFAULT:                    { input: 0,     output: 0 }, // local — no cost
  },
};

export function getPrice(provider: string, modelId: string): PriceEntry {
  const providerPrices = PRICES[provider.toLowerCase()] || {};
  return providerPrices[modelId] || providerPrices.DEFAULT || { input: 1, output: 3 };
}

// Approx token count — 4 chars per token, plus 5% headroom
export function approxTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4 * 1.05);
}

export interface CostBreakdown {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  inputUsd: number;
  outputUsd: number;
  totalUsd: number;
}

export function computeCost(provider: string, model: string, inputText: string, outputText: string): CostBreakdown {
  const price = getPrice(provider, model);
  const inputTokens = approxTokens(inputText);
  const outputTokens = approxTokens(outputText);
  const inputUsd = (inputTokens / 1_000_000) * price.input;
  const outputUsd = (outputTokens / 1_000_000) * price.output;
  return {
    provider,
    model,
    inputTokens,
    outputTokens,
    inputUsd: Number(inputUsd.toFixed(6)),
    outputUsd: Number(outputUsd.toFixed(6)),
    totalUsd: Number((inputUsd + outputUsd).toFixed(6)),
  };
}
