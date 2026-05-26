// AETHER — Core Web Vitals reporting (gui-new.md Phase 15.1).
//
// Collects LCP / INP / CLS / FCP / TTFB and ships them to the backend
// telemetry endpoint. Best-effort and air-gapped-safe: it never throws and
// never blocks the UI if the backend is unreachable.

import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";
import { getApiBase } from "@/lib/api";

function report(metric: Metric): void {
  const body = JSON.stringify({
    name: metric.name,
    value: Math.round(metric.value * 1000) / 1000,
    rating: metric.rating,
    id: metric.id,
    navigationType: metric.navigationType,
  });
  try {
    const url = `${getApiBase()}/api/v1/telemetry/web-vitals`;
    // sendBeacon survives page unload; fetch+keepalive is the fallback.
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon(url, body);
    } else {
      void fetch(url, {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
        keepalive: true,
      }).catch(() => {
        /* telemetry is advisory — swallow */
      });
    }
  } catch {
    /* telemetry must never break the app */
  }
}

/** Register all Core Web Vitals collectors. Call once at app startup. */
export function initWebVitals(): void {
  onCLS(report);
  onINP(report);
  onLCP(report);
  onFCP(report);
  onTTFB(report);
}
