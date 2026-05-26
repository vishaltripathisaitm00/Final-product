# Micro-Level Voice Control Guide

## Overview

The enhanced INDRAJĀLA voice agent now supports **micro-level voice control** through SSML (Speech Synthesis Markup Language) markup. This allows you to customize individual words or phrases with different speaking rates, pitches, and voices.

## Features

✨ **Word-by-Word Control**
- Adjust speaking rate for specific words
- Control pitch at the micro level
- Emphasize important terms
- Create natural, expressive speech

🎯 **Enhanced Quality**
- Google Cloud WaveNet voices (not limited to system voices)
- Calm, clear, and crisp delivery
- Professional prosody control
- Natural-sounding emphasis and emotion

## Quick Start

### Basic Usage (Oracle & AI Panel)

When you tap "Speak" in the oracle, the system now uses:
- ✅ Google Cloud TTS (if available) - Premium WaveNet voices
- ✅ Fallback Web Speech API (if offline) - Browser voices

**Result**: Professional, calm voice delivery instead of robotic synthesis

## Advanced: SSML Markup

For advanced users integrating custom voice responses, use SSML markup:

### Example 1: Emphasize Key Terms

```
<speak>
  <prosody rate="90%" pitch="0st">
    Cluster health is
    <prosody rate="80%" pitch="+2st">critical</prosody>
    with
    <prosody rate="85%" pitch="+1st">elevated memory pressure</prosody>
  </prosody>
</speak>
```

**Effect**: 
- "critical" and "elevated memory pressure" are spoken slower and higher pitch
- Draws attention to important terms

### Example 2: Vary Speaking Rate

```
<speak>
  <prosody rate="90%">Normal pace intro.</prosody>
  <prosody rate="80%">Slow down for important details here.</prosody>
  <prosody rate="110%">Conclude quickly with action items.</prosody>
</speak>
```

**Effect**:
- Instructions delivered at comfortable pace
- Important info slowed for clarity
- Quick summary conclusion

### Example 3: Technical Terms with Clarity

```
<speak>
  Your <prosody rate="85%">etcd database</prosody> is experiencing
  <prosody rate="80%">quorum loss</prosody>. Please execute the
  <prosody rate="85%">recovery procedure</prosody> immediately.
</speak>
```

**Effect**: Technical terms are spoken clearly and deliberately

## API Reference

### Prosody Attributes

| Attribute | Range | Default | Effect |
|-----------|-------|---------|--------|
| `rate` | 25%-400% | 90% | Speaking speed |
| `pitch` | -20 to +20 semitones | 0st | Pitch adjustment |
| `volume` | 0-100% | 100% | Loudness (limited support) |

### Examples

```xml
<!-- Slow and higher pitch (urgent) -->
<prosody rate="70%" pitch="+3st">Immediate action required</prosody>

<!-- Fast and lower pitch (routine) -->
<prosody rate="120%" pitch="-2st">Metrics updated successfully</prosody>

<!-- Normal with slight emphasis -->
<prosody rate="90%" pitch="+1st">Critical warning</prosody>
```

## Integration in Custom Code

### Using smartSpeak with Options

```typescript
import { smartSpeak } from "@/lib/tts";

// Basic
await smartSpeak("Cluster is healthy", {
  voicePreset: "en-US-Neural2-C",
  speakingRate: 0.9,
  pitch: 0,
});

// With Word-Level Control
await smartSpeak(
  "etcd quorum lost - recovery started",
  {
    voicePreset: "en-US-Neural2-C",
    speakingRate: 0.85,
    wordRates: {
      0: 0.7,    // "etcd" - slow
      2: 0.7,    // "quorum" - slow
      4: 1.0,    // "recovery" - normal
    },
    wordPitches: {
      0: 0,      // "etcd" - normal
      2: 2,      // "quorum" - higher pitch (warning)
      4: 1,      // "recovery" - positive
    },
  }
);
```

### Using SSML Text-to-SSML Converter

```typescript
import { textToSSML } from "@/lib/tts";

const text = "Rebalancing nodes node-1 and node-2";
const ssml = textToSSML(text, {
  speakingRate: 0.9,
  pitch: 0,
  wordRates: {
    0: 0.85,      // "Rebalancing" slower
    2: 0.8,       // "node-1" slower (technical)
    4: 0.8,       // "node-2" slower (technical)
  },
});

// Result:
// <speak>
//   <prosody rate="90%" pitch="0st">
//     <prosody rate="85%">Rebalancing</prosody> nodes
//     <prosody rate="80%">node-1</prosody> and
//     <prosody rate="80%">node-2</prosody>
//   </prosody>
// </speak>
```

## Voice Presets for Different Tones

| Preset | Gender | Accent | Best For |
|--------|--------|--------|----------|
| en-US-Neural2-C | Female | American | **Recommended** - Calm & clear |
| en-US-Neural2-E | Male | American | Engaging & warm |
| en-GB-Neural2-A | Female | British | Professional & formal |
| en-GB-Neural2-C | Male | British | Authority & expertise |
| en-AU-Neural2-A | Female | Australian | Friendly & approachable |
| en-AU-Neural2-B | Male | Australian | Professional & confident |

## Use Cases

### 1. Alert Severity

```typescript
// Critical alert - slow, high pitch
await smartSpeak("Critical: Pod eviction detected", {
  voicePreset: "en-US-Neural2-E", // Male voice for authority
  speakingRate: 0.7,
  pitch: 2,
});

// Warning - normal speed, slight emphasis
await smartSpeak("Memory usage trending high", {
  voicePreset: "en-US-Neural2-C",
  speakingRate: 0.9,
  pitch: 1,
});

// Info - normal speed
await smartSpeak("Backup completed successfully", {
  voicePreset: "en-US-Neural2-C",
  speakingRate: 1.0,
  pitch: 0,
});
```

### 2. Technical Documentation

```typescript
// Slow down technical terms
const response = `
  Configure RBAC by creating a ClusterRole
  for etcd and binding it to the service account.
  Use the kubectl apply command to deploy.
`;

await smartSpeak(response, {
  speakingRate: 0.85,
  wordRates: {
    // Technical terms at 75% (slower)
    4: 0.75,  // ClusterRole
    7: 0.75,  // etcd
    14: 0.75, // kubectl
  },
});
```

### 3. Step-by-Step Instructions

```typescript
// Each step at optimal pace
const steps = [
  "First: drain the node",
  "Second: cordon the node",
  "Third: delete the pods",
  "Fourth: verify completion",
];

for (const step of steps) {
  await smartSpeak(step, {
    speakingRate: 0.85,
    pitch: 0,
  });
  await new Promise(resolve => setTimeout(resolve, 1000));
}
```

## Browser Compatibility

### Google Cloud TTS Support
- ✅ Chrome 90+
- ✅ Firefox 88+
- ✅ Safari 14+
- ✅ Edge 90+

### Fallback Web Speech API
- ✅ All modern browsers
- ⚠️ Limited voice quality and prosody control

## Performance Tips

1. **Cache frequently spoken phrases**
   ```typescript
   const phraseCache = new Map<string, string>();
   
   const cachedSpeak = async (text: string) => {
     if (phraseCache.has(text)) {
       // Play cached audio
       return;
     }
     await smartSpeak(text);
     phraseCache.set(text, text);
   };
   ```

2. **Limit SSML complexity**
   - Avoid deeply nested prosody tags
   - Use 2-3 levels maximum
   - Keep markup to essential emphasis only

3. **Network optimization**
   - Enable browser caching for audio responses
   - Use mp3 encoding for smaller file sizes
   - Consider batching multiple phrases

## Troubleshooting

### Q: Voice sounds robotic or monotone
**A**: Check speaking rate. Use 0.9 (slightly slower) for more natural delivery.

### Q: Words are not being emphasized
**A**: Verify SSML syntax - check opening/closing tags and quote marks.

### Q: Falling back to Web Speech API
**A**: Check `/api/v1/voice/status` - ensure Google Cloud TTS is available.

### Q: Pitch changes not noticeable
**A**: Use ±2 to ±3 semitones for perceptible differences. Larger values (±5+) for dramatic effect.

## Examples Gallery

### Example 1: Node Recovery
```typescript
await smartSpeak(
  "Recovering node-42 from failure state",
  {
    speakingRate: 0.85,
    voicePreset: "en-US-Neural2-E",
    wordRates: {
      2: 0.75,  // "node-42" slower
    },
    wordPitches: {
      0: 1,     // "Recovering" - positive
      2: 0,     // "node-42" - neutral
    },
  }
);
```

### Example 2: Multi-Step Remediation
```typescript
const steps = [
  "Step one: Backup the etcd database",
  "Step two: Drain the primary node",
  "Step three: Wait for pod migration",
  "Step four: Restart the kubelet service",
  "Complete: Verification in progress",
];

for (const step of steps) {
  await smartSpeak(step, { speakingRate: 0.9 });
  await delay(800);
}
```

### Example 3: Alert with Context
```typescript
await smartSpeak(
  "Critical: Disk pressure on node-7. Storage at ninety-five percent. " +
  "Immediate cleanup required.",
  {
    speakingRate: 0.8,
    pitch: 1,
    voicePreset: "en-US-Neural2-E",
  }
);
```

## Next Steps

- ✅ Enhanced oracle voice responses
- ✅ Automatic SSML generation for alerts
- ✅ Voice notification system
- ✅ Multi-voice conversations
- ✅ Voice command macros

## Support

For issues or questions:
1. Check `docs/VOICE-AGENT-SETUP.md` for TTS setup
2. Review browser console for errors
3. Test with `/api/v1/voice/status` endpoint
4. Verify Google Cloud credentials if using premium TTS
