import "dotenv/config";

export const env = {
  port: Number(process.env.PORT ?? 4317),
  nodeEnv: process.env.NODE_ENV ?? "development",
  mongoUri: process.env.MONGODB_URI ?? "",
  indrajalaBackendUrl: (process.env.INDRAJALA_BACKEND_URL ?? "http://127.0.0.1:8443").replace(/\/$/, ""),
  indrajalaBackendToken: process.env.INDRAJALA_BACKEND_TOKEN ?? "",
  backendTimeoutMs: Number(process.env.INDRAJALA_BACKEND_TIMEOUT_MS ?? 30_000),
  braincoreUrl: (process.env.BRAINCORE_URL ?? "http://127.0.0.1:8000").replace(/\/$/, ""),
  braincoreTimeoutMs: Number(process.env.BRAINCORE_TIMEOUT_MS ?? 60_000),
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  // OIDC / Keycloak SSO — all optional; feature is disabled when OIDC_ISSUER is unset
  oidcIssuer: (process.env.OIDC_ISSUER ?? "").replace(/\/$/, ""),
  oidcClientId: process.env.OIDC_CLIENT_ID ?? "",
  oidcClientSecret: process.env.OIDC_CLIENT_SECRET ?? "",
  oidcRedirectUri: process.env.OIDC_REDIRECT_URI ?? "",
  oidcScopes: process.env.OIDC_SCOPES ?? "openid profile email groups",
  oidcAppReturnUrl: (process.env.OIDC_APP_RETURN_URL ?? "http://localhost:5173").replace(/\/$/, ""),
  oidcEnabled: Boolean(process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID && process.env.OIDC_REDIRECT_URI),
} as const;

export const isProd = env.nodeEnv === "production";
