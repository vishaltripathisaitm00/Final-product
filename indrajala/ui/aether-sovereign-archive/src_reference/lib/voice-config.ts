/**
 * INDRAJĀLA · AETHER — Locked Voice Configuration
 *
 * Single source of truth for every voice + prosody setting. Both frontend
 * (tts.ts) and the server-side bridge import from here. The exported object
 * is `Object.freeze`d AND uses `as const`, so any attempt to mutate it at
 * runtime is a no-op (and a TypeScript error) — voice quality cannot be
 * accidentally regressed by future UI/settings changes.
 *
 * If a voice ever needs to change, change it HERE and only here.
 *
 * Tuning principles:
 *   • Speaking rate slightly below 1.0 → calmer, more deliberate (Siri-ish)
 *   • Female voices: rate 0.94, pitch 0
 *   • Male voices:   rate 0.88, pitch -3 → warmer chest resonance
 *   • SSML pauses between sentences (250 ms) + paragraph breaks (550 ms)
 *     give the "breathing" that Siri / Gemini have over flat TTS
 *   • US users get en-US-AriaNeural (female) / en-US-AndrewMultilingualNeural
 *     (male) — both are the highest-rated Edge voices for natural cadence
 */

export type VoiceLocale = "en-IN" | "hi-IN" | "en-US";
export type VoiceGender = "female" | "male";

export interface VoiceProfile {
  /** Stable internal ID — what the UI / settings store references. */
  readonly id: string;
  /** Human-readable label for the settings dropdown. */
  readonly label: string;
  /** One-line description used in the dropdown subtitle. */
  readonly description: string;
  readonly locale: VoiceLocale;
  readonly gender: VoiceGender;
  /**
   * Piper ONNX model basename (without `.onnx`). The local-first engine looks
   * up `${piperVoice}.onnx` inside `PIPER_MODELS_DIR`. This is the product's
   * **canonical voice** — fully offline, no external network call.
   */
  readonly piperVoice: string;
  /** Microsoft Edge Neural TTS voice — used only as online fallback. */
  readonly edgeVoice: string;
  /** Speaking rate in 0–2 scale (1 = normal). Will be re-projected per engine. */
  readonly speakingRate: number;
  /** Pitch adjustment in semitones (-20 … +20). Edge-only; Piper voices are
   *  pre-trained on a specific speaker so pitch is intrinsic. */
  readonly pitch: number;
  /** Whether this profile speaks Hinglish well out of the box. */
  readonly hinglishCapable: boolean;
}

/* ── Canonical voice catalogue ───────────────────────────────────────────── */

const _PROFILES = [
  // ▸ Indian English  (Piper has no native en-IN voice; en_GB female with
  //                    softer cadence is the closest match for Indian English
  //                    listeners and reads Hinglish acceptably.)
  {
    id: "ananya-in-en",
    label: "Ananya · Indian English",
    description: "Warm, expressive — INDRAJĀLA default for India",
    locale: "en-IN",
    gender: "female",
    piperVoice: "en_GB-jenny_dioco-medium",
    edgeVoice: "en-IN-NeerjaExpressiveNeural",
    speakingRate: 0.94,
    pitch: 0,
    hinglishCapable: true,
  },
  {
    id: "aarav-in-en",
    label: "Aarav · Indian English",
    description: "Calm, confident — INDRAJĀLA male default for India",
    locale: "en-IN",
    gender: "male",
    piperVoice: "en_GB-alan-low",
    edgeVoice: "en-IN-PrabhatNeural",
    speakingRate: 0.88,
    pitch: -3,
    hinglishCapable: true,
  },

  // ▸ Hindi  (native Piper voices)
  {
    id: "swara-in-hi",
    label: "Swara · Hindi",
    description: "Fluent, expressive Hindi female",
    locale: "hi-IN",
    gender: "female",
    piperVoice: "hi_IN-priyamvada-medium",
    edgeVoice: "hi-IN-SwaraNeural",
    speakingRate: 0.92,
    pitch: 0,
    hinglishCapable: true,
  },
  {
    id: "madhur-in-hi",
    label: "Madhur · Hindi",
    description: "Smooth, deep Hindi male",
    locale: "hi-IN",
    gender: "male",
    piperVoice: "hi_IN-pratham-medium",
    edgeVoice: "hi-IN-MadhurNeural",
    speakingRate: 0.88,
    pitch: -3,
    hinglishCapable: true,
  },

  // ▸ US English  (Piper-native speakers, very high naturalness)
  {
    id: "aria-us-en",
    label: "Aria · US English",
    description: "Friendly, natural — INDRAJĀLA default for US",
    locale: "en-US",
    gender: "female",
    piperVoice: "en_US-amy-medium",
    edgeVoice: "en-US-AriaNeural",
    speakingRate: 0.95,
    pitch: 0,
    hinglishCapable: false,
  },
  {
    id: "andrew-us-en",
    label: "Andrew · US English",
    description: "Calm, multilingual — INDRAJĀLA male default for US",
    locale: "en-US",
    gender: "male",
    piperVoice: "en_US-ryan-high",
    edgeVoice: "en-US-AndrewMultilingualNeural",
    speakingRate: 0.92,
    pitch: -2,
    hinglishCapable: true,
  },
] as const;

/** Frozen, read-only catalogue — cannot be mutated at runtime. */
export const VOICE_PROFILES: readonly VoiceProfile[] = Object.freeze(
  _PROFILES.map((p) => Object.freeze({ ...p })),
);

/** Lookup index: id → profile. O(1). */
const _BY_ID: ReadonlyMap<string, VoiceProfile> = new Map(
  VOICE_PROFILES.map((p) => [p.id, p] as const),
);

/** Lookup index: edge voice name → profile (for reverse mapping). */
const _BY_EDGE: ReadonlyMap<string, VoiceProfile> = new Map(
  VOICE_PROFILES.map((p) => [p.edgeVoice, p] as const),
);

/** Legacy aliases — every old preset name still resolves cleanly. */
const _LEGACY_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  // Chirp / Journey / Neural2 → frozen profile ids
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

/** Resolve any preset id (legacy or new) → canonical profile. */
export function resolveVoiceProfile(presetOrId: string): VoiceProfile {
  const direct = _BY_ID.get(presetOrId);
  if (direct) return direct;
  const aliased = _LEGACY_ALIASES[presetOrId];
  if (aliased) {
    const p = _BY_ID.get(aliased);
    if (p) return p;
  }
  const byEdge = _BY_EDGE.get(presetOrId);
  if (byEdge) return byEdge;
  return _BY_ID.get("ananya-in-en")!; // safe default
}

/* ── Prosody constants (locked) ──────────────────────────────────────────── */

export const PROSODY = Object.freeze({
  /** Pause between sentences inside a paragraph. */
  sentenceBreakMs: 250,
  /** Pause between paragraphs / list items. */
  paragraphBreakMs: 550,
  /** Pause around questions to feel "thoughtful". */
  questionBreakMs: 320,
  /** Audio sample rate (Hz). 24 kHz keeps phoneme detail crisp. */
  sampleRateHz: 24_000,
  /** Maximum text length per synthesis request. */
  maxTextLen: 5_000,
});

/* ── Spoken-text shaping ─────────────────────────────────────────────────── */

const SOFT_PAUSE_WORDS =
  /\b(because|although|though|but|so|which|that means|in fact|for example|basically|actually|honestly)\b/gi;

function _insertBreathComma(sentence: string): string {
  if (sentence.length < 92 || /[,;:]/.test(sentence)) return sentence;
  const words = sentence.trim().split(/\s+/);
  if (words.length < 15) return sentence;
  const target = Math.min(words.length - 5, Math.max(7, Math.round(words.length * 0.48)));
  words[target] = `${words[target]},`;
  return words.join(" ");
}

/**
 * Convert UI/LLM text into something a neural voice can speak naturally.
 * This is intentionally conservative: it strips markup, keeps meaning intact,
 * and adds punctuation only where speech engines need breathing room.
 */
export function shapeTextForSpeech(text: string): string {
  const paragraphToken = " AETHER_LONG_PAUSE ";
  let spoken = text
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, paragraphToken)
    .replace(/\n/g, ". ")
    .replace(/```[\s\S]*?```/g, "I have a code block ready on screen.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=\S)/g, "$1 ")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!spoken) return spoken;

  spoken = spoken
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
    .replace(SOFT_PAUSE_WORDS, ", $1");

  spoken = spoken.replace(/([^.!?\n]{92,})([.!?]|$)/g, (_match, body, end) => {
    return `${_insertBreathComma(body)}${end}`;
  });

  return spoken
    .replace(/,\s*,+/g, ",")
    .replace(/\s+/g, " ")
    .replace(new RegExp(paragraphToken.trim(), "g"), "\n\n")
    .replace(/\s*\n\n\s*/g, "\n\n")
    .trim();
}

/* ── Hinglish detection ──────────────────────────────────────────────────── */

/**
 * Roman-script Hindi keywords we want to detect (lower-cased, no diacritics).
 * If 2+ of these appear, treat the input as Hinglish even without Devanagari.
 * Kept tight on purpose — false positives ("kar", "ho", "se") would mis-route
 * pure English sentences to a Hindi voice.
 */
const HINGLISH_TOKENS: readonly string[] = Object.freeze([
  "kya", "hai", "hain", "kaise", "kaisa", "kaisi", "nahi", "nahin", "haan",
  "kyun", "kyon", "kaha", "kahan", "kab", "kuch", "kuchh", "abhi", "thoda",
  "bahut", "bohot", "accha", "achha", "theek", "thik", "namaste", "namaskar",
  "bhai", "didi", "dost", "yaar", "matlab", "samajh", "samjha", "samjhe",
  "chalo", "karo", "karein", "karenge", "kiya", "ho gaya", "hoga", "hogi",
  "mera", "meri", "mere", "tera", "teri", "tere", "tumhara", "aapka", "aap",
  "tum", "main", "mujhe", "mujhko", "tujhe", "humein", "hamein", "unhone",
  "raha", "rahi", "rahe", "diya", "diye", "liya", "lo", "le", "de",
  "haal", "kasam", "shukriya", "dhanyavaad", "alvida",
]);

/** Returns true if `text` reads as Hinglish (Devanagari OR enough roman cues). */
export function isHinglish(text: string): boolean {
  if (/[ऀ-ॿ]/.test(text)) return true;
  const lower = text.toLowerCase();
  let hits = 0;
  for (const tok of HINGLISH_TOKENS) {
    // word-boundary match; cheap because tokens are short
    const re = new RegExp(`\\b${tok}\\b`);
    if (re.test(lower)) {
      hits++;
      if (hits >= 2) return true;
    }
  }
  return false;
}

/* ── SSML composition ────────────────────────────────────────────────────── */

/**
 * Wrap raw text into SSML with natural prosody markers:
 *   • sentence-end → <break>
 *   • question marks get a small "thoughtful" pre-pause
 *   • paragraph breaks (double newline) → larger break
 *   • inline backticks (`code`) → reduced emphasis
 *
 * Designed to be safe with edge-tts (which accepts SSML when the input
 * starts with `<speak>`). Falls through to plain text by NOT calling this
 * if the caller wants raw output.
 */
export function composeSSML(
  text: string,
  profile: VoiceProfile,
  overrides?: { rate?: number; pitch?: number },
): string {
  const rate = Math.round(((overrides?.rate ?? profile.speakingRate) * 100));
  const pitchSt = overrides?.pitch ?? profile.pitch;
  const pitch = `${pitchSt >= 0 ? "+" : ""}${pitchSt}st`;

  const escaped = shapeTextForSpeech(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  // Insert breaks for natural cadence.
  const withSentencePauses = escaped
    .replace(/([.!])\s+/g, `$1<break time="${PROSODY.sentenceBreakMs}ms"/> `)
    .replace(/(\?)\s+/g, `$1<break time="${PROSODY.questionBreakMs}ms"/> `)
    .replace(/\n{2,}/g, ` <break time="${PROSODY.paragraphBreakMs}ms"/> `)
    .replace(/\n/g, ` <break time="${PROSODY.sentenceBreakMs}ms"/> `);

  return `<speak version="1.0" xml:lang="${profile.locale}">` +
         `<prosody rate="${rate}%" pitch="${pitch}">` +
         withSentencePauses +
         `</prosody></speak>`;
}

/* ── Default selectors ───────────────────────────────────────────────────── */

export const DEFAULT_PROFILES = Object.freeze({
  india_female: _BY_ID.get("ananya-in-en")!,
  india_male:   _BY_ID.get("aarav-in-en")!,
  hindi_female: _BY_ID.get("swara-in-hi")!,
  hindi_male:   _BY_ID.get("madhur-in-hi")!,
  us_female:    _BY_ID.get("aria-us-en")!,
  us_male:      _BY_ID.get("andrew-us-en")!,
});

/**
 * Region-aware default selector — accepts any explicit user preset id, falls
 * back to the right region's natural voice when no preset is provided.
 */
export function defaultProfileForRegion(
  region: "IN" | "US" | "auto",
  gender: VoiceGender = "female",
): VoiceProfile {
  const map = {
    IN: gender === "male" ? DEFAULT_PROFILES.india_male : DEFAULT_PROFILES.india_female,
    US: gender === "male" ? DEFAULT_PROFILES.us_male    : DEFAULT_PROFILES.us_female,
  };
  if (region === "IN" || region === "US") return map[region];
  // auto-detect via browser locale; fallback to IN (this is INDRAJĀLA, after all)
  if (typeof navigator !== "undefined") {
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || "").toLowerCase();
    if (tz.startsWith("america/") || (navigator.language || "").toLowerCase().startsWith("en-us")) {
      return map.US;
    }
  }
  return map.IN;
}
