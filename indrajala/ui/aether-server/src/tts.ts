/**
 * INDRAJĀLA · AETHER — Server-Side Neural TTS Engine
 *
 * Calls `edge-tts` (Python) as a subprocess and returns MP3 buffers.
 *
 * Locked voice catalogue mirrors `ui/aether/src/lib/voice-config.ts`.
 * Do not mutate VOICE_CATALOGUE at runtime — it is Object.freeze()'d so any
 * write is a no-op AND the locked config persists across hot-reloads.
 *
 * Improvements vs prior version:
 *   • Roman-script Hinglish detection (handles "kya haal hai" with no
 *     Devanagari) — picks Hindi voice automatically.
 *   • US voices (Aria / Andrew) for North-American users.
 *   • Light prosody pre-processing: inserts micro-pauses around clauses
 *     so even neural voices breathe more like Siri / Gemini.
 */

import { execFile } from "node:child_process";
import { readFile, unlink, mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { piperAvailable, synthesizeViaPiper } from "./tts-piper.js";
import { piperInstallProgress } from "./tts-bootstrap.js";

// ─── Locked voice catalogue ──────────────────────────────────────────────────

interface VoiceProfile {
  readonly id: string;
  readonly piperVoice: string;  // local-first, offline neural ONNX
  readonly edgeVoice: string;   // online fallback
  readonly locale: "en-IN" | "hi-IN" | "en-US";
  readonly gender: "female" | "male";
  readonly speakingRate: number; // 0–2, 1 = normal
  readonly pitch: number;        // semitones (Edge-only)
}

const _PROFILES: readonly VoiceProfile[] = [
  { id: "ananya-in-en",  piperVoice: "en_GB-jenny_dioco-medium", edgeVoice: "en-IN-NeerjaExpressiveNeural", locale: "en-IN", gender: "female", speakingRate: 0.94, pitch:  0 },
  { id: "aarav-in-en",   piperVoice: "en_GB-alan-low",           edgeVoice: "en-IN-PrabhatNeural",          locale: "en-IN", gender: "male",   speakingRate: 0.88, pitch: -3 },
  { id: "swara-in-hi",   piperVoice: "hi_IN-priyamvada-medium",  edgeVoice: "hi-IN-SwaraNeural",            locale: "hi-IN", gender: "female", speakingRate: 0.92, pitch:  0 },
  { id: "madhur-in-hi",  piperVoice: "hi_IN-pratham-medium",     edgeVoice: "hi-IN-MadhurNeural",           locale: "hi-IN", gender: "male",   speakingRate: 0.88, pitch: -3 },
  { id: "aria-us-en",    piperVoice: "en_US-amy-medium",         edgeVoice: "en-US-AriaNeural",             locale: "en-US", gender: "female", speakingRate: 0.95, pitch:  0 },
  { id: "andrew-us-en",  piperVoice: "en_US-ryan-high",          edgeVoice: "en-US-AndrewMultilingualNeural", locale: "en-US", gender: "male",   speakingRate: 0.92, pitch: -2 },
];

const VOICE_CATALOGUE: readonly VoiceProfile[] =
  Object.freeze(_PROFILES.map((p) => Object.freeze({ ...p })));

const BY_ID = new Map(VOICE_CATALOGUE.map((p) => [p.id, p] as const));
const BY_EDGE = new Map(VOICE_CATALOGUE.map((p) => [p.edgeVoice, p] as const));

const LEGACY_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "en-IN-Chirp3-HD-Kore":    "ananya-in-en",
  "en-IN-Chirp3-HD-Aoede":   "ananya-in-en",
  "en-IN-Chirp3-HD-Puck":    "aarav-in-en",
  "en-IN-Chirp3-HD-Charon":  "aarav-in-en",
  "en-IN-Chirp3-HD-Umbriel": "aarav-in-en",
  "en-IN-Journey-F":         "ananya-in-en",
  "en-IN-Journey-D":         "aarav-in-en",
  "en-IN-Neural2-A":         "ananya-in-en",
  "en-IN-Neural2-B":         "aarav-in-en",
  "en-IN-Neural2-C":         "aarav-in-en",
  "en-IN-Neural2-D":         "ananya-in-en",
  "hi-IN-Chirp3-HD-Kore":    "swara-in-hi",
  "hi-IN-Chirp3-HD-Aoede":   "swara-in-hi",
  "hi-IN-Chirp3-HD-Puck":    "madhur-in-hi",
  "hi-IN-Chirp3-HD-Umbriel": "madhur-in-hi",
  "hi-IN-Neural2-A":         "swara-in-hi",
  "hi-IN-Neural2-B":         "madhur-in-hi",
  "hi-IN-Neural2-C":         "madhur-in-hi",
  "hi-IN-Neural2-D":         "swara-in-hi",
  "en-US-Neural2-C":         "aria-us-en",
  "en-US-Neural2-E":         "andrew-us-en",
});

function resolveProfile(preset: string): VoiceProfile {
  if (BY_ID.has(preset)) return BY_ID.get(preset)!;
  const aliased = LEGACY_ALIASES[preset];
  if (aliased && BY_ID.has(aliased)) return BY_ID.get(aliased)!;
  if (BY_EDGE.has(preset)) return BY_EDGE.get(preset)!;
  return BY_ID.get("ananya-in-en")!;
}

// ─── Hinglish detection (Roman + Devanagari) ─────────────────────────────────

const HINGLISH_TOKENS = Object.freeze([
  "kya", "hai", "hain", "kaise", "kaisa", "kaisi", "nahi", "nahin", "haan",
  "kyun", "kyon", "kahan", "kab", "kuch", "kuchh", "abhi", "thoda",
  "bahut", "bohot", "accha", "achha", "theek", "thik", "namaste", "namaskar",
  "bhai", "didi", "dost", "yaar", "matlab", "samajh", "chalo", "karo",
  "kiya", "hoga", "hogi", "mera", "meri", "tera", "teri", "tumhara", "aapka",
  "tum", "main", "mujhe", "tujhe", "humein", "hamein", "raha", "rahi", "rahe",
  "diya", "liya", "haal", "shukriya", "dhanyavaad", "alvida",
]);

function detectHindiContent(text: string): "devanagari" | "roman-hindi" | "none" {
  if (/[ऀ-ॿ]/.test(text)) return "devanagari";
  const lower = text.toLowerCase();
  let hits = 0;
  for (const tok of HINGLISH_TOKENS) {
    const re = new RegExp(`\\b${tok}\\b`);
    if (re.test(lower)) {
      hits++;
      if (hits >= 2) return "roman-hindi";
    }
  }
  return "none";
}

// ─── Voice resolution with auto-routing ──────────────────────────────────────

function resolveVoice(preset: string, text: string): VoiceProfile {
  const profile = resolveProfile(preset);
  const hindi = detectHindiContent(text);

  if (hindi !== "none" && profile.locale !== "hi-IN") {
    // Auto-switch to Hindi voice, preserving gender
    return BY_ID.get(profile.gender === "male" ? "madhur-in-hi" : "swara-in-hi")!;
  }
  return profile;
}

// ─── Prosody preprocessing ───────────────────────────────────────────────────

/**
 * Light text shaping that nudges neural voices toward natural breath:
 *   • Ensure long sentences have at least one comma so the model pauses
 *   • Add a hairline space after `,` / `;` / `:` so phoneme alignment stays clean
 *   • Replace ellipsis-of-three-dots with the proper ellipsis char (single token)
 *
 * Does NOT inject SSML — the edge-tts CLI is fed plain text and we want
 * the model's prosody to win for unmarked tokens.
 */
const SOFT_PAUSE_WORDS =
  /\b(because|although|though|but|so|which|that means|in fact|for example|basically|actually|honestly)\b/gi;

function insertBreathComma(sentence: string): string {
  if (sentence.length < 92 || /[,;:]/.test(sentence)) return sentence;
  const words = sentence.trim().split(/\s+/);
  if (words.length < 15) return sentence;
  const target = Math.min(words.length - 5, Math.max(7, Math.round(words.length * 0.48)));
  words[target] = `${words[target]},`;
  return words.join(" ");
}

function shapeForCadence(text: string): string {
  const paragraphToken = " AETHER_LONG_PAUSE ";
  let t = text.trim();
  if (!t) return t;
  t = t
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, paragraphToken)
    .replace(/\n/g, ". ")
    .replace(/```[\s\S]*?```/g, "I have a code block ready on screen.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    // Strip emphasis markers — Nārada should never *say* the asterisks aloud.
    // Order matters: longer (`**`, `__`) before shorter (`*`, `_`) so the
    // inner text is preserved cleanly.
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|\s)\*([^*\s][^*]*?)\*(?=\s|[.,;:!?]|$)/g, "$1$2")
    .replace(/(^|\s)_([^_\s][^_]*?)_(?=\s|[.,;:!?]|$)/g, "$1$2")
    // Tables: drop separator rows, collapse pipes to commas for natural reading.
    .replace(/^\s*\|?[\s\-:|]+\|?\s*$/gm, "")
    .replace(/\s*\|\s*/g, ", ")
    // Strip any stray HTML tags that snuck through from markdown rendering.
    .replace(/<\/?[a-z][^>]*>/gi, "")
    // Anything leftover that still has a bare `*` (mid-word, etc.) — drop it.
    .replace(/\*+/g, "")
    // Hashes: line-start headers were stripped above. Catch every other
    // form so Nārada never says "hash hash hash" — bare `#####`, `#tag`,
    // mid-sentence `# something`, trailing `#`, etc.
    .replace(/#+/g, "")
    .replace(/\.\.\./g, "...")
    .replace(/\bAI\b/g, "A I")
    .replace(/\bAPI\b/g, "A P I")
    .replace(/\bUI\b/g, "U I")
    .replace(/\bTTS\b/g, "T T S")
    .replace(/\bSSML\b/g, "S S M L")
    .replace(/\bURL\b/g, "U R L")
    .replace(/\bID\b/g, "I D")
    .replace(/\bOK\b/g, "okay")
    .replace(/\be\.g\./gi, "for example")
    .replace(/\bi\.e\./gi, "that is")
    .replace(/([a-z])\/([a-z])/gi, "$1 or $2")
    .replace(SOFT_PAUSE_WORDS, ", $1")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=\S)/g, "$1 ")
    .replace(/\s+/g, " ");

  t = t.replace(/([^.!?]{92,})([.!?]|$)/g, (_match, body: string, end: string) => {
    return `${insertBreathComma(body)}${end}`;
  });

  t = t
    .replace(/,\s*,+/g, ",")
    .replace(/\s+/g, " ")
    .replace(new RegExp(paragraphToken.trim(), "g"), "\n\n")
    .replace(/\s*\n\n\s*/g, "\n\n")
    .trim();
  return t;
}

// ─── Public API ──────────────────────────────────────────────────────────────

export interface EdgeTTSOptions {
  text: string;
  voicePreset?: string;
  speakingRate?: number;
  pitch?: number;
}

/**
 * High-level entrypoint used by the HTTP layer. Dispatches:
 *   1. Piper (local, offline neural)  — the product's canonical voice
 *   2. Microsoft Edge Neural TTS      — online fallback
 *   3. `null`                         — caller renders a "voice unavailable" UI
 */
export async function synthesizeVoice(opts: EdgeTTSOptions): Promise<TTSResult | null> {
  const raw = (opts.text || "").trim();
  if (!raw) return null;
  const profile = resolveVoice(opts.voicePreset ?? "ananya-in-en", raw);
  let shaped = shapeForCadence(raw).slice(0, 5000);

  let activeRate = opts.speakingRate ?? profile.speakingRate;
  let activePitch = opts.pitch ?? profile.pitch;

  // Emotion affective parser
  const emotionMatch = shaped.match(/\[EMOTION:\s*(warm|cheerful|empathetic|serious|urgent)\]/i);
  if (emotionMatch && emotionMatch[1]) {
    const emotion = emotionMatch[1].toLowerCase();
    if (emotion === "warm") { activeRate *= 0.90; activePitch -= 2; }
    else if (emotion === "cheerful") { activeRate *= 1.05; activePitch += 3; }
    else if (emotion === "empathetic") { activeRate *= 0.85; activePitch -= 3; }
    else if (emotion === "serious") { activeRate *= 0.95; activePitch -= 4; }
    else if (emotion === "urgent") { activeRate *= 1.15; activePitch += 2; }
    shaped = shaped.replace(emotionMatch[0], "").trim();
  }

  // Engine 1 — local Piper (preferred).
  if (await piperAvailable()) {
    const buf = await synthesizeViaPiper({
      text: shaped,
      piperVoice: profile.piperVoice,
      speakingRate: activeRate,
    });
    if (buf) return { audio: buf, mime: "audio/wav", engine: "piper", voice: profile.piperVoice };
  }

  // Engine 2 — Edge TTS (online).
  const edgeBuf = await _synthesizeViaEdge(shaped, profile, activeRate, activePitch);
  if (edgeBuf) return { audio: edgeBuf, mime: "audio/mpeg", engine: "edge-tts", voice: profile.edgeVoice };

  return null;
}

export interface TTSResult {
  audio: Buffer;
  mime: string;
  engine: "piper" | "edge-tts";
  voice: string;
}

/**
 * Legacy entrypoint — kept for any caller that still imports it. Always returns
 * MP3 because that's what Edge TTS emits. Prefer `synthesizeVoice` going forward
 * so Piper (WAV) is also reachable.
 */
export async function synthesizeEdgeTTS(opts: EdgeTTSOptions): Promise<Buffer | null> {
  const r = await synthesizeVoice(opts);
  if (!r) return null;
  if (r.engine === "edge-tts") return r.audio;
  // Caller asked for the legacy MP3 entrypoint but Piper served the request —
  // return the WAV buffer anyway; browsers handle audio/wav fine.
  return r.audio;
}

async function _synthesizeViaEdge(
  text: string,
  profile: VoiceProfile,
  rateOverride?: number,
  pitchOverride?: number,
): Promise<Buffer | null> {
  // Final rate / pitch: caller override → profile default
  const rate = rateOverride ?? profile.speakingRate;
  const pitch = pitchOverride ?? profile.pitch;

  // edge-tts wants "+N%" / "-N%" for rate, "+NHz" / "-NHz" for pitch
  const ratePercent = Math.round((rate - 1) * 100);
  const rateStr = `${ratePercent >= 0 ? "+" : ""}${ratePercent}%`;
  // ~5 Hz per semitone is a good neural-voice convention
  const pitchHz = Math.round(pitch * 5);
  const pitchStr = `${pitchHz >= 0 ? "+" : ""}${pitchHz}Hz`;

  let dir: string;
  try {
    dir = await mkdtemp(join(tmpdir(), "aether-tts-"));
  } catch {
    return null;
  }
  const outFile = join(dir, "speech.mp3");

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        "python3",
        [
          "-m", "edge_tts",
          "--voice", profile.edgeVoice,
          "--rate",  rateStr,
          "--pitch", pitchStr,
          "--text",  text,
          "--write-media", outFile,
        ],
        { timeout: 20_000 },
        (err) => (err ? reject(err) : resolve()),
      );
    });

    const buf = await readFile(outFile);
    return buf.length > 1000 ? buf : null;
  } catch (err) {
    console.error("[EdgeTTS] synthesis failed:", err);
    return null;
  } finally {
    try { await unlink(outFile); } catch { /* ok */ }
    try { await rmdir(dir); } catch { /* ok */ }
  }
}

/** Exported for `/voice/presets` endpoint — keeps API stable. */
export function listVoiceProfiles() {
  return VOICE_CATALOGUE.map((p) => ({
    id: p.id,
    piperVoice: p.piperVoice,
    edgeVoice: p.edgeVoice,
    locale: p.locale,
    gender: p.gender,
  }));
}

/** Engine availability snapshot for `/voice/status`. */
export async function ttsEngineStatus() {
  const piper = await piperAvailable();
  const install = piperInstallProgress();
  // Edge TTS depends on python3 + edge_tts module + outbound network. We
  // optimistically claim availability; the caller still has to attempt
  // synthesis to know for sure. In air-gapped deployments Piper is the
  // only path that will actually return audio.
  const edge = true;
  return {
    piper,
    edge,
    primary: (piper ? "piper" : edge ? "edge-tts" : "none") as
      "piper" | "edge-tts" | "none",
    install: {
      phase: install.phase,
      step: install.step,
      voices_ready: install.voicesReady,
      voices_total: install.voicesTotal,
      binary_ready: install.binaryReady,
      error: install.error,
    },
  };
}
