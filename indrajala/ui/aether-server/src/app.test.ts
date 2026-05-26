import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import { createAetherApp } from "./app.js";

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
    const response = await fetch(`${baseUrl}/api/v1/health`);
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.service, "aether-server");
    assert.equal(typeof body.timestamp, "string");
  });

  it("returns unauthenticated viewer capabilities without a token", async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`);
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 200);
    assert.equal(body.authenticated, false);
    assert.equal(body.user, null);
    assert.equal(typeof body.capabilities, "object");
  });

  it("normalizes zod validation failures into invalid_request responses", async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "", password: "" }),
    });
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.error, "invalid_request");
    assert.ok(Array.isArray(body.issues));
  });

  it("returns JSON 404s for unknown API paths", async () => {
    const response = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 404);
    assert.equal(body.error, "not_found");
    assert.equal(body.path, "/api/v1/does-not-exist");
  });
});
