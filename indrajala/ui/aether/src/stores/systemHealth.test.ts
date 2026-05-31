import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startHealthPolling, stopHealthPolling, useSystemHealth } from "./systemHealth";
import { renderHook, act } from "@testing-library/react";

// jsdom doesn't implement fetch — stub it
const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  // Stub localStorage
  vi.stubGlobal("localStorage", {
    getItem: vi.fn().mockReturnValue("test-token"),
  });
});

afterEach(() => {
  stopHealthPolling();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useSystemHealth", () => {
  it("returns the empty-state snapshot before any data is fetched", () => {
    const { result } = renderHook(() => useSystemHealth());
    expect(result.current.status).toBe("unknown");
    expect(result.current.activeIncidents).toBe(0);
    expect(result.current.criticalCount).toBe(0);
    expect(result.current.latticeNodes).toHaveLength(0);
  });

  it("updates state after polling resolves with healthy data", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: "ok", version: "2.0.0", timestamp: "2026-05-31T00:00:00Z" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ cards: [] }),
      });

    const { result } = renderHook(() => useSystemHealth());

    await act(async () => {
      startHealthPolling(99_999);
      // Flush microtasks
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(result.current.status).toBe("ok");
    expect(result.current.version).toBe("2.0.0");
    expect(result.current.activeIncidents).toBe(0);
    expect(result.current.criticalCount).toBe(0);
  });

  it("marks status warn when critical incidents exist", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: "ok", version: "2.0.0" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          cards: [
            { id: "c1", title: "DB down", severity: "critical", status: "triage", affected_service: "postgres" },
            { id: "c2", title: "API slow", severity: "high", status: "investigating", affected_service: "api-gw" },
          ],
        }),
      });

    const { result } = renderHook(() => useSystemHealth());

    await act(async () => {
      startHealthPolling(99_999);
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(result.current.criticalCount).toBe(1);
    expect(result.current.activeIncidents).toBe(2);
    expect(result.current.status).toBe("warn");
    // Core lattice node should be critical when criticalCount > 0
    const core = result.current.latticeNodes.find((n) => n.id === "core");
    expect(core?.status).toBe("critical");
  });

  it("handles fetch failure gracefully — state stays at last known value", async () => {
    mockFetch.mockRejectedValue(new Error("ECONNREFUSED"));

    const { result } = renderHook(() => useSystemHealth());

    await act(async () => {
      startHealthPolling(99_999);
      await new Promise((r) => setTimeout(r, 20));
    });

    // Should still be in the initial unknown state (no crash)
    expect(result.current.status).toBe("unknown");
  });

  it("builds lattice edges connecting core to each incident node", async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: "ok", version: "1.0" }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          cards: [
            { id: "i1", title: "Redis OOM", severity: "high", status: "investigating", affected_service: "cache" },
          ],
        }),
      });

    const { result } = renderHook(() => useSystemHealth());

    await act(async () => {
      startHealthPolling(99_999);
      await new Promise((r) => setTimeout(r, 20));
    });

    const edges = result.current.latticeEdges;
    expect(edges.length).toBeGreaterThan(0);
    // All edges should originate from "core"
    for (const e of edges) {
      expect(e.from).toBe("core");
    }
  });
});
