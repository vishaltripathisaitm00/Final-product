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

export function VoiceInputButton({ onTranscript, className, size = 14, autoStop = true }: Props) {
  const [listening, setListening] = React.useState(false);
  const recRef = React.useRef<SpeechRecognition | null>(null);
  const silenceTimerRef = React.useRef<number | null>(null);
  const [supported, setSupported] = React.useState(true);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition
      ?? (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition;
    if (!ctor) { setSupported(false); return; }
  }, []);

  const stop = () => {
    if (silenceTimerRef.current) { window.clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    recRef.current?.stop();
    setListening(false);
  };

  const start = () => {
    if (typeof window === "undefined") return;
    const ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition
      ?? (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition;
    if (!ctor) { toast.error("Voice input not supported in this browser"); return; }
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
        if (err !== "no-speech" && err !== "aborted") toast.error("Voice input error: " + err);
        setListening(false);
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch (err) {
      toast.error("Voice input failed: " + (err as Error).message);
    }
  };

  if (!supported) return null;

  return (
    <button
      type="button"
      onClick={listening ? stop : start}
      title={listening ? "Stop listening" : "Start voice input"}
      className={cn(
        "p-1.5 rounded-md transition-all duration-150 relative",
        listening
          ? "text-rose-400 bg-rose-500/15 ring-2 ring-rose-500/40"
          : "text-muted-foreground/60 hover:text-rose-400 hover:bg-rose-500/10",
        className,
      )}
    >
      {listening ? <Mic style={{ width: size, height: size }} /> : <MicOff style={{ width: size, height: size }} />}
      {listening && (
        <>
          <span className="absolute inset-0 rounded-md animate-ping bg-rose-400/20 pointer-events-none" />
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 size-1 rounded-full bg-rose-400 animate-pulse" />
        </>
      )}
    </button>
  );
}
