# Google Cloud Text-to-Speech Integration Guide

## Overview

INDRAJĀLA now features a fully integrated voice agent powered by **Google Cloud Text-to-Speech (TTS)** with WaveNet voices. This provides calm, clear, and crisp voice synthesis for the NĀRADA oracle interface.

## Features

✨ **WaveNet Voice Quality**
- Professional neural voices in multiple languages
- Calm, clear, and natural pronunciation
- Adjustable speaking rate and pitch
- Multiple audio encodings (MP3, WAV, OGG Opus)

🎯 **Multiple Voice Presets**
- en-US-Neural2-C: Female, calm and clear (recommended)
- en-US-Neural2-E: Male, calm and engaging
- en-GB-Neural2-A: Female, professional (British)
- en-GB-Neural2-C: Male, professional (British)
- en-AU-Neural2-A: Female, warm (Australian)
- en-AU-Neural2-B: Male, professional (Australian)

🚀 **API Endpoints**
- `/api/v1/voice/synthesize` - Synthesize text to speech
- `/api/v1/voice/presets` - List available voice presets
- `/api/v1/voice/batch-synthesize` - Batch synthesis
- `/api/v1/voice/oracle-response` - Generate AI response + TTS
- `/api/v1/voice/status` - Check TTS service status

## Setup Instructions

### Step 1: Create Google Cloud Project

```bash
# Create a new GCP project (or use existing)
gcloud projects create indrajala-voice --name "INDRAJĀLA Voice Agent"

# Enable the Text-to-Speech API
gcloud services enable texttospeech.googleapis.com --project=indrajala-voice
```

### Step 2: Create Service Account

```bash
# Create a service account for TTS
gcloud iam service-accounts create indrajala-tts \
  --display-name="INDRAJĀLA Voice Agent" \
  --project=indrajala-voice

# Grant TTS role
gcloud projects add-iam-policy-binding indrajala-voice \
  --member="serviceAccount:indrajala-tts@indrajala-voice.iam.gserviceaccount.com" \
  --role="roles/texttospeech.editor"

# Create and download JSON key
gcloud iam service-accounts keys create /path/to/indrajala-tts-key.json \
  --iam-account=indrajala-tts@indrajala-voice.iam.gserviceaccount.com
```

### Step 3: Configure BrainCore

Set environment variable for Google Cloud authentication:

```bash
# Option 1: Set the key path directly
export GOOGLE_CLOUD_TTS_KEY_PATH=/path/to/indrajala-tts-key.json

# Option 2: Use standard Google Cloud authentication
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/indrajala-tts-key.json
```

### Step 4: Update BrainCore Requirements

The requirements have been automatically updated with:

```
google-cloud-texttospeech==2.14.3
protobuf>=3.20.0,<4.0dev
```

Install dependencies:

```bash
pip install -r braincore/requirements.txt
```

### Step 5: Configure BrainCore Settings

Update or create `config.yaml`:

```yaml
voice_tts:
  enabled: true
  engine: google-cloud
  google_cloud_key_path: /path/to/indrajala-tts-key.json
  default_voice: "en-US-Neural2-C"
  default_speaking_rate: 0.9      # Calm rate
  default_pitch: 0.0
  default_audio_encoding: "MP3"
  sample_rate_hz: 24000           # High quality
  effects_profile: "telephony-class-application"
```

### Step 6: Start BrainCore

```bash
cd braincore
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## API Usage Examples

### Example 1: Simple TTS Synthesis

```bash
curl -X POST http://localhost:8000/api/v1/voice/synthesize \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Hello, this is NARADA speaking. How can I assist you with your infrastructure today?",
    "voice_preset": "en-US-Neural2-C",
    "speaking_rate": 0.9,
    "pitch": 0.0,
    "audio_encoding": "MP3"
  }' | jq '.audio_content' | base64 -d > response.mp3
```

### Example 2: Oracle Response with Voice

```bash
curl -X POST http://localhost:8000/api/v1/voice/oracle-response \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "What is the status of the etcd cluster?",
    "use_rag": true
  }' | jq '.audio_content' | base64 -d > oracle_response.mp3
```

### Example 3: List Available Voices

```bash
curl http://localhost:8000/api/v1/voice/presets | jq
```

### Example 4: Check TTS Status

```bash
curl http://localhost:8000/api/v1/voice/status | jq
```

### Example 5: Batch Synthesis

```bash
curl -X POST http://localhost:8000/api/v1/voice/batch-synthesize \
  -H "Content-Type: application/json" \
  -d '[
    "Cluster health is good",
    "All nodes are ready",
    "Memory usage is within limits"
  ]' | jq
```

## Frontend Integration

### JavaScript/TypeScript Example

```typescript
// Synthesize text and play audio
async function playVoiceResponse(text: string) {
  try {
    const response = await fetch('http://localhost:8000/api/v1/voice/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: text,
        voice_preset: 'en-US-Neural2-C',
        speaking_rate: 0.9,
        audio_encoding: 'MP3'
      })
    });

    const data = await response.json();
    
    // Create audio blob and play
    const audioBlob = new Blob(
      [Buffer.from(data.audio_content, 'base64')],
      { type: 'audio/mpeg' }
    );
    
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(audioUrl);
    audio.play();
  } catch (error) {
    console.error('Voice synthesis failed:', error);
  }
}

// Get AI response + voice in one call
async function askOracleWithVoice(query: string) {
  try {
    const response = await fetch('http://localhost:8000/api/v1/voice/oracle-response', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: query,
        use_rag: true
      })
    });

    const data = await response.json();
    
    // Display text and play audio
    console.log('Response:', data.text_response);
    
    const audioBlob = new Blob(
      [Buffer.from(data.audio_content, 'base64')],
      { type: data.audio_encoding === 'MP3' ? 'audio/mpeg' : 'audio/wav' }
    );
    
    const audio = new Audio(URL.createObjectURL(audioBlob));
    audio.play();
  } catch (error) {
    console.error('Oracle request failed:', error);
  }
}
```

## Fallback Mode

If Google Cloud credentials are not configured, the system automatically falls back to a free TTS service. This ensures the voice agent continues to function without interruption.

```yaml
voice_tts:
  engine: free-fallback  # Uses free TTS API
  enabled: true
```

## Performance Considerations

- **Sample Rate**: 24000 Hz for high-quality, clear speech
- **Speaking Rate**: 0.9 (slightly slower than normal) for calm delivery
- **Effects Profile**: `telephony-class-application` optimizes for clarity
- **Audio Encoding**: MP3 for optimal file size and compatibility

## Cost Optimization

Google Cloud TTS pricing:
- **Neural2 Voices**: $16 per 1M characters
- **Standard Voices**: $4 per 1M characters (lower quality)

To reduce costs:
1. Use caching for frequently synthesized responses
2. Implement batch synthesis for multiple queries
3. Consider Standard voices for non-critical responses

Example caching strategy:

```python
from functools import lru_cache

@lru_cache(maxsize=1000)
async def cached_synthesize(text: str, voice_preset: str):
    req = TTSRequest(text=text, voice_preset=VoicePreset[voice_preset])
    return await get_tts_manager().synthesize(req)
```

## Troubleshooting

### Issue: "TTS service not initialized"

**Solution**: Ensure `GOOGLE_APPLICATION_CREDENTIALS` or `GOOGLE_CLOUD_TTS_KEY_PATH` is set:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json
python -m uvicorn app.main:app --reload
```

### Issue: "Permission denied" on Google Cloud API

**Solution**: Verify the service account has the `texttospeech.editor` role:

```bash
gcloud projects get-iam-policy YOUR_PROJECT_ID \
  --flatten="bindings[].members" \
  --filter="bindings.role:roles/texttospeech.editor"
```

### Issue: Audio is low quality or has artifacts

**Solution**: Adjust speaking rate and pitch settings:

```json
{
  "speaking_rate": 0.85,      // Slower = clearer
  "pitch": 0.0,               // Neutral pitch
  "voice_preset": "en-US-Neural2-C"  // Female voices often clearer
}
```

## Security Best Practices

1. **Store credentials securely**: Use Google Cloud Secret Manager
2. **Rotate keys regularly**: Monthly or quarterly
3. **Use IAM bindings**: Restrict TTS access to specific services
4. **Enable audit logging**: Track all TTS API usage
5. **Encrypt audio in transit**: Use HTTPS/TLS only

## Voice Command Integration

The voice agent supports voice commands through the existing CLI:

```bash
# CLI voice command parsing
indrajala oracle --voice "heal the cluster"

# Result: Processes "StartHealing" command and responds with voice
```

## Next Steps

1. ✅ Deploy and test with sample queries
2. ✅ Integrate with HoloNova dashboard for web UI
3. ✅ Add voice command recognition (speech-to-text)
4. ✅ Implement voice conversation history
5. ✅ Add voice notification alerts

## Support & Resources

- [Google Cloud Text-to-Speech Docs](https://cloud.google.com/text-to-speech/docs)
- [WaveNet Voice Samples](https://cloud.google.com/text-to-speech/docs/voices)
- [INDRAJĀLA Voice Agent Repo](.)
- [BrainCore TTS Module](braincore/app/tts.py)

## Configuration Reference

See `config.example.yaml` for complete voice_tts configuration options.
