"""
Google Cloud Text-to-Speech Integration for INDRAJĀLA Voice Agent.
Provides calm, clear, and crisp voice synthesis using WaveNet voices.
"""

import asyncio
import base64
import io
import logging
from typing import Optional, Dict, Any
from enum import Enum

import httpx
import edge_tts
from pydantic import BaseModel, Field

try:
    from google.cloud import texttospeech
    GOOGLE_TTS_AVAILABLE = True
except ImportError:
    GOOGLE_TTS_AVAILABLE = False

logger = logging.getLogger("braincore.tts")


class VoicePreset(str, Enum):
    """
    LOCKED voice catalogue. Mirrors `ui/aether/src/lib/voice-config.ts`.

    Six canonical voices: 2 Indian English + 2 Hindi + 2 US English.
    Legacy Chirp/Journey/Neural2 names remain for backward compat and resolve
    to a canonical profile at synthesis time.
    """

    # Canonical (locked) profile ids — single source of truth.
    ANANYA_IN_EN = "ananya-in-en"   # Indian English · female · Neerja Expressive
    AARAV_IN_EN  = "aarav-in-en"    # Indian English · male   · Prabhat
    SWARA_IN_HI  = "swara-in-hi"    # Hindi          · female · Swara
    MADHUR_IN_HI = "madhur-in-hi"   # Hindi          · male   · Madhur
    ARIA_US_EN   = "aria-us-en"     # US English     · female · Aria
    ANDREW_US_EN = "andrew-us-en"   # US English     · male   · Andrew Multilingual

    # Legacy aliases (kept so old clients don't break).
    EN_IN_CHIRP_3_HD_KORE    = "en-IN-Chirp3-HD-Kore"
    EN_IN_CHIRP_3_HD_AOEDE   = "en-IN-Chirp3-HD-Aoede"
    EN_IN_CHIRP_3_HD_PUCK    = "en-IN-Chirp3-HD-Puck"
    EN_IN_CHIRP_3_HD_CHARON  = "en-IN-Chirp3-HD-Charon"
    HI_IN_CHIRP_3_HD_KORE    = "hi-IN-Chirp3-HD-Kore"
    HI_IN_CHIRP_3_HD_AOEDE   = "hi-IN-Chirp3-HD-Aoede"
    HI_IN_CHIRP_3_HD_PUCK    = "hi-IN-Chirp3-HD-Puck"
    HI_IN_CHIRP_3_HD_UMBRIEL = "hi-IN-Chirp3-HD-Umbriel"
    EN_IN_JOURNEY_F  = "en-IN-Journey-F"
    EN_IN_JOURNEY_D  = "en-IN-Journey-D"
    EN_IN_NEURAL_2_A = "en-IN-Neural2-A"
    EN_IN_NEURAL_2_B = "en-IN-Neural2-B"
    EN_IN_NEURAL_2_C = "en-IN-Neural2-C"
    EN_IN_NEURAL_2_D = "en-IN-Neural2-D"
    HI_IN_NEURAL_2_A = "hi-IN-Neural2-A"
    HI_IN_NEURAL_2_B = "hi-IN-Neural2-B"
    HI_IN_NEURAL_2_C = "hi-IN-Neural2-C"
    HI_IN_NEURAL_2_D = "hi-IN-Neural2-D"
    EN_US_NEURAL_2_C = "en-US-Neural2-C"
    EN_US_NEURAL_2_E = "en-US-Neural2-E"
    EN_GB_NEURAL_2_A = "en-GB-Neural2-A"
    EN_GB_NEURAL_2_C = "en-GB-Neural2-C"


# ── Locked profile catalogue (immutable) ─────────────────────────────────────
# Maps canonical id → (edge-tts voice, google cloud voice, locale, gender,
# default speaking_rate, default pitch_semitones).

_PROFILE_CATALOGUE = {
    "ananya-in-en":  ("en-IN-NeerjaExpressiveNeural",   "en-IN-Neural2-A", "en-IN", "female", 0.94,  0.0),
    "aarav-in-en":   ("en-IN-PrabhatNeural",             "en-IN-Neural2-B", "en-IN", "male",   0.88, -3.0),
    "swara-in-hi":   ("hi-IN-SwaraNeural",                "hi-IN-Neural2-A", "hi-IN", "female", 0.92,  0.0),
    "madhur-in-hi":  ("hi-IN-MadhurNeural",               "hi-IN-Neural2-B", "hi-IN", "male",   0.88, -3.0),
    "aria-us-en":    ("en-US-AriaNeural",                 "en-US-Neural2-C", "en-US", "female", 0.95,  0.0),
    "andrew-us-en":  ("en-US-AndrewMultilingualNeural",   "en-US-Neural2-E", "en-US", "male",   0.92, -2.0),
}

_LEGACY_TO_PROFILE = {
    "en-IN-Chirp3-HD-Kore":    "ananya-in-en",
    "en-IN-Chirp3-HD-Aoede":   "ananya-in-en",
    "en-IN-Chirp3-HD-Puck":    "aarav-in-en",
    "en-IN-Chirp3-HD-Charon":  "aarav-in-en",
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
}

_HINGLISH_TOKENS = frozenset({
    "kya", "hai", "hain", "kaise", "kaisa", "kaisi", "nahi", "nahin", "haan",
    "kyun", "kyon", "kahan", "kab", "kuch", "kuchh", "abhi", "thoda",
    "bahut", "bohot", "accha", "achha", "theek", "thik", "namaste", "namaskar",
    "bhai", "didi", "dost", "yaar", "matlab", "samajh", "chalo", "karo",
    "kiya", "hoga", "hogi", "mera", "meri", "tera", "teri", "tumhara", "aapka",
    "tum", "main", "mujhe", "tujhe", "humein", "hamein", "raha", "rahi", "rahe",
    "diya", "liya", "haal", "shukriya", "dhanyavaad", "alvida",
})


def resolve_profile_id(preset_value: str) -> str:
    """Canonical id for any preset string (legacy or new)."""
    if preset_value in _PROFILE_CATALOGUE:
        return preset_value
    return _LEGACY_TO_PROFILE.get(preset_value, "ananya-in-en")


def _has_hindi_content(text: str) -> bool:
    """True if Devanagari is present OR enough Romanised Hindi tokens (>=2)."""
    import re as _re
    if _re.search(r"[ऀ-ॿ]", text):
        return True
    lower = text.lower()
    hits = 0
    for tok in _HINGLISH_TOKENS:
        if _re.search(rf"\b{tok}\b", lower):
            hits += 1
            if hits >= 2:
                return True
    return False


def _insert_breath_comma(sentence: str) -> str:
    """Add one mid-sentence comma when a long line has no natural pause."""
    import re as _re
    if len(sentence) < 92 or _re.search(r"[,;:]", sentence):
        return sentence
    words = sentence.strip().split()
    if len(words) < 15:
        return sentence
    target = min(len(words) - 5, max(7, round(len(words) * 0.48)))
    words[target] = f"{words[target]},"
    return " ".join(words)


def shape_text_for_speech(text: str) -> str:
    """Make UI/LLM text speakable without changing the user-visible answer."""
    import re as _re
    paragraph_token = " AETHER_LONG_PAUSE "
    spoken = text.strip()
    if not spoken:
        return spoken
    spoken = spoken.replace("\r\n", "\n")
    spoken = _re.sub(r"\n{2,}", paragraph_token, spoken)
    spoken = spoken.replace("\n", ". ")
    spoken = _re.sub(r"```[\s\S]*?```", "I have a code block ready on screen.", spoken)
    spoken = _re.sub(r"`([^`]+)`", r"\1", spoken)
    spoken = _re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", spoken)
    spoken = _re.sub(r"^#{1,6}\s+", "", spoken, flags=_re.MULTILINE)
    spoken = _re.sub(r"^\s*[-*+]\s+", "", spoken, flags=_re.MULTILINE)
    spoken = _re.sub(r"^\s*\d+[.)]\s+", "", spoken, flags=_re.MULTILINE)
    spoken = _re.sub(r"\bAI\b", "A I", spoken)
    spoken = _re.sub(r"\bAPI\b", "A P I", spoken)
    spoken = _re.sub(r"\bUI\b", "U I", spoken)
    spoken = _re.sub(r"\bTTS\b", "T T S", spoken)
    spoken = _re.sub(r"\bSSML\b", "S S M L", spoken)
    spoken = _re.sub(r"\bURL\b", "U R L", spoken)
    spoken = _re.sub(r"\bID\b", "I D", spoken)
    spoken = _re.sub(r"\bOK\b", "okay", spoken)
    spoken = _re.sub(r"\be\.g\.", "for example", spoken, flags=_re.IGNORECASE)
    spoken = _re.sub(r"\bi\.e\.", "that is", spoken, flags=_re.IGNORECASE)
    spoken = _re.sub(r"([a-z])/([a-z])", r"\1 or \2", spoken, flags=_re.IGNORECASE)
    spoken = _re.sub(
        r"\b(because|although|though|but|so|which|that means|in fact|for example|basically|actually|honestly)\b",
        r", \1",
        spoken,
        flags=_re.IGNORECASE,
    )
    spoken = _re.sub(r"\s+([,.;:!?])", r"\1", spoken)
    spoken = _re.sub(r"([,;:])(?=\S)", r"\1 ", spoken)
    spoken = _re.sub(r"\s+", " ", spoken)
    spoken = _re.sub(
        r"([^.!?]{92,})([.!?]|$)",
        lambda m: f"{_insert_breath_comma(m.group(1))}{m.group(2)}",
        spoken,
    )
    spoken = _re.sub(r",\s*,+", ",", spoken)
    spoken = _re.sub(r"\s+", " ", spoken)
    spoken = spoken.replace(paragraph_token.strip(), "\n\n")
    spoken = _re.sub(r"\s*\n\n\s*", "\n\n", spoken)
    return spoken.strip()


def auto_route_profile(preset_value: str, text: str) -> str:
    """If text reads as Hinglish but preset is English, switch to Hindi voice
    (preserving requested gender)."""
    pid = resolve_profile_id(preset_value)
    if _has_hindi_content(text):
        _, _, locale, gender, _, _ = _PROFILE_CATALOGUE[pid]
        if locale != "hi-IN":
            return "madhur-in-hi" if gender == "male" else "swara-in-hi"
    return pid


def _wrap_ssml(text: str, rate: float, pitch_semitones: float, locale: str) -> str:
    """Wrap text in SSML for Google Cloud TTS with natural breath pauses."""
    import re as _re
    safe = (shape_text_for_speech(text)
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace('"', "&quot;"))
    safe = _re.sub(r"([.!])\s+", r'\1<break time="250ms"/> ', safe)
    safe = _re.sub(r"(\?)\s+", r'\1<break time="320ms"/> ', safe)
    safe = _re.sub(r"\n{2,}", ' <break time="550ms"/> ', safe)
    safe = safe.replace("\n", ' <break time="250ms"/> ')
    rate_pct = f"{int(round(rate * 100))}%"
    pitch_st = f"{pitch_semitones:+.1f}st"
    return (
        f'<speak version="1.0" xml:lang="{locale}">'
        f'<prosody rate="{rate_pct}" pitch="{pitch_st}">{safe}</prosody>'
        f'</speak>'
    )


class AudioEncoding(str, Enum):
    """Supported audio encoding formats."""
    MP3 = "MP3"
    LINEAR_16 = "LINEAR16"
    OGG_OPUS = "OGG_OPUS"
    MULAW = "MULAW"


class TTSRequest(BaseModel):
    """Text-to-Speech synthesis request."""
    text: str = Field(..., min_length=1, max_length=5000)
    voice_preset: VoicePreset = Field(
        default=VoicePreset.EN_IN_CHIRP_3_HD_KORE,
        description="Voice preset for synthesis"
    )
    language: str = Field(default="en-IN", description="Language code")
    speaking_rate: float = Field(
        default=0.9,
        ge=0.25,
        le=4.0,
        description="Speaking rate (0.25 - 4.0, default 0.9 for calm)"
    )
    pitch: float = Field(
        default=0.0,
        ge=-20.0,
        le=20.0,
        description="Pitch adjustment in semitones"
    )
    audio_encoding: AudioEncoding = Field(
        default=AudioEncoding.MP3,
        description="Output audio format"
    )


class TTSResponse(BaseModel):
    """Text-to-Speech synthesis response."""
    audio_content: str = Field(..., description="Base64-encoded audio content")
    audio_encoding: str
    sample_rate_hz: int
    duration_seconds: Optional[float] = None
    voice_used: str


class GoogleTTSEngine:
    """Google Cloud Text-to-Speech engine wrapper."""
    
    def __init__(self, google_cloud_key_path: Optional[str] = None):
        """
        Initialize Google TTS engine.
        
        Args:
            google_cloud_key_path: Path to Google Cloud service account JSON key.
                                   If None, uses GOOGLE_APPLICATION_CREDENTIALS env var.
        """
        self.client = None
        self.google_cloud_key_path = google_cloud_key_path
        self._initialize_client()
    
    def _initialize_client(self):
        """Initialize Google Cloud TTS client."""
        if not GOOGLE_TTS_AVAILABLE:
            logger.warning("google-cloud-texttospeech not installed. TTS disabled.")
            return
        
        try:
            self.client = texttospeech.TextToSpeechClient()
            logger.info("Google Cloud TTS client initialized successfully")
        except Exception as e:
            # Non-fatal: without GCP credentials we fall back to the Edge TTS
            # engine. Log at WARNING so a clean boot has no ERROR-level noise.
            logger.warning("Google Cloud TTS unavailable (%s) — using the Edge TTS fallback engine.", e)
            self.client = None
    
    async def synthesize(self, request: TTSRequest) -> TTSResponse:
        """
        Synthesize speech from text using Google Cloud TTS.

        Routes through the locked voice catalogue + SSML wrapper so output is
        Siri / Gemini-grade prosody with stable voice selection regardless of
        which preset alias the caller used.
        """
        if self.client is None:
            raise RuntimeError("Google Cloud TTS client not initialized")

        # Route via locked catalogue (auto-detects Hinglish).
        profile_id = auto_route_profile(request.voice_preset.value, request.text)
        _, gcloud_voice, locale, gender, default_rate, default_pitch = _PROFILE_CATALOGUE[profile_id]
        voice_name = gcloud_voice
        language_code = locale

        # Final speaking_rate / pitch: caller override → profile default.
        effective_rate  = request.speaking_rate if request.speaking_rate != 0.9 else default_rate
        effective_pitch = request.pitch if request.pitch != 0.0 else default_pitch

        # Build voice configuration
        voice = texttospeech.VoiceSelectionParams(
            language_code=language_code,
            name=voice_name,
            ssml_gender=texttospeech.SsmlVoiceGender.FEMALE if gender == "female" else texttospeech.SsmlVoiceGender.MALE,
        )
        
        # Build audio configuration for crisp, clear sound
        audio_config = texttospeech.AudioConfig(
            audio_encoding=texttospeech.AudioEncoding[request.audio_encoding.value],
            pitch=effective_pitch,
            speaking_rate=effective_rate,
            sample_rate_hertz=24000,  # High quality sample rate
            effects_profile_id=[
                "headphone-class-device"  # Optimised for clarity on headphones / laptop speakers
            ],
        )

        # Build SSML payload so prosody (sentence pauses, paragraph breaks) is
        # explicit — Google Cloud TTS honours <break>/<prosody> faithfully.
        ssml_text = _wrap_ssml(request.text, effective_rate, effective_pitch, locale)

        loop = asyncio.get_event_loop()
        response = await loop.run_in_executor(
            None,
            self._synthesize_blocking_ssml,
            ssml_text,
            voice,
            audio_config,
            voice_name,
            len(request.text.split()),
        )
        return response
    
    def _synthesize_blocking_ssml(
        self,
        ssml: str,
        voice: "texttospeech.VoiceSelectionParams",
        audio_config: "texttospeech.AudioConfig",
        voice_name: str,
        word_count: int,
    ) -> TTSResponse:
        """SSML synthesis path (preferred — honours <break>/<prosody>)."""
        synthesis_input = texttospeech.SynthesisInput(ssml=ssml)
        response = self.client.synthesize_speech(
            input=synthesis_input,
            voice=voice,
            audio_config=audio_config,
        )
        audio_b64 = base64.b64encode(response.audio_content).decode("utf-8")
        return TTSResponse(
            audio_content=audio_b64,
            audio_encoding=audio_config.audio_encoding.name,
            sample_rate_hz=audio_config.sample_rate_hertz or 24000,
            duration_seconds=word_count * 0.5,
            voice_used=voice_name,
        )

    def _synthesize_blocking(
        self,
        text: str,
        voice: texttospeech.VoiceSelectionParams,
        audio_config: texttospeech.AudioConfig,
        voice_name: str
    ) -> TTSResponse:
        """
        Blocking TTS synthesis (runs in thread pool).
        
        Args:
            text: Text to synthesize
            voice: Voice configuration
            audio_config: Audio configuration
            voice_name: Voice name for response
            
        Returns:
            TTSResponse with audio content
        """
        # Create synthesis input
        synthesis_input = texttospeech.SynthesisInput(text=text)
        
        # Call Google Cloud TTS API
        response = self.client.synthesize_speech(
            input=synthesis_input,
            voice=voice,
            audio_config=audio_config,
        )
        
        # Encode audio to base64
        audio_b64 = base64.b64encode(response.audio_content).decode('utf-8')
        
        # Calculate duration (rough estimate)
        duration_seconds = len(text.split()) * 0.5  # ~2 words per second
        
        return TTSResponse(
            audio_content=audio_b64,
            audio_encoding=audio_config.audio_encoding.name,
            sample_rate_hz=audio_config.sample_rate_hertz or 24000,
            duration_seconds=duration_seconds,
            voice_used=voice_name
        )


class SimpleTTSFallback:
    """Fallback TTS using free APIs (no Google Cloud key required)."""
    
    async def synthesize(self, request: TTSRequest) -> TTSResponse:
        """
        Fallback TTS using a free API.
        Returns silence if no suitable fallback available.
        """
        logger.warning(f"Using fallback TTS for: {request.text[:50]}...")
        
        # Resolve via locked catalogue (auto-routes Hinglish to Hindi voice).
        profile_id = auto_route_profile(request.voice_preset.value, request.text)
        edge_voice, _gcloud, _locale, _gender, default_rate, default_pitch = _PROFILE_CATALOGUE[profile_id]
        target_voice = edge_voice
        spoken_text = shape_text_for_speech(request.text)

        # Apply profile defaults if caller used the legacy sentinel values.
        effective_rate = request.speaking_rate if request.speaking_rate != 0.9 else default_rate
        effective_pitch = request.pitch if request.pitch != 0.0 else default_pitch
        rate_pct = f"{int(round((effective_rate - 1.0) * 100)):+d}%"
        pitch_hz = f"{int(round(effective_pitch * 5)):+d}Hz"
        
        try:
            communicate = edge_tts.Communicate(
                spoken_text,
                target_voice,
                rate=rate_pct,
                pitch=pitch_hz,
            )

            audio_data = b""
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    audio_data += chunk["data"]
            
            if not audio_data:
                raise Exception("Empty audio stream from Edge TTS")
                
            return TTSResponse(
                audio_content=base64.b64encode(audio_data).decode("utf-8"),
                audio_encoding="MP3",
                sample_rate_hz=24000,
                duration_seconds=None,
                voice_used=target_voice
            )
        except Exception as e:
            logger.error(f"Fallback TTS (Edge TTS) failed: {e}")
            # Return silent MP3
            return TTSResponse(
                audio_content="SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAA//NJZAAAAAAwAAACQABgCQAAAAAfAAAAAAAA",
                audio_encoding="MP3",
                sample_rate_hz=0,
                duration_seconds=0.1,
                voice_used="silent-fallback"
            )


class TTSManager:
    """Manager for TTS operations with fallback support."""
    
    def __init__(self, google_cloud_key_path: Optional[str] = None):
        self.primary_engine = GoogleTTSEngine(google_cloud_key_path)
        self.fallback_engine = SimpleTTSFallback()
    
    async def synthesize(self, request: TTSRequest, use_fallback: bool = True) -> TTSResponse:
        """
        Synthesize speech with fallback support.
        
        Args:
            request: TTS synthesis request
            use_fallback: Use fallback engine if primary fails
            
        Returns:
            TTSResponse with audio content
        """
        try:
            if self.primary_engine.client is not None:
                return await self.primary_engine.synthesize(request)
        except Exception as e:
            logger.error(f"Primary TTS engine failed: {e}")
            if not use_fallback:
                raise
        
        # Fall back to free TTS
        logger.info("Falling back to free TTS service")
        return await self.fallback_engine.synthesize(request)


# Global TTS manager instance
_tts_manager: Optional[TTSManager] = None


def init_tts(google_cloud_key_path: Optional[str] = None) -> TTSManager:
    """Initialize global TTS manager."""
    global _tts_manager
    _tts_manager = TTSManager(google_cloud_key_path)
    return _tts_manager


def get_tts_manager() -> TTSManager:
    """Get global TTS manager instance."""
    global _tts_manager
    if _tts_manager is None:
        _tts_manager = init_tts()
    return _tts_manager


async def synthesize(text: str, voice_preset: VoicePreset = VoicePreset.ANANYA_IN_EN) -> TTSResponse:
    """Convenience coroutine used by pytest smoke tests and lightweight callers."""
    request = TTSRequest(text=text, voice_preset=voice_preset)
    return await get_tts_manager().synthesize(request)
