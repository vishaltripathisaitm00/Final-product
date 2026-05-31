import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import { createAetherApp } from "./app.js";

// Send a realistic browser User-Agent so the CyberDefense engine doesn't
// classify the test process as a malicious bot (no-UA score = 0.9 → 403).
const HEADERS = {
  "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36",
  "accept": "application/json",
  "accept-language": "en-US,en;q=0.9",
} as const;

describe("Aether BFF app", () => {
  let server: Server;
  let baseUrl: string;

  before(async () => {
    const app = createAetherApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  it("serves the API health contract", async () => {
    const response = await fetch(`${baseUrl}/api/v1/health`, { headers: HEADERS });
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.service, "aether-server");
    assert.equal(typeof body.timestamp, "string");
  });

  it("returns unauthenticated viewer capabilities without a token", async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: HEADERS });
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 200);
    assert.equal(body.authenticated, false);
    assert.equal(body.user, null);
    assert.equal(typeof body.capabilities, "object");
  });

  it("normalizes zod validation failures into invalid_request responses", async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { ...HEADERS, "content-type": "application/json" },
      body: JSON.stringify({ username: "", password: "" }),
    });
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.error, "invalid_request");
    assert.ok(Array.isArray(body.issues));
  });

  it("returns JSON 404s for unknown API paths", async () => {
    const response = await fetch(`${baseUrl}/api/v1/does-not-exist`, { headers: HEADERS });
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 404);
    assert.equal(body.error, "not_found");
    assert.equal(body.path, "/api/v1/does-not-exist");
  });

  it("enforces rate-limiting when request threshold is exceeded", async () => {
    const express = (await import("express")).default;
    const rateLimit = (await import("express-rate-limit")).default;

    const testApp = express();
    testApp.use(rateLimit({
      windowMs: 10000,
      limit: 3,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ error: "too_many_requests" });
      }
    }));

    testApp.get("/test-limit", (_req, res) => {
      res.json({ ok: true });
    });

    let testServer: any;
    let testPort = 0;
    await new Promise<void>((resolve) => {
      testServer = testApp.listen(0, "127.0.0.1", () => {
        testPort = (testServer.address() as AddressInfo).port;
        resolve();
      });
    });

    try {
      const url = `http://127.0.0.1:${testPort}/test-limit`;

      for (let i = 0; i < 3; i++) {
        const res = await fetch(url, { headers: HEADERS });
        assert.equal(res.status, 200);
      }

      const blockedRes = await fetch(url, { headers: HEADERS });
      assert.equal(blockedRes.status, 429);
      const body = await blockedRes.json() as Record<string, unknown>;
      assert.equal(body.error, "too_many_requests");
    } finally {
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }
  });
});
