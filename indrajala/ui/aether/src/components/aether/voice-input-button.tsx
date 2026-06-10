"use client";

import * as React from "react";
import { Mic, MicOff } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string; confidence: number };
  }>;
}
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
}

interface Props {
  onTranscript: (text: string, isFinal: boolean) => void;
  className?: string;
  size?: number;
  autoStop?: boolean; // stop after final silence
}

function getCtor(): (new () => SpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceInputButton({ onTranscript, className, size = 14, autoStop = true }: Props) {
  const [listening, setListening] = React.useState(false);
  const recRef = React.useRef<SpeechRecognition | null>(null);
  const silenceTimerRef = React.useRef<number | null>(null);
  const [supported, setSupported] = React.useState(true);

  React.useEffect(() => {
    setSupported(getCtor() != null);
  }, []);

  const stop = React.useCallback(() => {
    if (silenceTimerRef.current) { window.clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    recRef.current?.stop();
    setListening(false);
  }, []);

  const start = () => {
    const ctor = getCtor();
    if (!ctor) { toast.error("Voice input needs Chrome, Edge, or Safari (Firefox doesn't support the Web Speech API yet)."); return; }
    // The Web Speech API requires a secure context (https or localhost).
    if (typeof window !== "undefined" && !window.isSecureContext && !/^(localhost|127\.0\.0\.1)/.test(window.location.hostname)) {
      toast.error("Voice input needs a secure connection (https). It works on localhost.");
      return;
    }
    try {
      const rec = new ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";
      rec.onresult = (e: SpeechRecognitionEvent) => {
        let interim = "";
        let final = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]!;
          if (r.isFinal) final += r[0].transcript;
          else interim += r[0].transcript;
        }
        if (final) onTranscript(final, true);
        if (interim) onTranscript(interim, false);
        if (autoStop) {
          if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = window.setTimeout(() => stop(), 1800);
        }
      };
      rec.onerror = (ev: Event) => {
        const err = (ev as unknown as { error?: string }).error || "unknown";
        // Map the common, actionable errors to clear guidance.
        const msg =
          err === "not-allowed" || err === "service-not-allowed"
            ? "Microphone blocked — allow mic access for this site in your browser settings."
            : err === "audio-capture"
            ? "No microphone found — check your input device."
            : err === "network"
            ? "Voice recognition needs an internet connection."
            : err === "no-speech" || err === "aborted"
            ? null // benign — ignore
            : "Voice input error: " + err;
        if (msg) toast.error(msg);
        setListening(false);
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch (err) {
      toast.error("Voice input failed: " + (err as Error).message);
      setListening(false);
    }
  };

  // Unsupported: show a disabled mic (don't vanish) so the user knows it exists
  // and why it's off — instead of the button silently disappearing.
  if (!supported) {
    return (
      <button
        type="button"
        disabled
        title="Voice input needs Chrome, Edge, or Safari (Firefox doesn't support it yet)"
        className={cn("p-1.5 rounded-md text-muted-foreground/30 cursor-not-allowed", className)}
      >
        <MicOff style={{ width: size, height: size }} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={listening ? stop : start}
      title={listening ? "Stop listening" : "Start voice input"}
      aria-pressed={listening}
      className={cn(
        "p-1.5 rounded-md transition-all duration-150 relative",
        listening
          ? "text-rose-400 bg-rose-500/15 ring-2 ring-rose-500/40"
          : "text-muted-foreground/60 hover:text-primary hover:bg-primary/10",
        className,
      )}
    >
      {/* Idle shows a normal Mic (available) — NOT MicOff, which looked broken. */}
      <Mic style={{ width: size, height: size }} />
      {listening && (
        <>
          <span className="absolute inset-0 rounded-md animate-ping bg-rose-400/20 pointer-events-none" />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 size-1 rounded-full bg-rose-400 animate-pulse" />
        </>
      )}
    </button>
  );
}
