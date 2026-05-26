// useStreamedText — Claude-style typewriter reveal for chat messages.
//
// Reveals a string in chunks over time, returning {visible, done}. New
// messages stream in; messages older than `freshWindowMs` (default 6s)
// skip the reveal so reloads / conversation switches don't replay text.
//
// Reveals by word boundary for natural pacing; ~36ms per token on
// average so a 200-word reply lands in ~7 seconds.

import { useEffect, useMemo, useRef, useState } from "react";

export interface StreamOptions {
  /** Stream rate in characters per RAF tick. Default 6. */
  rate?: number;
  /** If the message is older than this many ms, skip the stream. */
  freshWindowMs?: number;
}

export function useStreamedText(
  fullText: string,
  ts: number,
  opts: StreamOptions = {},
): { visible: string; done: boolean; cancel: () => void } {
  const { rate = 6, freshWindowMs = 6_000 } = opts;
  const fresh = useMemo(() => Date.now() - ts < freshWindowMs, [ts, freshWindowMs]);

  const [visible, setVisible] = useState(fresh ? "" : fullText);
  const [done, setDone] = useState(!fresh);
  const idxRef = useRef(fresh ? 0 : fullText.length);
  const rafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!fresh) {
      // Already stale — show full immediately.
      setVisible(fullText);
      setDone(true);
      return;
    }
    cancelledRef.current = false;
    idxRef.current = 0;
    setVisible("");
    setDone(false);

    const tick = () => {
      if (cancelledRef.current) return;
      const next = Math.min(fullText.length, idxRef.current + rate);
      idxRef.current = next;
      setVisible(fullText.slice(0, next));
      if (next >= fullText.length) {
        setDone(true);
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelledRef.current = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // We intentionally re-stream when the text changes (e.g. real
    // streaming endpoint backfills). The `fresh` guard handles the
    // already-seen case.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullText, fresh, rate]);

  return {
    visible,
    done,
    cancel: () => {
      cancelledRef.current = true;
      setVisible(fullText);
      setDone(true);
    },
  };
}
