import compression from "compression";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { ZodError } from "zod";
import { AiEngineRequestError } from "./aiEngine.js";
import { BackendHttpError } from "./backendClient.js";
import { env } from "./env.js";
import { httpLogger, logger } from "./logger.js";
import { api } from "./routes/index.js";
import { ollamaCompat } from "./ollamaCompat.js";
import { cyberDefenseMiddleware, bodyScanner } from "./cyberDefense.js";

// Scrub prototype-pollution keys from any parsed object (recursive, max 5 levels)
function _sanitizeBody(obj: unknown, depth = 0): unknown {
  if (depth > 5 || obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map((v) => _sanitizeBody(v, depth + 1));
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    clean[k] = _sanitizeBody(v, depth + 1);
  }
  return clean;
}

// Per-route tight limiters
const _authLimiter = rateLimit({
  windowMs: 5 * 60_000, // 5 minutes
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "too_many_requests", message: "Too many auth attempts — try again shortly." },
});

const _chatLimiter = rateLimit({
  windowMs: 60_000, // 1 minute
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "too_many_requests", message: "Chat rate limit reached — slow down." },
});

export function createAetherApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(compression());
  // 96 MB accommodates large base64 document/image ingest payloads (the client
  // slices oversized files, so this is an upper bound, not the typical request).
  app.use(express.json({ limit: "96mb" }));
  app.use(httpLogger);

  // Prototype pollution shield — must run after body parsing
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === "object") {
      req.body = _sanitizeBody(req.body);
    }
    next();
  });

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (env.corsOrigins.includes("*") || env.corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    }),
  );

  // Global ceiling — prevents flooding across all routes.
  // Health, ready, and metrics are exempt: they are polled by Prometheus,
  // start.sh health-check loops, and DAST scanners at high frequency.
  const _EXEMPT_PATHS = new Set(["/api/v1/health", "/api/v1/ready", "/api/v1/metrics", "/health", "/ready", "/metrics"]);
  app.use(rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: (req) => _EXEMPT_PATHS.has(req.path),
  }));

  // Cyber Defense Engine — runs before all routes
  app.use(cyberDefenseMiddleware);
  app.use(bodyScanner);

  // Tight per-route limits applied before the router
  app.use("/api/v1/auth/login", _authLimiter);
  app.use("/api/v1/auth/register", _authLimiter);
  app.use("/api/v1/ai/chat-stream", _chatLimiter);

  app.get("/", (_req, res) =>
    res.json({
      name: "INDRAJALA · AETHER",
      version: "0.1.0",
      docs: "/api/v1/health",
    }),
  );
  app.use("/api/v1", api);

  // Ollama API compatibility — root-level /api/tags, /api/chat, /api/generate, etc.
  // Mounted AFTER /api/v1 so v1 routes win on collision, before the 404 handler.
  app.use(ollamaCompat);

  app.use((req, res) => res.status(404).json({ error: "not_found", path: req.path }));

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: "invalid_request", issues: err.issues });
    }
    if (err instanceof AiEngineRequestError) {
      return res.status(err.status).json({ error: "ai_engine", message: err.message });
    }
    if (err instanceof BackendHttpError) {
      const status = err.status >= 400 && err.status < 600 ? err.status : 502;
      return res.status(status).json({ error: "backend", message: err.message });
    }
    const e = err as Error;
    logger.error({ err: e?.message, stack: e?.stack }, "request failed");
    const isProd = process.env.NODE_ENV === "production";
    res.status(500).json({ error: "internal", message: isProd ? "An error occurred." : (e?.message ?? "unknown") });
  });

  return app;
}
