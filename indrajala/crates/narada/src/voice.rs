use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum VoiceCommand {
    Ask(String),
    Navigate(String),
    StartHealing(String),
    Acknowledge(String),
    Unknown(String),
}

/// WaveNet voice presets optimized for calm, clear, and crisp speech.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Copy, Default)]
pub enum VoicePreset {
    /// Female voice - Indian English Conversational (Gemini-like)
    #[default]
    EnInJourneyF,
    /// Male voice - Indian English Conversational (Gemini-like)
    EnInJourneyD,
    /// Female voice - Indian English (recommended for default)
    EnInNeural2A,
    /// Male voice - Indian English
    EnInNeural2B,
    /// Female voice - Hindi
    HiInNeural2A,
    /// Male voice - Hindi
    HiInNeural2B,
    /// Female voice - calm and clear
    EnUsNeural2C,
    /// Male voice - calm and engaging
    EnUsNeural2E,
    /// Female voice - professional (British English)
    EnGbNeural2A,
    /// Male voice - clear (British English)
    EnGbNeural2C,
    /// Female voice - warm (Australian English)
    EnAuNeural2A,
    /// Male voice - professional (Australian English)
    EnAuNeural2B,
}

impl VoicePreset {
    /// Get the Google Cloud voice name for this preset.
    pub fn google_cloud_name(&self) -> &'static str {
        match self {
            VoicePreset::EnInJourneyF => "en-IN-Journey-F",
            VoicePreset::EnInJourneyD => "en-IN-Journey-D",
            VoicePreset::EnInNeural2A => "en-IN-Neural2-A",
            VoicePreset::EnInNeural2B => "en-IN-Neural2-B",
            VoicePreset::HiInNeural2A => "hi-IN-Neural2-A",
            VoicePreset::HiInNeural2B => "hi-IN-Neural2-B",
            VoicePreset::EnUsNeural2C => "en-US-Neural2-C",
            VoicePreset::EnUsNeural2E => "en-US-Neural2-E",
            VoicePreset::EnGbNeural2A => "en-GB-Neural2-A",
            VoicePreset::EnGbNeural2C => "en-GB-Neural2-C",
            VoicePreset::EnAuNeural2A => "en-AU-Neural2-A",
            VoicePreset::EnAuNeural2B => "en-AU-Neural2-B",
        }
    }

    /// Get the language code for this preset.
    pub fn language_code(&self) -> &'static str {
        match self {
            VoicePreset::EnInJourneyF
            | VoicePreset::EnInJourneyD
            | VoicePreset::EnInNeural2A
            | VoicePreset::EnInNeural2B => "en-IN",
            VoicePreset::HiInNeural2A | VoicePreset::HiInNeural2B => "hi-IN",
            VoicePreset::EnUsNeural2C | VoicePreset::EnUsNeural2E => "en-US",
            VoicePreset::EnGbNeural2A | VoicePreset::EnGbNeural2C => "en-GB",
            VoicePreset::EnAuNeural2A | VoicePreset::EnAuNeural2B => "en-AU",
        }
    }

    /// Get the gender for this preset.
    pub fn gender(&self) -> &'static str {
        match self {
            VoicePreset::EnInJourneyF
            | VoicePreset::EnInNeural2A
            | VoicePreset::HiInNeural2A
            | VoicePreset::EnUsNeural2C
            | VoicePreset::EnGbNeural2A
            | VoicePreset::EnAuNeural2A => "FEMALE",
            VoicePreset::EnInJourneyD
            | VoicePreset::EnInNeural2B
            | VoicePreset::HiInNeural2B
            | VoicePreset::EnUsNeural2E
            | VoicePreset::EnGbNeural2C
            | VoicePreset::EnAuNeural2B => "MALE",
        }
    }

    /// Check if this is the default (recommended) preset.
    pub fn is_default(&self) -> bool {
        *self == VoicePreset::default()
    }
}

/// Audio encoding formats for TTS output.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Copy, Default)]
pub enum AudioEncoding {
    #[default]
    Mp3,
    Linear16,
    OggOpus,
}

impl AudioEncoding {
    /// Get the Google Cloud encoding name.
    pub fn google_cloud_name(&self) -> &'static str {
        match self {
            AudioEncoding::Mp3 => "MP3",
            AudioEncoding::Linear16 => "LINEAR16",
            AudioEncoding::OggOpus => "OGG_OPUS",
        }
    }

    /// Get the MIME type for this encoding.
    pub fn mime_type(&self) -> &'static str {
        match self {
            AudioEncoding::Mp3 => "audio/mpeg",
            AudioEncoding::Linear16 => "audio/wav",
            AudioEncoding::OggOpus => "audio/ogg",
        }
    }
}

/// Request for TTS synthesis.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoiceSynthesisRequest {
    /// Text to synthesize
    pub text: String,
    /// Voice preset to use
    pub voice_preset: VoicePreset,
    /// Speaking rate (0.25 - 4.0, default 0.9 for calm)
    pub speaking_rate: f32,
    /// Pitch adjustment in semitones (-20 to 20)
    pub pitch: f32,
    /// Audio encoding format
    pub audio_encoding: AudioEncoding,
}

impl Default for VoiceSynthesisRequest {
    fn default() -> Self {
        Self {
            text: String::new(),
            voice_preset: VoicePreset::default(),
            speaking_rate: 0.9, // Calm and clear
            pitch: 0.0,         // Neutral
            audio_encoding: AudioEncoding::default(),
        }
    }
}

/// Response from TTS synthesis.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoiceSynthesisResponse {
    /// Base64-encoded audio content
    pub audio_content: String,
    /// Audio encoding used
    pub audio_encoding: String,
    /// Sample rate in Hz
    pub sample_rate_hz: u32,
    /// Estimated duration in seconds
    pub duration_seconds: Option<f32>,
    /// Voice that was used
    pub voice_used: String,
}

pub fn parse_voice_command(transcript: &str) -> VoiceCommand {
    let text = transcript.trim();
    let lower = text.to_ascii_lowercase();
    if lower.starts_with("go to ") || lower.starts_with("open ") {
        return VoiceCommand::Navigate(
            lower
                .trim_start_matches("go to ")
                .trim_start_matches("open ")
                .trim()
                .to_string(),
        );
    }
    if lower.contains("heal") || lower.contains("fix") {
        return VoiceCommand::StartHealing(text.to_string());
    }
    if lower.contains("acknowledge") || lower.contains("ack ") {
        return VoiceCommand::Acknowledge(text.to_string());
    }
    if !text.is_empty() {
        return VoiceCommand::Ask(text.to_string());
    }
    VoiceCommand::Unknown(text.to_string())
}

/// Build a Google Cloud TTS request JSON payload.
pub fn build_google_cloud_tts_payload(req: &VoiceSynthesisRequest) -> serde_json::Value {
    serde_json::json!({
        "input": {
            "text": req.text
        },
        "voice": {
            "languageCode": req.voice_preset.language_code(),
            "name": req.voice_preset.google_cloud_name(),
            "ssmlGender": req.voice_preset.gender()
        },
        "audioConfig": {
            "audioEncoding": req.audio_encoding.google_cloud_name(),
            "pitch": req.pitch,
            "speakingRate": req.speaking_rate,
            "sampleRateHertz": 24000,
            "effectsProfileId": ["telephony-class-application"]
        }
    })
}

/// Estimate duration of synthesized speech in seconds.
pub fn estimate_speech_duration(text: &str) -> f32 {
    // Rough estimate: ~2 words per second for calm speech
    let word_count = text.split_whitespace().count() as f32;
    (word_count / 2.0).max(0.1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_voice_commands() {
        assert_eq!(
            parse_voice_command("ask about etcd"),
            VoiceCommand::Ask("ask about etcd".to_string())
        );
        assert_eq!(
            parse_voice_command("go to dashboard"),
            VoiceCommand::Navigate("dashboard".to_string())
        );
        assert_eq!(
            parse_voice_command("heal the cluster"),
            VoiceCommand::StartHealing("heal the cluster".to_string())
        );
    }

    #[test]
    fn parse_open_prefix_navigates() {
        assert_eq!(
            parse_voice_command("open settings"),
            VoiceCommand::Navigate("settings".to_string())
        );
    }

    #[test]
    fn parse_fix_triggers_healing() {
        assert_eq!(
            parse_voice_command("fix the pod"),
            VoiceCommand::StartHealing("fix the pod".to_string())
        );
    }

    #[test]
    fn parse_acknowledge_triggers_ack() {
        assert_eq!(
            parse_voice_command("acknowledge alert"),
            VoiceCommand::Acknowledge("acknowledge alert".to_string())
        );
    }

    #[test]
    fn parse_ack_prefix_triggers_ack() {
        assert_eq!(
            parse_voice_command("ack alert-123"),
            VoiceCommand::Acknowledge("ack alert-123".to_string())
        );
    }

    #[test]
    fn parse_empty_string_returns_unknown() {
        assert_eq!(
            parse_voice_command("  "),
            VoiceCommand::Unknown("".to_string())
        );
    }

    #[test]
    fn test_voice_preset_defaults() {
        let preset = VoicePreset::default();
        assert!(preset.is_default());
        assert_eq!(preset.language_code(), "en-IN");
        assert_eq!(preset.gender(), "FEMALE");
    }

    #[test]
    fn non_default_preset_is_not_default() {
        assert!(!VoicePreset::EnUsNeural2C.is_default());
    }

    #[test]
    fn all_presets_have_valid_google_cloud_names() {
        let presets = [
            VoicePreset::EnInJourneyF,
            VoicePreset::EnInJourneyD,
            VoicePreset::EnInNeural2A,
            VoicePreset::EnInNeural2B,
            VoicePreset::HiInNeural2A,
            VoicePreset::HiInNeural2B,
            VoicePreset::EnUsNeural2C,
            VoicePreset::EnUsNeural2E,
            VoicePreset::EnGbNeural2A,
            VoicePreset::EnGbNeural2C,
            VoicePreset::EnAuNeural2A,
            VoicePreset::EnAuNeural2B,
        ];
        for preset in &presets {
            assert!(!preset.google_cloud_name().is_empty());
            assert!(!preset.language_code().is_empty());
            assert!(preset.gender() == "FEMALE" || preset.gender() == "MALE");
        }
    }

    #[test]
    fn audio_encoding_names() {
        assert_eq!(AudioEncoding::Mp3.google_cloud_name(), "MP3");
        assert_eq!(AudioEncoding::Linear16.google_cloud_name(), "LINEAR16");
        assert_eq!(AudioEncoding::OggOpus.google_cloud_name(), "OGG_OPUS");
    }

    #[test]
    fn audio_encoding_mime_types() {
        assert_eq!(AudioEncoding::Mp3.mime_type(), "audio/mpeg");
        assert_eq!(AudioEncoding::Linear16.mime_type(), "audio/wav");
        assert_eq!(AudioEncoding::OggOpus.mime_type(), "audio/ogg");
    }

    #[test]
    fn audio_encoding_default_is_mp3() {
        assert_eq!(AudioEncoding::default(), AudioEncoding::Mp3);
    }

    #[test]
    fn voice_synthesis_request_defaults() {
        let req = VoiceSynthesisRequest::default();
        assert!(req.text.is_empty());
        assert_eq!(req.speaking_rate, 0.9);
        assert_eq!(req.pitch, 0.0);
        assert_eq!(req.audio_encoding, AudioEncoding::Mp3);
    }

    #[test]
    fn build_google_cloud_tts_payload_structure() {
        let req = VoiceSynthesisRequest {
            text: "Hello".to_string(),
            voice_preset: VoicePreset::EnUsNeural2C,
            speaking_rate: 1.0,
            pitch: 0.0,
            audio_encoding: AudioEncoding::Mp3,
        };
        let payload = build_google_cloud_tts_payload(&req);
        assert_eq!(payload["input"]["text"], "Hello");
        assert_eq!(payload["voice"]["languageCode"], "en-US");
        assert_eq!(payload["audioConfig"]["audioEncoding"], "MP3");
    }

    #[test]
    fn test_speech_duration_estimation() {
        let duration = estimate_speech_duration("Hello world this is a test");
        assert!(duration > 0.0);
        assert!(duration < 5.0);
    }

    #[test]
    fn speech_duration_empty_text_gets_minimum() {
        assert!((estimate_speech_duration("") - 0.1).abs() < 1e-5);
    }
}
