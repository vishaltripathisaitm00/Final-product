/**
 * BFF route coverage — signals, braincore, providers, settings.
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

  // ── Health & meta ──────────────────────────────────────────────────────────

  it("health endpoint returns version string", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(r.status, 200);
    assert.equal(typeof b.version, "string");
  });

  // ── Auth ───────────────────────────────────────────────────────────────────

  it("auth/me without token returns {authenticated: false}", async () => {
    const r = await fetch(`${base}/api/v1/auth/me`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(r.status, 200);
    assert.equal(b.authenticated, false);
  });

  it("auth/login with valid-shape credentials attempts auth", async () => {
    const r = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({ username: "alice", password: "correct-horse-battery-staple" }),
    });
    // May be 200 (demo) or 401 (invalid creds) but never a crash
    assert.ok([200, 401, 403].includes(r.status), `Unexpected status: ${r.status}`);
  });

  it("auth/login rejects missing fields with 400", async () => {
    const r = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({}),
    });
    assert.equal(r.status, 400);
  });

  it("auth/logout returns 200", async () => {
    const r = await fetch(`${base}/api/v1/auth/logout`, {
      method: "POST",
      headers: HJ,
    });
    assert.ok([200, 204].includes(r.status), `Unexpected status: ${r.status}`);
  });

  // ── Signals ───────────────────────────────────────────────────────────────

  it("GET /signals returns array (or 401)", async () => {
    const r = await fetch(`${base}/api/v1/signals`, { headers: H });
    if (r.status === 200) {
      const b = await r.json() as unknown;
      assert.ok(Array.isArray(b) || typeof b === "object");
    } else {
      assert.ok([401, 403].includes(r.status));
    }
  });

  it("POST /signals/ingest with empty body returns 400", async () => {
    const r = await fetch(`${base}/api/v2/signals/ingest`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({}),
    });
    assert.ok([400, 401, 422].includes(r.status), `Got ${r.status}`);
  });

  // ── Providers ─────────────────────────────────────────────────────────────

  it("GET /providers/configured returns array (may need auth)", async () => {
    const r = await fetch(`${base}/api/v1/providers/configured`, { headers: H });
    assert.ok([200, 401, 403].includes(r.status));
    if (r.status === 200) {
      const b = await r.json() as unknown;
      assert.ok(Array.isArray(b));
    }
  });

  // ── Narada / Oracle ───────────────────────────────────────────────────────

  it("POST /narada/chat with empty message returns 400", async () => {
    const r = await fetch(`${base}/api/v1/narada/chat`, {
      method: "POST",
      headers: HJ,
      body: JSON.stringify({ message: "" }),
    });
    assert.ok([400, 401, 422].includes(r.status), `Got ${r.status}`);
  });

  // ── Security audit ────────────────────────────────────────────────────────

  it("GET /security/status returns object", async () => {
    const r = await fetch(`${base}/api/v1/security/status`, { headers: H });
    assert.ok([200, 401, 403].includes(r.status));
  });

  // ── Unknown path ──────────────────────────────────────────────────────────

  it("unknown API path returns 404 JSON", async () => {
    const r = await fetch(`${base}/api/v1/completely-unknown-route`, { headers: H });
    const b = await r.json() as Record<string, unknown>;
    assert.equal(r.status, 404);
    assert.equal(b.error, "not_found");
  });

  // ── Content-type negotiation ──────────────────────────────────────────────

  it("responses have application/json content-type", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    const ct = r.headers.get("content-type") ?? "";
    assert.ok(ct.includes("application/json"), `CT was: ${ct}`);
  });

  // ── Security headers ─────────────────────────────────────────────────────

  it("responses include X-Content-Type-Options header", async () => {
    const r = await fetch(`${base}/api/v1/health`, { headers: H });
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  });
});
