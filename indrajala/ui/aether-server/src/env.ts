import "dotenv/config";

export const env = {
  port: Number(process.env.PORT ?? 4317),
  nodeEnv: process.env.NODE_ENV ?? "development",
  mongoUri: process.env.MONGODB_URI ?? "",
  indrajalaBackendUrl: (process.env.INDRAJALA_BACKEND_URL ?? "http://127.0.0.1:8443").replace(/\/$/, ""),
  indrajalaBackendToken: process.env.INDRAJALA_BACKEND_TOKEN ?? "",
  backendTimeoutMs: Number(process.env.INDRAJALA_BACKEND_TIMEOUT_MS ?? 30_000),
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
} as const;

export const isProd = env.nodeEnv === "production";
