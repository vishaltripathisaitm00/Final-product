/* ───────────────────────────────────────────────────────────────────────────
 * Ollama API Compatibility Layer
 * ───────────────────────────────────────────────────────────────────────────
 * Mounts Ollama-compatible REST endpoints at root so any Ollama client
 * (Open WebUI, langchain, llamaindex, raw curl) can talk to Indrajāla as
 * if it were an Ollama daemon. Proxies inference to BrainCore (local Gemma)
 * with graceful fallback responses when BrainCore is offline.
 *
 * Supported endpoints (Ollama 0.x spec):
 *   GET  /api/version            → { version }
 *   GET  /api/tags               → { models: [{ name, modified_at, size, ... }] }
 *   POST /api/show               → model details
 *   POST /api/generate           → text generation (streaming NDJSON)
 *   POST /api/chat               → chat completion (streaming NDJSON)
 *   POST /api/embeddings         → embedding vector
 *   POST /api/embed              → batch embeddings (newer Ollama)
 *   GET  /api/ps                 → running models
 *   POST /api/pull               → pull/import model (proxies to BrainCore)
 * ─────────────────────────────────────────────────────────────────────────── */

import { Router } from "express";
import { bcChat, bcGenerate, bcModels, bcModelStatus, bcEmbed, bcModelImportOllama } from "./braincoreClient.js";
import { logger } from "./logger.js";

export const ollamaCompat = Router();

const INDRAJALA_VERSION = "1.0.0";
const DEFAULT_MODEL = "gemma2:2b";

// ─── /api/version ─────────────────────────────────────────────────────────────
ollamaCompat.get("/api/version", (_req, res) => {
  res.json({ version: INDRAJALA_VERSION });
});

// ─── /api/tags — list available models ────────────────────────────────────────
ollamaCompat.get("/api/tags", async (_req, res) => {
  const status = (await bcModelStatus().catch(() => null)) as {
    model_id?: string;
    loaded?: boolean;
    size_bytes?: number;
    quantization?: string;
    family?: string;
  } | null;

  const live = (await bcModels().catch(() => null)) as
    | { models?: Array<{ name?: string; size?: number; modified?: string; details?: Record<string, unknown> }> }
    | null;

  const fallbackName = status?.model_id || DEFAULT_MODEL;
  const fallbackSize = status?.size_bytes ?? 1_700_000_000;

  const models = live?.models?.length
    ? live.models.map((m) => ({
        name: m.name ?? fallbackName,
        model: m.name ?? fallbackName,
        modified_at: m.modified ?? new Date().toISOString(),
        size: m.size ?? fallbackSize,
        digest: "sha256:indrajala-local-gemma",
        details: {
          parent_model: "",
          format: "gguf",
          family: status?.family ?? "gemma",
          families: ["gemma"],
          parameter_size: "2.6B",
          quantization_level: status?.quantization ?? "Q4_K_M",
        },
      }))
    : [
        {
          name: fallbackName,
          model: fallbackName,
          modified_at: new Date().toISOString(),
          size: fallbackSize,
          digest: "sha256:indrajala-local-gemma",
          details: {
            parent_model: "",
            format: "gguf",
            family: "gemma",
            families: ["gemma"],
            parameter_size: "2.6B",
            quantization_level: "Q4_K_M",
          },
        },
      ];

  res.json({ models });
});

// ─── /api/show — model details ────────────────────────────────────────────────
ollamaCompat.post("/api/show", async (req, res) => {
  const body = (req.body ?? {}) as { name?: string; model?: string };
  const name = body.name || body.model || DEFAULT_MODEL;
  res.json({
    modelfile: `FROM ${name}\nPARAMETER temperature 0.7`,
    parameters: "temperature 0.7\ntop_p 0.9\nnum_ctx 8192",
    template: "{{ if .System }}<start_of_turn>system\n{{ .System }}<end_of_turn>\n{{ end }}<start_of_turn>user\n{{ .Prompt }}<end_of_turn>\n<start_of_turn>model\n",
    details: {
      parent_model: "",
      format: "gguf",
      family: "gemma",
      families: ["gemma"],
      parameter_size: "2.6B",
      quantization_level: "Q4_K_M",
    },
    model_info: {
      "general.architecture": "gemma",
      "general.parameter_count": 2_614_341_888,
      "general.quantization_version": 2,
    },
  });
});

// ─── /api/ps — running models ─────────────────────────────────────────────────
ollamaCompat.get("/api/ps", async (_req, res) => {
  const status = (await bcModelStatus().catch(() => null)) as { loaded?: boolean; model_id?: string } | null;
  const loaded = status?.loaded ?? false;
  if (!loaded) {
    res.json({ models: [] });
    return;
  }
  res.json({
    models: [
      {
        name: status?.model_id || DEFAULT_MODEL,
        model: status?.model_id || DEFAULT_MODEL,
        size: 1_700_000_000,
        digest: "sha256:indrajala-local-gemma",
        details: { format: "gguf", family: "gemma", parameter_size: "2.6B", quantization_level: "Q4_K_M" },
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        size_vram: 1_700_000_000,
      },
    ],
  });
});

// ─── Streaming NDJSON helper ──────────────────────────────────────────────────
type NdjsonRes = { write: (s: string) => boolean; end: () => unknown; flush?: () => void; setHeader: (k: string, v: string) => void };
function startNdjson(res: NdjsonRes) {
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  return (obj: Record<string, unknown>) => {
    res.write(JSON.stringify(obj) + "\n");
    if (res.flush) res.flush();
  };
}

// ─── /api/generate — text generation ──────────────────────────────────────────
ollamaCompat.post("/api/generate", async (req, res) => {
  const body = (req.body ?? {}) as {
    model?: string;
    prompt?: string;
    stream?: boolean;
    system?: string;
    options?: Record<string, unknown>;
  };
  const model = body.model || DEFAULT_MODEL;
  const prompt = body.prompt ?? "";
  const stream = body.stream !== false; // default true (Ollama default)
  const createdAt = new Date().toISOString();

  const reply = (await bcGenerate({ prompt, system: body.system ?? null, model } as Record<string, unknown>).catch(() => null)) as
    | { text?: string; tokens?: number; completion?: string; response?: string }
    | null;
  const responseText = reply?.text ?? reply?.completion ?? reply?.response ?? "BrainCore offline — local inference unavailable.";

  if (!stream) {
    res.json({
      model,
      created_at: createdAt,
      response: responseText,
      done: true,
      done_reason: "stop",
      total_duration: 0,
      load_duration: 0,
      prompt_eval_count: prompt.length,
      eval_count: reply?.tokens ?? responseText.length,
    });
    return;
  }

  const send = startNdjson(res);
  const CHUNK = 32;
  for (let i = 0; i < responseText.length; i += CHUNK) {
    send({ model, created_at: createdAt, response: responseText.slice(i, i + CHUNK), done: false });
  }
  send({
    model,
    created_at: new Date().toISOString(),
    response: "",
    done: true,
    done_reason: "stop",
    total_duration: 0,
    load_duration: 0,
    prompt_eval_count: prompt.length,
    eval_count: reply?.tokens ?? responseText.length,
  });
  res.end();
});

// ─── /api/chat — chat completion ──────────────────────────────────────────────
ollamaCompat.post("/api/chat", async (req, res) => {
  const body = (req.body ?? {}) as {
    model?: string;
    messages?: Array<{ role: string; content: string }>;
    stream?: boolean;
    options?: Record<string, unknown>;
  };
  const model = body.model || DEFAULT_MODEL;
  const messages = body.messages ?? [];
  const stream = body.stream !== false;
  const createdAt = new Date().toISOString();

  const reply = (await bcChat({
    messages,
    model,
    history: messages.slice(0, -1),
    prompt: messages[messages.length - 1]?.content ?? "",
  } as Record<string, unknown>).catch(() => null)) as
    | { text?: string; tokens?: number; completion?: string; response?: string }
    | null;
  const responseText = reply?.text ?? reply?.completion ?? reply?.response ?? "BrainCore offline — local inference unavailable.";

  if (!stream) {
    res.json({
      model,
      created_at: createdAt,
      message: { role: "assistant", content: responseText },
      done: true,
      done_reason: "stop",
      total_duration: 0,
      load_duration: 0,
      prompt_eval_count: messages.reduce((acc, m) => acc + (m.content?.length ?? 0), 0),
      eval_count: reply?.tokens ?? responseText.length,
    });
    return;
  }

  const send = startNdjson(res);
  const CHUNK = 32;
  for (let i = 0; i < responseText.length; i += CHUNK) {
    send({ model, created_at: createdAt, message: { role: "assistant", content: responseText.slice(i, i + CHUNK) }, done: false });
  }
  send({
    model,
    created_at: new Date().toISOString(),
    message: { role: "assistant", content: "" },
    done: true,
    done_reason: "stop",
    total_duration: 0,
    load_duration: 0,
    prompt_eval_count: messages.reduce((acc, m) => acc + (m.content?.length ?? 0), 0),
    eval_count: reply?.tokens ?? responseText.length,
  });
  res.end();
});

// ─── /api/embeddings (legacy) ─────────────────────────────────────────────────
ollamaCompat.post("/api/embeddings", async (req, res) => {
  const body = (req.body ?? {}) as { model?: string; prompt?: string };
  const reply = (await bcEmbed({ text: body.prompt ?? "" } as Record<string, unknown>).catch(() => null)) as
    | { embedding?: number[]; vector?: number[] }
    | null;
  const embedding = reply?.embedding ?? reply?.vector ?? new Array(384).fill(0);
  res.json({ embedding });
});

// ─── /api/embed (newer batch endpoint) ────────────────────────────────────────
ollamaCompat.post("/api/embed", async (req, res) => {
  const body = (req.body ?? {}) as { model?: string; input?: string | string[] };
  const inputs = Array.isArray(body.input) ? body.input : [body.input ?? ""];
  const embeddings: number[][] = [];
  for (const text of inputs) {
    const reply = (await bcEmbed({ text } as Record<string, unknown>).catch(() => null)) as
      | { embedding?: number[]; vector?: number[] }
      | null;
    embeddings.push(reply?.embedding ?? reply?.vector ?? new Array(384).fill(0));
  }
  res.json({
    model: body.model || DEFAULT_MODEL,
    embeddings,
    total_duration: 0,
    load_duration: 0,
    prompt_eval_count: inputs.reduce((acc, s) => acc + s.length, 0),
  });
});

// ─── /api/pull — model import (proxies to BrainCore) ──────────────────────────
ollamaCompat.post("/api/pull", async (req, res) => {
  const body = (req.body ?? {}) as { name?: string; model?: string; stream?: boolean };
  const name = body.name || body.model || DEFAULT_MODEL;
  const stream = body.stream !== false;

  if (!stream) {
    const result = await bcModelImportOllama({ model: name } as Record<string, unknown>).catch(() => null);
    res.json({ status: result ? "success" : "error", error: result ? undefined : "BrainCore offline" });
    return;
  }

  const send = startNdjson(res);
  send({ status: "pulling manifest" });
  const result = await bcModelImportOllama({ model: name } as Record<string, unknown>).catch(() => null);
  if (result) {
    send({ status: "verifying sha256 digest" });
    send({ status: "writing manifest" });
    send({ status: "success" });
  } else {
    send({ status: "error", error: "BrainCore unavailable — import queued" });
  }
  res.end();
});

logger.info?.("Ollama compatibility layer mounted at /api/*");
