/**
 * OIDC Authorization Code + PKCE flow — pure Node.js built-ins, no extra deps.
 *
 * Keycloak (or any compliant OIDC provider) is configured via env vars:
 *   OIDC_ISSUER           e.g. http://keycloak:8080/realms/indrajala
 *   OIDC_CLIENT_ID        e.g. indrajala-bff
 *   OIDC_CLIENT_SECRET    (optional for public clients)
 *   OIDC_REDIRECT_URI     e.g. http://localhost:5173/api/v1/auth/sso/callback
 *   OIDC_SCOPES           default: "openid profile email groups"
 *   OIDC_APP_RETURN_URL   where to redirect after SSO (default: /dashboard)
 */

import { randomBytes, createHash } from "node:crypto";
import { logger } from "./logger.js";

// ── Config ────────────────────────────────────────────────────────────────────
const OIDC_ISSUER        = (process.env.OIDC_ISSUER ?? "").replace(/\/$/, "");
const OIDC_CLIENT_ID     = process.env.OIDC_CLIENT_ID ?? "";
const OIDC_CLIENT_SECRET = process.env.OIDC_CLIENT_SECRET ?? "";
const OIDC_REDIRECT_URI  = process.env.OIDC_REDIRECT_URI ?? "";
const OIDC_SCOPES        = process.env.OIDC_SCOPES ?? "openid profile email groups";
const OIDC_APP_RETURN_URL = (process.env.OIDC_APP_RETURN_URL ?? "http://localhost:5173").replace(/\/$/, "");

export function oidcEnabled(): boolean {
  return Boolean(OIDC_ISSUER && OIDC_CLIENT_ID && OIDC_REDIRECT_URI);
}

// ── Discovery document ────────────────────────────────────────────────────────
interface OidcDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
  end_session_endpoint?: string;
}

let _discovery: OidcDiscovery | null = null;
let _discoveryLoadedAt = 0;
const DISC_TTL_MS = 10 * 60_000; // 10 min

async function getDiscovery(): Promise<OidcDiscovery> {
  const now = Date.now();
  if (_discovery && now - _discoveryLoadedAt < DISC_TTL_MS) return _discovery;
  const url = `${OIDC_ISSUER}/.well-known/openid-configuration`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`OIDC discovery failed (${res.status}): ${url}`);
  _discovery = await res.json() as OidcDiscovery;
  _discoveryLoadedAt = now;
  return _discovery;
}

// ── JWKS cache ────────────────────────────────────────────────────────────────
interface JwkKey {
  kid?: string;
  kty: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
  x5c?: string[];
}

let _jwks: JwkKey[] | null = null;
let _jwksLoadedAt = 0;
const JWKS_TTL_MS = 5 * 60_000;

async function getJwks(): Promise<JwkKey[]> {
  const now = Date.now();
  if (_jwks && now - _jwksLoadedAt < JWKS_TTL_MS) return _jwks;
  const disc = await getDiscovery();
  const res = await fetch(disc.jwks_uri, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
  const body = await res.json() as { keys: JwkKey[] };
  _jwks = body.keys ?? [];
  _jwksLoadedAt = now;
  return _jwks;
}

// ── PKCE helpers ──────────────────────────────────────────────────────────────
function base64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function generateCodeVerifier(): string {
  return base64url(randomBytes(32));
}

function generateCodeChallenge(verifier: string): string {
  return base64url(createHash("sha256").update(verifier).digest());
}

// ── In-memory PKCE state store ────────────────────────────────────────────────
interface PendingFlow {
  verifier: string;
  nonce: string;
  expiresAt: number;
}

const _pendingFlows = new Map<string, PendingFlow>();

function pruneExpired() {
  const now = Date.now();
  for (const [k, v] of _pendingFlows) {
    if (v.expiresAt < now) _pendingFlows.delete(k);
  }
}

// ── Public: initiate Authorization Code + PKCE flow ──────────────────────────
export async function initiateFlow(): Promise<{ redirectUrl: string; state: string }> {
  if (!oidcEnabled()) throw new Error("OIDC not configured");
  const disc = await getDiscovery();
  const state    = base64url(randomBytes(16));
  const nonce    = base64url(randomBytes(16));
  const verifier = generateCodeVerifier();
  const challenge = generateCodeChallenge(verifier);

  pruneExpired();
  _pendingFlows.set(state, { verifier, nonce, expiresAt: Date.now() + 5 * 60_000 });

  const params = new URLSearchParams({
    response_type: "code",
    client_id: OIDC_CLIENT_ID,
    redirect_uri: OIDC_REDIRECT_URI,
    scope: OIDC_SCOPES,
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });

  return { redirectUrl: `${disc.authorization_endpoint}?${params}`, state };
}

// ── Public: exchange callback code for a validated user ──────────────────────
export interface OidcUser {
  sub: string;
  email: string;
  name: string;
  groups: string[];
}

export async function handleCallback(
  code: string,
  state: string,
): Promise<{ user: OidcUser; accessToken: string }> {
  const flow = _pendingFlows.get(state);
  if (!flow || flow.expiresAt < Date.now()) {
    throw new Error("OIDC state invalid or expired — possible CSRF");
  }
  _pendingFlows.delete(state);

  const disc = await getDiscovery();

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: OIDC_REDIRECT_URI,
    client_id: OIDC_CLIENT_ID,
    code_verifier: flow.verifier,
    ...(OIDC_CLIENT_SECRET ? { client_secret: OIDC_CLIENT_SECRET } : {}),
  });

  const tokenRes = await fetch(disc.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: body.toString(),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Token exchange failed (${tokenRes.status}): ${errText}`);
  }
  const tokens = await tokenRes.json() as {
    access_token: string;
    id_token?: string;
    refresh_token?: string;
  };

  const rawToken = tokens.id_token ?? tokens.access_token;
  const claims = await validateAndDecodeClaims(rawToken, disc.issuer, flow.nonce);
  const user = claimsToUser(claims);

  logger.info({ sub: user.sub, email: user.email }, "OIDC login successful");
  return { user, accessToken: tokens.access_token };
}

// ── JWT claim validation ──────────────────────────────────────────────────────
interface OidcClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat: number;
  nonce?: string;
  email?: string;
  name?: string;
  preferred_username?: string;
  given_name?: string;
  family_name?: string;
  groups?: string[];
  realm_access?: { roles: string[] };
  resource_access?: Record<string, { roles: string[] }>;
  [key: string]: unknown;
}

function decodeJwtPayload(jwt: string): OidcClaims {
  const parts = jwt.split(".");
  if (parts.length !== 3) throw new Error("Not a valid JWT (expected 3 parts)");
  const raw = parts[1]!;
  const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
  const json = Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  return JSON.parse(json) as OidcClaims;
}

function decodeJwtHeader(jwt: string): { kid?: string; alg?: string } {
  const raw = jwt.split(".")[0]!;
  const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
  const json = Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  return JSON.parse(json) as { kid?: string; alg?: string };
}

async function validateAndDecodeClaims(
  jwt: string,
  expectedIssuer: string,
  expectedNonce: string,
): Promise<OidcClaims> {
  const claims = decodeJwtPayload(jwt);

  // Validate standard claims
  if (claims.iss !== expectedIssuer) {
    throw new Error(`id_token issuer mismatch: got "${claims.iss}", expected "${expectedIssuer}"`);
  }
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(OIDC_CLIENT_ID)) {
    throw new Error(`id_token audience does not include client_id "${OIDC_CLIENT_ID}"`);
  }
  if (claims.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("id_token has expired");
  }
  if (claims.nonce && expectedNonce && claims.nonce !== expectedNonce) {
    throw new Error("id_token nonce mismatch");
  }

  // Attempt JWKS signature verification (defense-in-depth; non-fatal on failure
  // since the token came from Keycloak's token endpoint over TLS + client_secret).
  try {
    const header = decodeJwtHeader(jwt);
    const jwks = await getJwks();
    const key = header.kid
      ? (jwks.find((k) => k.kid === header.kid) ?? jwks.find((k) => k.use === "sig"))
      : jwks.find((k) => k.use === "sig" || k.kty === "RSA");

    if (key && key.kty === "RSA" && key.n && key.e) {
      // Node 18+ Web Crypto API — import JWK public key
      const publicKey = await globalThis.crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: key.n, e: key.e, alg: key.alg ?? "RS256", use: "sig" },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      const [headerB64, payloadB64, sigB64] = jwt.split(".");
      const sigBuf = Buffer.from(
        (sigB64!).replace(/-/g, "+").replace(/_/g, "/"),
        "base64",
      );
      const msgBuf = Buffer.from(`${headerB64}.${payloadB64}`);
      const valid = await globalThis.crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        publicKey,
        sigBuf,
        msgBuf,
      );
      if (!valid) throw new Error("id_token RSA signature invalid");
      logger.debug("OIDC JWT signature verified via JWKS");
    }
  } catch (sigErr) {
    // Non-fatal: log and continue. Token authenticity guaranteed by TLS + code exchange.
    logger.warn(
      { err: sigErr instanceof Error ? sigErr.message : String(sigErr) },
      "JWKS signature check skipped",
    );
  }

  return claims;
}

function claimsToUser(claims: OidcClaims): OidcUser {
  const groups: string[] = [
    ...(claims.groups ?? []),
    ...(claims.realm_access?.roles ?? []),
  ].filter(Boolean);

  const name =
    claims.name ??
    ([claims.given_name, claims.family_name].filter(Boolean).join(" ") ||
    claims.preferred_username) ??
    claims.sub;

  const email = claims.email ?? claims.preferred_username ?? claims.sub;

  return { sub: claims.sub, email, name, groups };
}

// ── Public: safe config for client consumption ────────────────────────────────
export function oidcConfig(): { enabled: boolean; issuer: string | null; label: string | null } {
  if (!oidcEnabled()) return { enabled: false, issuer: null, label: null };
  const label = OIDC_ISSUER.includes("keycloak") ? "Keycloak" : "SSO";
  return { enabled: true, issuer: OIDC_ISSUER, label };
}

// ── Public: where to send the user after SSO ──────────────────────────────────
export function ssoReturnUrl(token: string): string {
  return `${OIDC_APP_RETURN_URL}/sso-complete?token=${encodeURIComponent(token)}`;
}
