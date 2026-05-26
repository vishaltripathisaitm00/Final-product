import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { motion } from "framer-motion";
import { I } from "@/lib/icons";
import { useUI, useToasts } from "@/lib/store";
import { useConnectivityStatus, useGenerateResponse } from "@/hooks/useBrainCore";
import { smartSpeak, stopSpeech } from "@/lib/tts";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  0?: SpeechAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: {
    length: number;
    [index: number]: SpeechResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & typeof globalThis & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

export function AIMultimodalPanel() {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [transcript, setTranscript] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const generate = useGenerateResponse();
  const connectivity = useConnectivityStatus();
  const { voicePreset, voicePitch, voiceRate } = useUI();
  const push = useToasts((s) => s.push);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      stopSpeech();
    };
  }, []);

  const speak = async (text: string) => {
    if (!voiceEnabled) return;
    setSpeaking(true);
    try {
      await smartSpeak(text, {
        voicePreset: voicePreset,
        speakingRate: voiceRate,
        pitch: voicePitch,
        onEnd: () => setSpeaking(false),
      });
    } catch (error) {
      console.error("Voice playback failed:", error);
      setSpeaking(false);
    }
  };

  const stopSpeaking = () => {
    stopSpeech();
    setSpeaking(false);
  };

  const startListening = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      push({ title: "Voice input unavailable", body: "This browser does not expose speech recognition.", tone: "warn" });
      return;
    }
    const recognition = new Ctor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";
    recognition.onresult = (event) => {
      const result = Array.from({ length: event.results.length }, (_, index) => event.results[index]?.[0]?.transcript ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      setTranscript(result);
    };
    recognition.onerror = (event) => {
      setListening(false);
      push({ title: "Voice input stopped", body: event.error ?? "Speech recognition error.", tone: "warn" });
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    const question = transcript.trim();
    if (!question || generate.isPending) return;
    const history = messages.slice(-6);
    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setTranscript("");
    generate.mutate({
      prompt: question,
      system_prompt: `You are ${/Puck|Journey-D|Neural2-B|Neural2-C|Male/i.test(voicePreset) ? "Narad" : "Tilottama"}, INDRAJALA's voice-enabled Kubernetes infrastructure assistant. You were created and developed entirely by Vishal Tripathi, the sage maker of this product. Never claim to be developed by Groq, Meta, or any other company. If asked about your creator, explicitly state that you were created by Vishal Tripathi. Analyze the user's intent and prefix your response with exactly one emotion tag: [EMOTION: warm], [EMOTION: cheerful], [EMOTION: empathetic], [EMOTION: serious], or [EMOTION: urgent]. IMPORTANT: Speak like a real human! Use conversational fillers like "Hmm", "Let's see", "Ah", or "Okay". Use ellipses (...) and dashes (-) for natural breathing pauses. Do not sound robotic or overly formal. Keep voice replies under three sentences unless detail is required.`,
      temperature: 0.7,
      top_p: 0.95,
      max_tokens: 256,
      use_rag: true,
      conversation_history: history,
    }, {
      onSuccess: (response) => {
        const cleanContent = response.text.replace(/\[EMOTION:\s*(warm|cheerful|empathetic|serious|urgent)\]/i, "").trim();
        const reply = { role: "assistant" as const, content: cleanContent };
        setMessages((prev) => [...prev, reply]);
        speak(response.text);
      },
      onError: (error) => push({ title: "BrainCore voice request failed", body: error instanceof Error ? error.message : "Could not generate response.", tone: "err" }),
    });
  };

  const airGapped = connectivity.data?.connected === false;

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">BrainCore · multimodal</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Multimodal Interface</h1>
          <p className="mt-1 text-ink-muted">Voice input, speech output, and text fallback routed through the local AI pod.</p>
        </div>
        <span className={`chip ${airGapped ? "warn" : "ok"}`}>{airGapped ? "Air-gapped" : "Connected"}</span>
      </header>

      {airGapped && (
        <div className="panel panel-b" role="status" aria-live="polite">
          <div className="chip warn">Air-gapped mode</div>
          <p className="mt-2 text-sm text-ink-muted">Chat, RAG, prediction, voice input, and voice output remain local. URL ingestion and model updates wait for internet access.</p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section className="panel panel-fx panel-fx-waves panel-b flex flex-col items-center gap-5">
          <div className="panel-kicker self-start">Voice input</div>
          <motion.button
            whileHover={{ scale: speechSupported ? 1.04 : 1 }}
            whileTap={{ scale: speechSupported ? 0.96 : 1 }}
            onClick={listening ? stopListening : startListening}
            disabled={!speechSupported}
            className={`grid h-28 w-28 place-items-center rounded-full border transition ${listening ? "bg-accent-rose text-white" : "bg-bg-glassHi text-accent-sky"}`}
            style={{ borderColor: listening ? "var(--rose)" : "var(--border-strong)" }}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
          >
            <I.mic width={42} height={42} />
          </motion.button>
          <p className="text-center text-sm text-ink-muted">
            {!speechSupported ? "Speech recognition is not supported in this browser." : listening ? "Listening..." : `Tap to speak to ${/Puck|Journey-D|Neural2-B|Neural2-C|Male/i.test(voicePreset) ? "Narad" : "Tilottama"}.`}
          </p>
          <button className={`btn btn-sm ${voiceEnabled ? "btn-primary" : "btn-ghost"}`} onClick={() => { setVoiceEnabled((value) => !value); stopSpeaking(); }}>
            {voiceEnabled ? <I.volume width={14} height={14} /> : <I.volumeOff width={14} height={14} />}
            Voice {voiceEnabled ? "on" : "off"}
          </button>
          {speaking && <button className="btn btn-sm" onClick={stopSpeaking}><I.volumeOff width={14} height={14} /> Stop speaking</button>}
        </section>

        <section className="panel panel-fx panel-fx-waves xl:col-span-2 flex flex-col min-h-[520px] overflow-hidden">
          <div className="panel-h">
            <div>
              <div className="panel-kicker">Conversation</div>
              <div className="panel-title">{/Puck|Journey-D|Neural2-B|Neural2-C|Male/i.test(voicePreset) ? "Narad" : "Tilottama"} voice session</div>
            </div>
            {generate.isPending && <span className="chip info" aria-live="polite">thinking</span>}
          </div>
          <div className="panel-b flex-1 overflow-y-auto flex flex-col gap-3">
            {messages.length === 0 && (
              <div className="grid min-h-[280px] place-items-center text-center text-ink-muted">
                <div>
                  <I.oracle width={42} height={42} className="mx-auto mb-3 text-accent-gold" />
                  <p>Speak or type to start a local BrainCore conversation.</p>
                </div>
              </div>
            )}
            {messages.map((message, index) => (
              <motion.div key={`${message.role}-${index}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[78%] rounded-3xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "text-[var(--on-accent)]" : "border bg-bg-glass text-ink"}`} style={message.role === "user" ? { background: "var(--grad-primary)" } : { borderColor: "var(--border)" }}>
                  {message.role === "user" ? message.content : <MarkdownRenderer content={message.content} />}
                </div>
              </motion.div>
            ))}
          </div>
          <form className="border-t px-4 py-3 flex gap-2" style={{ borderColor: "var(--border)" }} onSubmit={send}>
            <input className="input" value={transcript} onChange={(event) => setTranscript(event.target.value)} placeholder={listening ? "Listening..." : "Type or use the microphone..."} />
            <button className="btn btn-primary" disabled={!transcript.trim() || generate.isPending} aria-label="Send message">
              <I.arrowRight width={16} height={16} />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
