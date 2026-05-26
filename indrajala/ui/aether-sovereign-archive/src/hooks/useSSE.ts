import { useEffect, useRef, useState } from "react";
import { authToken } from "@/lib/authStore";
import { getApiBase } from "@/lib/api";

export type SSEStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed";

export interface SSEPayload {
  type?: string;
  [key: string]: unknown;
}

interface UseSSEOptions {
  url: string;
  enabled?: boolean;
  events?: string[];
  reconnectMs?: number;
  withToken?: boolean;
  onEvent?: (payload: SSEPayload, eventName: string) => void;
}

function resolveUrl(path: string, withToken: boolean): string {
  const base = getApiBase();
  const raw = /^https?:\/\//i.test(path)
    ? path
    : path.startsWith("/api/")
      ? `${base}${path}`
      : `${base}/api/v1${path.startsWith("/") ? path : `/${path}`}`;
  const url = new URL(raw, window.location.origin);
  const token = authToken();
  if (withToken && token) url.searchParams.set("token", token);
  return url.toString();
}

function parsePayload(data: string, eventName: string): SSEPayload {
  if (!data.trim()) return { type: eventName };
  try {
    const parsed = JSON.parse(data) as SSEPayload;
    return parsed.type ? parsed : { ...parsed, type: eventName };
  } catch {
    return { type: eventName, message: data };
  }
}

/**
 * Reconnecting EventSource hook for AETHER live streams.
 * It never throws on offline/air-gapped networks; callers receive status only.
 */
export function useSSE({
  url,
  enabled = true,
  events = [],
  reconnectMs = 3_000,
  withToken = true,
  onEvent,
}: UseSSEOptions): SSEStatus {
  const [status, setStatus] = useState<SSEStatus>("idle");
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !("EventSource" in window)) {
      setStatus("idle");
      return undefined;
    }

    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      setStatus((current) => current === "idle" ? "connecting" : "reconnecting");
      source = new EventSource(resolveUrl(url, withToken));

      const handle = (event: MessageEvent<string>, eventName: string) => {
        handlerRef.current?.(parsePayload(event.data, eventName), eventName);
      };

      source.onopen = () => setStatus("open");
      source.onmessage = (event) => handle(event, "message");
      source.onerror = () => {
        source?.close();
        source = null;
        if (closed) return;
        setStatus("reconnecting");
        retry = setTimeout(connect, reconnectMs);
      };

      for (const eventName of events) {
        source.addEventListener(eventName, ((event: MessageEvent<string>) => handle(event, eventName)) as EventListener);
      }
    };

    connect();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      source?.close();
      setStatus("closed");
    };
  }, [enabled, events, reconnectMs, url, withToken]);

  return status;
}
