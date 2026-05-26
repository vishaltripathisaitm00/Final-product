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

export function createAetherApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(compression());
  app.use(express.json({ limit: "1mb" }));
  app.use(httpLogger);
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
  app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: "draft-7", legacyHeaders: false }));

  app.get("/", (_req, res) =>
    res.json({
      name: "INDRAJALA · AETHER",
      version: "0.1.0",
      docs: "/api/v1/health",
    }),
  );
  app.use("/api/v1", api);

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
    res.status(500).json({ error: "internal", message: e?.message ?? "unknown" });
  });

  return app;
}
