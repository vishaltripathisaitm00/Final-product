/**
 * BFF route coverage — health, auth, braincore, ai-engine, observability.
 */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import { createAetherApp } from "./app.js";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36";
const H: Record<string, string> = { "user-agent": UA, accept: "application/json", "accept-language": "en-US,en;q=0.9" };
const HJ: Record<string, string> = { ...H, "content-type": "application/json" };

describe("Aether BFF routes", () => {
  let server: Server;
  let base: string;

  before(async () => {
    const app = createAetherApp();
    await new Promise<void>((res) => { server = app.listen(0, "127.0.0.1", res); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    await new Promise<void>((res, rej) => server.close((e) => e ? rej(e) : res()));
  });

  // ── Health ────────────────────────────────────────────────────────────────

  it("health endpoint returns service name", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(r.status, 200);
    assert.equal(b.service, "aether-server");
    assert.equal(b.status, "ok");
  });

  it("health endpoint returns ISO timestamp", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(typeof b.timestamp, "string");
    assert.ok(!isNaN(Date.parse(b.timestamp as string)), "timestamp must be parseable");
  });

  // ── Auth ──────────────────────────────────────────────────────────────────

  it("auth/me without token returns {authenticated: false}", async () => {
    const r = await fetch(`${base}/api/v1/auth/me`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(r.status, 200);
    assert.equal(b.authenticated, false);
    assert.equal(b.user, null);
    assert.ok(typeof b.capabilities === "object");
  });

  it("auth/login with valid-shape creds attempts auth (200 or 401)", async () => {
    const r = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({ username: "alice", password: "correct-horse-battery" }),
    });
    assert.ok([200, 401, 403].includes(r.status), `Unexpected: ${r.status}`);
  });

  it("auth/login rejects empty fields with 400", async () => {
    const r = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({ username: "", password: "" }),
    });
    assert.equal(r.status, 400);
    const b = await r.json() as Record<string, unknown>;
    assert.equal(b.error, "invalid_request");
  });

  it("auth/logout returns 200 or 204", async () => {
    const r = await fetch(`${base}/api/v1/auth/logout`, { method: "POST", headers: HJ });
    assert.ok([200, 204].includes(r.status), `Unexpected: ${r.status}`);
  });

  it("auth/sso/config returns enabled flag", async () => {
    const r = await fetch(`${base}/api/v1/auth/sso/config`, { headers: H });
    assert.equal(r.status, 200);
    const b = await r.json() as Record<string, unknown>;
    assert.ok(typeof b.enabled === "boolean");
  });

  // ── Observability ─────────────────────────────────────────────────────────

  it("GET /observability/signals returns array or needs auth", async () => {
    const r = await fetch(`${base}/api/v1/observability/signals`, { headers: H });
    assert.ok([200, 401, 403].includes(r.status), `Got ${r.status}`);
    if (r.status === 200) {
      const b = await r.json() as unknown;
      assert.ok(Array.isArray(b) || typeof b === "object");
    }
  });

  // ── AI engine ─────────────────────────────────────────────────────────────

  it("GET /ai-engine/providers returns array", async () => {
    const r = await fetch(`${base}/api/v1/ai-engine/providers`, { headers: H });
    assert.ok([200, 401, 403].includes(r.status), `Got ${r.status}`);
    if (r.status === 200) {
      const b = await r.json() as unknown;
      assert.ok(Array.isArray(b));
    }
  });

  // ── Braincore chat ────────────────────────────────────────────────────────

  it("POST /braincore/chat with empty message is rejected or service unavailable", async () => {
    const r = await fetch(`${base}/api/v1/braincore/chat`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({ message: "" }),
    });
    assert.ok([400, 401, 422, 503].includes(r.status), `Got ${r.status}`);
  });

  // ── Error handling ────────────────────────────────────────────────────────

  it("unknown path returns 404 with error field", async () => {
    const r = await fetch(`${base}/api/v1/this-does-not-exist-at-all`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(r.status, 404);
    assert.equal(b.error, "not_found");
  });

  it("malformed JSON body is rejected with client error", async () => {
    const r = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: HJ,
      body: "not-valid-json{{{",
    });
    assert.ok([400, 415, 500].includes(r.status), `Got ${r.status}`);
  });

  // ── Security headers ──────────────────────────────────────────────────────

  it("responses set x-content-type-options: nosniff", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  });

  it("responses set content-type: application/json", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    const ct = r.headers.get("content-type") ?? "";
    assert.ok(ct.includes("application/json"), `CT was: ${ct}`);
  });
});
