/**
 * INDRAJĀLA · AETHER — Voice Synthesis
 *
 * Architecture (clean, no browser CORS hacks):
 *
 *   smartSpeak()
 *     │
 *     ├─ 1. AETHER Server (aether-server Node.js BFF)
 *     │       └─ Edge Neural TTS (server-side WebSocket, human-quality)
 *     │           • en-IN-AnanyaNeural  — Indian English female
 *     │           • en-IN-AaravNeural   — Indian English male
 *     │           • hi-IN-SwaraNeural   — Hindi female
 *     │           • hi-IN-MadhurNeural  — Hindi male
 *     │           • Hinglish auto-split via SSML <lang> tags
 *     │
 *     └─ No browser/OS fallback. INDRAJĀLA's voice is a product surface, so
 *        we fail quietly rather than speaking through robotic system voices.
 */

import { getApiBase } from "@/lib/api";
import {
  defaultProfileForRegion,
  resolveVoiceProfile,
  shapeTextForSpeech,
  VOICE_PROFILES,
  type VoiceProfile,
} from "@/lib/voice-config";

// ─── Public types ─────────────────────────────────────────────────────────────

export interface TTSOptions {
  voicePreset?: string;
  speakingRate?: number;
  pitch?: number;
  onStart?: () => void;
  onEnd?: () => void;
  /** @internal injected by smartSpeak to scope audio lifetime */
  _sessionId?: number;
}

// ─── Internal session / resource tracking ────────────────────────────────────

let _session = 0;
const _audios = new Set<HTMLAudioElement>();
const _urls   = new Set<string>();

function _isCurrent(s?: number) { return s === undefined || s === _session; }

function _cleanup(audio: HTMLAudioElement, url?: string) {
  _audios.delete(audio);
  audio.onended = null;
  audio.onerror = null;
  try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch { /* ok */ }
  if (url) { _urls.delete(url); try { URL.revokeObjectURL(url); } catch { /* ok */ } }
}

/** Stop all active speech immediately. */
export function stopSpeech(): void {
  _session += 1;
  for (const a of [..._audios]) _cleanup(a);
  _audios.clear();
  for (const u of [..._urls]) { try { URL.revokeObjectURL(u); } catch { /* ok */ } }
  _urls.clear();
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent("aether:speech-stop"));
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Resolve any preset string → frozen VoiceProfile from the locked catalogue. */
function _profile(preset?: string): VoiceProfile {
  return preset ? resolveVoiceProfile(preset) : defaultProfileForRegion("auto");
}

/** Play a Blob as audio; resolves true on success. */
async function _playBlob(blob: Blob, opts: TTSOptions): Promise<boolean> {
  if (!_isCurrent(opts._sessionId)) return false;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  _audios.add(audio);
  _urls.add(url);

  return new Promise((resolve) => {
    audio.onended = () => {
      _cleanup(audio, url);
      if (_isCurrent(opts._sessionId)) opts.onEnd?.();
      resolve(true);
    };
    audio.onerror = () => {
      _cleanup(audio, url);
      resolve(false);
    };
    audio.play().then(() => {
      if (_isCurrent(opts._sessionId)) opts.onStart?.();
    }).catch(() => {
      _cleanup(audio, url);
      resolve(false);
    });
  });
}

// ─── Engine 1: AETHER Server Edge Neural TTS ─────────────────────────────────

async function _fetchAudioBlob(text: string, opts: TTSOptions): Promise<Blob | null> {
  if (!_isCurrent(opts._sessionId)) return null;

  const profile   = _profile(opts.voicePreset);
  const speakRate = opts.speakingRate ?? profile.speakingRate;
  const pitch     = opts.pitch        ?? profile.pitch;
  const spoken    = shapeTextForSpeech(text).slice(0, 5000);

  let response: Response;
  try {
    response = await fetch(`${getApiBase()}/api/v1/braincore/voice/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text:          spoken,
        voice_preset:  profile.id,
        speaking_rate: speakRate,
        pitch,
        audio_encoding: "MP3",
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return null;
  }

  if (!response.ok) return null;

  let data: {
    audio_content?: string;
    voice_used?: string;
    mime?: string;
    engine?: "piper" | "edge-tts";
    audio_encoding?: string;
  };
  try { data = await response.json() as typeof data; } catch { return null; }

  const b64 = data?.audio_content;
  if (!b64) return null;

  const mime = data.mime ?? (data.audio_encoding === "WAV" ? "audio/wav" : "audio/mpeg");

  try {
    const bin   = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Speak text using the best available engine.
 * Cancels any ongoing speech first.
 *
 *   Priority:
 *     1. AETHER server → Edge Neural TTS (NeerjaExpressive / Prabhat / Swara / Madhur)
 *     2. No Web Speech fallback. Product voice must not depend on browser or OS voices.
 */
/**
 * Returns `true` when synthesis was dispatched AND playback started.
 * Returns `false` when the product voice is unavailable (caller should show
 * a UI hint — Settings test-voice toast surfaces the reason from /voice/status).
 */
export async function smartSpeak(text: string, opts: TTSOptions = {}): Promise<boolean> {
  stopSpeech();
  const sid = _session;
  const activeOpts: TTSOptions = { ...opts, _sessionId: sid };

  let emotionTag = "";
  let cleanText = text;
  const emotionMatch = text.match(/\[EMOTION:\s*(warm|cheerful|empathetic|serious|urgent)\]/i);
  if (emotionMatch) {
    emotionTag = emotionMatch[0] + " ";
    cleanText = text.replace(emotionMatch[0], "").trim();
  }

  const chunks: string[] = [];
  if (cleanText.length > 200) {
    const sentences = cleanText.match(/[^.!?\n]+[.!?\n]+|\s+[^.!?\n]+$/g) || [cleanText];
    let currentChunk = "";
    for (const s of sentences) {
      if ((currentChunk + s).length > 200 && currentChunk) {
        chunks.push(emotionTag + currentChunk.trim());
        currentChunk = s;
      } else {
        currentChunk += " " + s;
      }
    }
    if (currentChunk.trim()) chunks.push(emotionTag + currentChunk.trim());
  } else {
    chunks.push(text);
  }

  if (chunks.length === 0) return false;

  let allOk = true;
  let nextBlobPromise = _fetchAudioBlob(chunks[0]!, activeOpts);

  for (let i = 0; i < chunks.length; i++) {
    const blob = await nextBlobPromise;
    if (!blob || !_isCurrent(sid)) {
      allOk = false;
      break;
    }

    const isLast = i === chunks.length - 1;
    if (!isLast) {
      nextBlobPromise = _fetchAudioBlob(chunks[i + 1]!, activeOpts);
    }

    const ok = await _playBlob(blob, { 
      ...activeOpts, 
      onStart: i === 0 ? activeOpts.onStart : undefined,
      onEnd: isLast ? activeOpts.onEnd : undefined 
    });
    if (!ok) {
      allOk = false;
      break;
    }
  }

  if (allOk) return true;

  if (_isCurrent(sid)) {
    window.dispatchEvent(new CustomEvent("aether:speech-error", {
      detail: { reason: "product-voice-unavailable" },
    }));
    opts.onEnd?.();
  }
  return false;
}

/**
 * Compatibility alias — forwards to smartSpeak.
 * Used by older call-sites that referenced synthesizeToSpeech directly.
 */
export async function synthesizeToSpeech(text: string, opts: TTSOptions = {}): Promise<boolean> {
  return smartSpeak(text, opts);
}

// ─── SSML helper (kept for components that use it) ───────────────────────────

export function textToSSML(
  text: string,
  opts: { speakingRate?: number; pitch?: number } = {}
): string {
  const rate  = `${Math.round((opts.speakingRate ?? 0.92) * 100)}%`;
  const pitch = opts.pitch ?? 0;
  const ps    = `${pitch >= 0 ? "+" : ""}${pitch}st`;
  const safe  = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<speak><prosody rate="${rate}" pitch="${ps}">${safe}</prosody></speak>`;
}

// ─── Status / preset helpers ─────────────────────────────────────────────────

export async function checkTTSAvailability(): Promise<boolean> {
  try {
    const r = await fetch(`${getApiBase()}/api/v1/braincore/voice/status`, {
      signal: AbortSignal.timeout(5000),
    });
    const d = (await r.json()) as { tts_enabled?: boolean };
    return d.tts_enabled === true;
  } catch { return false; }
}

export interface VoiceStatus {
  tts_enabled: boolean;
  primary_engine: "piper" | "edge-tts" | "none";
  piper_available: boolean;
  edge_available: boolean;
  install?: {
    phase: "idle" | "installing" | "ready" | "disabled" | "error";
    step?: string;
    voices_ready: number;
    voices_total: number;
    binary_ready: boolean;
    error?: string;
  };
}

/** Single source of truth for "why is voice (un)available?" in the UI. */
export async function getVoiceStatus(): Promise<VoiceStatus | null> {
  try {
    const r = await fetch(`${getApiBase()}/api/v1/braincore/voice/status`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    return await r.json() as VoiceStatus;
  } catch { return null; }
}

/** Render-friendly one-line reason for the UI. */
export function describeVoiceUnavailable(s: VoiceStatus | null): string {
  if (!s) return "Voice server unreachable. Is aether-server running?";
  const inst = s.install;
  if (inst?.phase === "installing") {
    return `Installing voice engine… ${inst.voices_ready}/${inst.voices_total} voices ready${inst.step ? ` · ${inst.step}` : ""}`;
  }
  if (inst?.phase === "disabled" && inst.error) return inst.error;
  if (s.primary_engine === "none") return "No voice engine available. Install Piper or enable network for Edge TTS.";
  return "Voice synthesis failed — check the aether-server log.";
}

export async function getVoicePresets(): Promise<Array<{ id: string; name: string; description: string }>> {
  // Single source of truth: voice-config.ts. We do NOT round-trip via server
  // for the preset list — that lets settings load instantly and keeps the
  // catalogue immune to backend changes.
  return VOICE_PROFILES.map((p) => ({
    id: p.id,
    name: p.label,
    description: p.description,
  }));
}
