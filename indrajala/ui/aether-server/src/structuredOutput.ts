/* ───────────────────────────────────────────────────────────────────────────
 * Structured Output — reliable JSON from any model (frontier-grade).
 * ───────────────────────────────────────────────────────────────────────────
 * Frontier APIs offer a "JSON mode / response_format". Models still drift
 * (markdown fences, trailing commas, single quotes, prose around the object).
 * This gives the orchestrator two things:
 *   1. `jsonModeBody(base)` — the provider request hint that asks for JSON.
 *   2. `parseStructured<T>(raw, schema?)` — robust extract + REPAIR + validate,
 *      so agentic steps that need JSON (plans, diagrams, classifications) never
 *      crash on a slightly-malformed response.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface FieldSpec { type: "string" | "number" | "boolean" | "array" | "object"; required?: boolean }
export type SimpleSchema = Record<string, FieldSpec>;

/** Add the JSON-output hint to an OpenAI-compatible chat-completion body. */
export function jsonModeBody<T extends Record<string, unknown>>(base: T): T & { response_format: { type: "json_object" } } {
  return { ...base, response_format: { type: "json_object" } };
}

/** Pull the most likely JSON object/array substring out of a noisy response. */
function extractJsonSlice(raw: string): string | null {
  if (!raw) return null;
  // Prefer a fenced ```json block.
  const fenced = raw.match(/```(?:json)?\s*([[{][\s\S]*?[\]}])\s*```/i);
  if (fenced?.[1]) return fenced[1];
  // Otherwise the first balanced {...} or [...] span.
  const start = raw.search(/[{[]/);
  if (start < 0) return null;
  const open = raw[start]!;
  const close = open === "{" ? "}" : "]";
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < raw.length; i++) {
    const c = raw[i]!;
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return raw.slice(start, i + 1); }
  }
  return raw.slice(start); // unbalanced — let repair try
}

/** Repair common model JSON drift, then parse. */
function repairAndParse(slice: string): unknown {
  const tries = [
    slice,
    slice.replace(/,\s*([}\]])/g, "$1"),                       // trailing commas
    slice.replace(/'/g, '"'),                                   // single quotes
    slice.replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":'), // unquoted keys
    slice.replace(/,\s*([}\]])/g, "$1").replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":').replace(/'/g, '"'),
  ];
  for (const t of tries) {
    try { return JSON.parse(t); } catch { /* next */ }
  }
  throw new Error("unparseable JSON after repair");
}

export interface StructuredResult<T> { ok: boolean; data?: T; error?: string; missing?: string[] }

/** Extract + repair + (optionally) schema-validate a structured response. */
export function parseStructured<T = Record<string, unknown>>(raw: string, schema?: SimpleSchema): StructuredResult<T> {
  const slice = extractJsonSlice(raw);
  if (!slice) return { ok: false, error: "no JSON found in response" };
  let parsed: unknown;
  try { parsed = repairAndParse(slice); }
  catch (e) { return { ok: false, error: (e as Error).message }; }

  if (schema) {
    const obj = parsed as Record<string, unknown>;
    const missing: string[] = [];
    for (const [key, spec] of Object.entries(schema)) {
      if (spec.required && (obj[key] === undefined || obj[key] === null)) missing.push(key);
    }
    if (missing.length) return { ok: false, error: `missing required fields: ${missing.join(", ")}`, missing, data: parsed as T };
  }
  return { ok: true, data: parsed as T };
}
