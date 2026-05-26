import { useEffect, useState, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useUI, useToasts } from "@/lib/store";
import { hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { smartSpeak, stopSpeech, getVoiceStatus, describeVoiceUnavailable } from "@/lib/tts";
import { I } from "@/lib/icons";

/* ─── tiny helpers ─────────────────────────────────── */
const PHASES = ["see", "predict", "heal"] as const;
type PhaseKey = (typeof PHASES)[number];

const PHASE_LABELS: Record<PhaseKey, string> = { see: "SEE", predict: "PREDICT", heal: "HEAL" };
const PHASE_TAGS: Record<PhaseKey, string> = {
  see: "Log Watchdog · anomaly detection",
  predict: "Root-Cause Reasoning",
  heal: "Remediation Code Gen",
};
const PROVIDER_COLORS: Record<string, string> = {
  groq: "hsl(142 60% 45%)",
  cerebras: "hsl(220 80% 58%)",
  sambanova: "hsl(32 90% 55%)",
  openrouter: "hsl(260 85% 65%)",
};
const MODEL_CHOICES: Record<string, Record<PhaseKey, string[]>> = {
  groq: {
    see: ["llama-3.1-8b-instant", "llama-3.3-70b-versatile", "openai/gpt-oss-120b"],
    predict: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
    heal: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
  },
  cerebras: {
    see: ["gpt-oss-120b", "zai-glm-4.7", "qwen-3-235b-a22b-instruct-2507", "llama3.1-8b"],
    predict: ["gpt-oss-120b", "zai-glm-4.7", "qwen-3-235b-a22b-instruct-2507"],
    heal: ["gpt-oss-120b", "zai-glm-4.7", "qwen-3-235b-a22b-instruct-2507"],
  },
  sambanova: {
    see: ["Meta-Llama-3.3-70B-Instruct", "gpt-oss-120b", "DeepSeek-V3.1"],
    predict: ["gpt-oss-120b", "DeepSeek-V3.1", "Meta-Llama-3.3-70B-Instruct"],
    heal: ["gpt-oss-120b", "DeepSeek-V3.1", "Meta-Llama-3.3-70B-Instruct"],
  },
  openrouter: {
    see: ["thudm/glm-4-5-air:free", "deepseek/deepseek-r1", "arcee-ai/trinity-large-thinking"],
    predict: ["deepseek/deepseek-r1", "arcee-ai/trinity-large-thinking", "thudm/glm-4-5-air:free"],
    heal: ["arcee-ai/trinity-large-thinking", "deepseek/deepseek-r1", "thudm/glm-4-5-air:free"],
  },
};
const VOICE_PROFILES = [
  {
    id: "en-IN-Chirp3-HD-Kore",
    label: "Indian English · Female",
    tone: "Premium natural, conversational",
    sample: "Namaste. I am Tilottama. I can help you understand incidents, alerts, and healing plans.",
    rate: 0.92,
    pitch: 0,
  },
  {
    id: "en-IN-Chirp3-HD-Puck",
    label: "Indian English · Male",
    tone: "Premium natural, steady",
    sample: "Namaste. I am Narad. I can help you understand incidents, alerts, and healing plans.",
    rate: 0.9,
    pitch: -1,
  },
  {
    id: "hi-IN-Chirp3-HD-Kore",
    label: "Hindi · Female",
    tone: "Premium natural, clear",
    sample: "नमस्ते। मैं तिलोत्तमा हूं। मैं आपके क्लस्टर, अलर्ट और हीलिंग प्लान समझने में मदद कर सकती हूं।",
    rate: 0.9,
    pitch: 0,
  },
  {
    id: "hi-IN-Chirp3-HD-Puck",
    label: "Hindi · Male",
    tone: "Premium natural, grounded",
    sample: "नमस्ते। मैं नारद हूं। मैं आपके क्लस्टर, अलर्ट और हीलिंग प्लान समझने में मदद कर सकता हूं।",
    rate: 0.88,
    pitch: -1,
  },
] as const;
const DEFAULT_VOICE_PROFILE = VOICE_PROFILES[0];

/* ─── component ────────────────────────────────────── */
export function Settings() {
  const {
    theme, motion, density, apiBase, railPinned,
    voicePreset, voicePitch, voiceRate,
    setTheme, setMotion, setDensity, setApiBase,
    setRailPinned, setVoicePreset, setVoicePitch, setVoiceRate,
  } = useUI();
  const push = useToasts((s) => s.push);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canManageSettings = hasPermission(role, "settings_manage", customPermissions);

  const [profile, setProfile] = useState({ name: "Tripathi", email: "rjvt001@gmail.com" });
  const [tempApi, setTempApi] = useState(apiBase);
  const [providerKeys, setProviderKeys] = useState<Record<string, string>>({});
  /* Per-provider per-phase custom model drafts */
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({});
  /* Tracks which provider card is expanded */
  const [expandedProvider, setExpandedProvider] = useState<string | null>(null);

  const qc = useQueryClient();
  const aiProviders = useQuery({
    queryKey: ["connected-ai", "providers"],
    queryFn: api.connectedAiProviders,
  });

  /* Mutations */
  const saveProviderKey = useMutation({
    mutationFn: ({ provider, apiKey }: { provider: string; apiKey: string }) =>
      api.setConnectedAiProviderKey(provider, apiKey),
    onSuccess: (status) => {
      setProviderKeys((c) => ({ ...c, [status.provider]: "" }));
      qc.invalidateQueries({ queryKey: ["connected-ai", "providers"] });
      push({ title: `${status.label} key saved`, body: status.masked_key ?? "Key present", tone: "ok" });
    },
    onError: (error) =>
      push({ title: "Key save failed", body: error instanceof Error ? error.message : "Request failed", tone: "err" }),
  });

  const testProvider = useMutation({
    mutationFn: ({ provider, phase }: { provider: string; phase: PhaseKey }) =>
      api.testConnectedAiProvider(provider, phase),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["connected-ai", "providers"] });
      push({
        title: `${result.label} test passed`,
        body: result.warning ?? `${result.model} · ${result.latency_ms}ms`,
        tone: result.selected_fallback ? "warn" : "ok",
      });
    },
    onError: (error) =>
      push({ title: "Provider test failed", body: error instanceof Error ? error.message : "Request failed", tone: "err" }),
  });

  const saveModel = useMutation({
    mutationFn: ({ provider, phase, model }: { provider: string; phase: string; model: string }) =>
      api.setPlatformModel(provider, phase, model),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["connected-ai", "providers"] });
      const label = vars.model.trim() || "(default)";
      push({ title: "Model updated", body: `${vars.provider} ${vars.phase.toUpperCase()} -> ${label}`, tone: "ok" });
    },
    onError: (error) =>
      push({ title: "Model save failed", body: error instanceof Error ? error.message : "Request failed", tone: "err" }),
  });

  /* Helpers */
  const draftKey = useCallback(
    (provider: string, phase: string) => `${provider}:${phase}`,
    [],
  );

  const modelDraft = (provider: string, phase: string, currentModel: string) => {
    const k = draftKey(provider, phase);
    return modelDrafts[k] ?? currentModel;
  };

  const setModelDraft = (provider: string, phase: string, value: string) => {
    const k = draftKey(provider, phase);
    setModelDrafts((c) => ({ ...c, [k]: value }));
  };

  const commitModel = (provider: string, phase: string, currentModel: string) => {
    const k = draftKey(provider, phase);
    const value = (modelDrafts[k] ?? "").trim();
    if (value === currentModel.trim()) return; // no change
    saveModel.mutate({ provider, phase, model: value });
    // Clear draft after commit
    setModelDrafts((c) => {
      const next = { ...c };
      delete next[k];
      return next;
    });
  };
  const modelListId = (provider: string, phase: string) => `model-options-${provider}-${phase}`;
  const activeVoice = VOICE_PROFILES.find((voice) => voice.id === voicePreset) ?? DEFAULT_VOICE_PROFILE;

  const applyVoiceProfile = (voice: (typeof VOICE_PROFILES)[number]) => {
    stopSpeech();
    setVoicePreset(voice.id);
    setVoiceRate(voice.rate);
    setVoicePitch(voice.pitch);
  };

  const selectVoicePreset = (preset: string) => {
    const profile = VOICE_PROFILES.find((voice) => voice.id === preset);
    if (profile) {
      applyVoiceProfile(profile);
      return;
    }
    stopSpeech();
    setVoicePreset(preset);
    const male = /Puck|Journey-D|Neural2-B|Neural2-C|Male/i.test(preset);
    setVoiceRate(male ? 0.86 : 0.92);
    setVoicePitch(male ? -4 : 0);
  };

  const testVoice = async () => {
    const voice = VOICE_PROFILES.find((item) => item.id === voicePreset) ?? DEFAULT_VOICE_PROFILE;
    stopSpeech();
    try {
      const sampleText = /hi-IN/.test(voicePreset) 
        ? "नमस्ते! मैं आपकी सेवा में उपस्थित हूँ।" 
        : "Hello, this is a test of the INDRAJĀLA voice engine.";
      const ok = await smartSpeak(sampleText, {
        voicePreset,
        speakingRate: voiceRate,
        pitch: voicePitch,
      });
      if (ok) {
        push({ title: "Voice playing", body: voice.label, tone: "ok" });
      } else {
        const status = await getVoiceStatus();
        push({
          title: "Voice unavailable",
          body: describeVoiceUnavailable(status),
          tone: "err",
        });
      }
    } catch (error) {
      push({
        title: "Voice test failed",
        body: error instanceof Error ? error.message : "Speech playback failed.",
        tone: "err",
      });
    }
  };

  const saveApi = () => {
    if (!canManageSettings) {
      push({ title: "Settings locked", body: "Your role can view settings but cannot change shared connection details.", tone: "warn" });
      return;
    }
    setApiBase(tempApi);
    push({ title: "API base saved", body: tempApi || "(same origin)", tone: "ok" });
  };
  const testEndpoint = async () => {
    try {
      const base = tempApi || "";
      const res = await fetch(`${base}/api/v1/health`);
      if (res.ok) push({ title: "Endpoint reachable", body: `${res.status} OK`, tone: "ok" });
      else push({ title: "Endpoint error", body: `${res.status} ${res.statusText}`, tone: "err" });
    } catch {
      push({ title: "Endpoint unreachable", body: "Network error or CORS blocked.", tone: "err" });
    }
  };
  const resetUI = () => {
    if (!canManageSettings) {
      push({ title: "Settings locked", body: "Reset requires settings management permission.", tone: "warn" });
      return;
    }
    setTheme("dark"); setMotion("full"); setDensity("comfortable"); setRailPinned(false); setApiBase("");
    setTempApi("");
    push({ title: "UI reset", body: "All preferences restored to defaults.", tone: "info" });
  };

  /* Render */
  const providers = aiProviders.data ?? [];
  const busy = saveProviderKey.isPending || testProvider.isPending || saveModel.isPending;

  return (
    <div className="settings-shell animate-view-in">
      {/* Sticky in-page nav (left rail) — anchors below */}
      <aside className="settings-nav">
        <div className="text-eyebrow">Sections</div>
        <a href="#sec-appearance"  className="settings-nav-link">Appearance &amp; UX</a>
        <a href="#sec-account"     className="settings-nav-link">Account &amp; Voice</a>
        <a href="#sec-connection"  className="settings-nav-link">Connection</a>
        <a href="#sec-ai"          className="settings-nav-link">AI Engines</a>
        <a href="#sec-operations"  className="settings-nav-link">Operations</a>
        <a href="#sec-reference"   className="settings-nav-link">Reference</a>
        <a href="#sec-danger"      className="settings-nav-link danger">Danger zone</a>
      </aside>

      <div className="settings-main">
        <header className="settings-head">
          <div className="text-eyebrow">Sanctum · settings</div>
          <h1 className="text-display-3 text-gradient-pop mt-1">Settings</h1>
          <p className="settings-head-desc">
            Configure the sanctum from one page — appearance, account, endpoints, AI engines, operational integrations, and reference.
          </p>
        </header>

        {/* ═════ §1 Appearance & UX ════════════════════════════════════ */}
        <SettingsSection id="sec-appearance" kicker="§1 Appearance" title="Look &amp; feel" desc="Theme, motion, density, and sidebar pinning. Applies immediately.">
        <Card title="Appearance">
          <Row label="Theme">
            <div className="tabs">
              <button className="tab" aria-selected={theme === "dark"} onClick={() => setTheme("dark")}>Aether Noir</button>
              <button className="tab" aria-selected={theme === "light"} onClick={() => setTheme("light")}>Aether Lumen</button>
            </div>
          </Row>
          <Row label="Density">
            <div className="tabs">
              <button className="tab" aria-selected={density === "comfortable"} onClick={() => setDensity("comfortable")}>Comfortable</button>
              <button className="tab" aria-selected={density === "compact"} onClick={() => setDensity("compact")}>Compact</button>
            </div>
          </Row>
          <Row label="Motion">
            <div className="tabs">
              <button className="tab" aria-selected={motion === "full"} onClick={() => setMotion("full")}>Full</button>
              <button className="tab" aria-selected={motion === "reduced"} onClick={() => setMotion("reduced")}>Reduced</button>
            </div>
          </Row>
          <Row label="Sidebar">
            <button role="switch" aria-checked={railPinned} className="switch" onClick={() => setRailPinned(!railPinned)} />
          </Row>
        </Card>
        </SettingsSection>

        {/* ═════ §2 Connection ═════════════════════════════════════════ */}
        <SettingsSection id="sec-connection" kicker="§2 Connection" title="Endpoint" desc="Where the UI talks to the BFF. Leave blank during local development.">
        <Card title="Connection">
          <Row label="API base URL">
            <input className="input" placeholder="(empty for same origin)" value={tempApi} disabled={!canManageSettings} onChange={(e) => setTempApi(e.target.value)} />
          </Row>
          <div className="flex gap-2">
            {canManageSettings && <button className="btn btn-sm btn-primary" onClick={saveApi}><I.bolt width={12} height={12} /> Save</button>}
            <button className="btn btn-sm" onClick={testEndpoint}>Test endpoint</button>
          </div>
          <p className="text-xs text-ink-faint">
            Leave empty during dev — Vite proxies <code className="font-mono">/api</code> to the local server. Set this for production builds talking to a different origin.
          </p>
        </Card>
        </SettingsSection>

        {/* ═════ §3 AI Engines ═════════════════════════════════════════ */}
        <SettingsSection id="sec-ai" kicker="§3 Sovereign Neural Engine" title="AI providers" desc="Per-provider API keys and per-phase model overrides. Keys never leave the BFF.">
        <div className="settings-full">
          <Card title="Connected AI Engines — Platform Keys & Models">
            <p className="text-xs text-ink-muted -mt-1 mb-2">
              Provide your API key for each platform, then optionally override the model name per phase.
              If a default model is deprecated or unavailable, type the replacement model name below.
              The engine will automatically connect using your configured key and model.
            </p>
            <div className="grid grid-cols-1 gap-4">
              {providers.map((provider) => {
                const dk = providerKeys[provider.provider] ?? "";
                const isExpanded = expandedProvider === provider.provider;
                const accent = PROVIDER_COLORS[provider.provider] ?? "var(--accent)";
                const ready = provider.enabled && provider.api_key_set;

                return (
                  <div
                    key={provider.provider}
                    className="rounded-xl border overflow-hidden transition-all duration-200"
                    style={{
                      borderColor: ready ? accent : "var(--hairline)",
                      boxShadow: ready ? `0 0 0 1px ${accent}22, 0 2px 12px ${accent}18` : undefined,
                    }}
                  >
                    {/* Provider header */}
                    <button
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[0.02] transition-colors"
                      style={{ borderBottom: isExpanded ? "1px solid var(--hairline)" : undefined }}
                      onClick={() => setExpandedProvider(isExpanded ? null : provider.provider)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-2.5 h-2.5 rounded-full shrink-0 transition-colors"
                          style={{ background: ready ? accent : "var(--ink-faint)" }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-ink-hi truncate">{provider.label}</div>
                          <div className="text-[.65rem] text-ink-muted font-mono truncate">
                            {provider.masked_key ?? "No key configured"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="chip text-[.6rem]"
                          style={{
                            background: ready ? `${accent}20` : undefined,
                            color: ready ? accent : undefined,
                            borderColor: ready ? `${accent}40` : undefined,
                          }}
                        >
                          {ready ? "● Connected" : "○ Missing key"}
                        </span>
                        <span className="text-ink-faint text-xs">{isExpanded ? "▲" : "▼"}</span>
                      </div>
                    </button>

                    {/* Expanded panel */}
                    {isExpanded && (
                      <div className="px-4 py-3 flex flex-col gap-3 animate-view-in" style={{ animationDuration: "120ms" }}>
                        {/* API Key Input */}
                        <div>
                          <label className="text-[.6rem] font-mono uppercase tracking-[.18em] text-ink-muted block mb-1">
                            API Key
                          </label>
                          <div className="flex gap-2">
                            <input
                              className="input font-mono flex-1"
                              type="password"
                              placeholder={`Paste ${provider.label} API key`}
                              value={dk}
                              disabled={!canManageSettings || busy}
                              onChange={(e) =>
                                setProviderKeys((c) => ({ ...c, [provider.provider]: e.target.value }))
                              }
                            />
                            <button
                              className="btn btn-sm btn-primary shrink-0"
                              disabled={!canManageSettings || !dk.trim() || busy}
                              onClick={() =>
                                saveProviderKey.mutate({ provider: provider.provider, apiKey: dk })
                              }
                            >
                              <I.keys width={12} height={12} /> Save
                            </button>
                          </div>
                        </div>

                        {/* Per-phase model overrides */}
                        <div>
                          <label className="text-[.6rem] font-mono uppercase tracking-[.18em] text-ink-muted block mb-2">
                            Models — per phase
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {PHASES.map((phase) => {
                              const currentModel =
                                phase === "see" ? provider.see_model
                                : phase === "predict" ? provider.predict_model
                                : provider.heal_model;
                              const draft = modelDraft(provider.provider, phase, currentModel);
                              const isDirty = draft.trim() !== currentModel.trim();

                              return (
                                <div key={phase} className="flex flex-col gap-1">
                                  <div className="flex items-center justify-between">
                                    <span
                                      className="text-[.6rem] font-bold tracking-wider"
                                      style={{ color: accent }}
                                    >
                                      {PHASE_LABELS[phase]}
                                    </span>
                                    <span className="text-[.5rem] text-ink-faint">{PHASE_TAGS[phase]}</span>
                                  </div>
                                  <div className="flex gap-1">
                                    <input
                                      className="input font-mono text-xs flex-1"
                                      list={modelListId(provider.provider, phase)}
                                      placeholder={currentModel}
                                      value={draft}
                                      disabled={!canManageSettings || busy}
                                      onChange={(e) =>
                                        setModelDraft(provider.provider, phase, e.target.value)
                                      }
                                      onBlur={() => {
                                        if (isDirty) commitModel(provider.provider, phase, currentModel);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && isDirty) {
                                          commitModel(provider.provider, phase, currentModel);
                                        }
                                      }}
                                    />
                                    <datalist id={modelListId(provider.provider, phase)}>
                                      {Array.from(new Set([
                                        currentModel,
                                        ...(provider.model_options?.[phase] ?? []),
                                        ...(MODEL_CHOICES[provider.provider]?.[phase] ?? []),
                                      ])).map((model) => (
                                        <option key={model} value={model} />
                                      ))}
                                    </datalist>
                                    {isDirty && (
                                      <button
                                        className="btn btn-sm btn-primary shrink-0 text-[.6rem]"
                                        disabled={busy}
                                        onClick={() => commitModel(provider.provider, phase, currentModel)}
                                      >
                                        Set
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <p className="text-[.55rem] text-ink-faint mt-1">
                            Edit to override the default model. Clear field and press Enter to reset to default.
                            Changes take effect immediately for all subsequent pipeline runs.
                          </p>
                        </div>

                        {/* Test buttons */}
                        <div className="flex flex-wrap gap-2 pt-1 border-t" style={{ borderColor: "var(--hairline)" }}>
                          {PHASES.map((phase) => (
                            <button
                              key={phase}
                              className="btn btn-sm"
                              disabled={!canManageSettings || !provider.api_key_set || busy}
                              onClick={() =>
                                testProvider.mutate({ provider: provider.provider, phase })
                              }
                            >
                              Test {PHASE_LABELS[phase]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {aiProviders.isLoading && (
                <div className="text-sm text-ink-muted">Loading provider status...</div>
              )}
              {!aiProviders.isLoading && providers.length === 0 && (
                <div className="text-sm text-ink-muted">Provider status is unavailable.</div>
              )}
            </div>
          </Card>
        </div>
        </SettingsSection>

        {/* ═════ §4 Account & Voice ════════════════════════════════════ */}
        <SettingsSection id="sec-account" kicker="§4 Account" title="Profile &amp; voice" desc="Your operator identity and the voice Nārada uses when speaking aloud.">
        <Card title="Voice & Speech">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {VOICE_PROFILES.map((voice) => {
              const selected = voicePreset === voice.id;
              return (
                <button
                  key={voice.id}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${selected ? "bg-bg-glassHi" : "hover:bg-white/[0.02]"}`}
                  style={{ borderColor: selected ? "var(--accent)" : "var(--hairline)" }}
                  onClick={() => applyVoiceProfile(voice)}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-hi">{voice.label}</span>
                    <span className={`chip ${selected ? "ok" : ""}`}>{selected ? "active" : "select"}</span>
                  </div>
                  <div className="mt-1 text-xs text-ink-muted">{voice.tone}</div>
                </button>
              );
            })}
          </div>
          <Row label="Voice Profile">
            <select className="input" value={voicePreset} onChange={(e) => selectVoicePreset(e.target.value)}>
              <optgroup label="English (India)">
                <option value="en-IN-Chirp3-HD-Kore">Female (Premium Natural)</option>
                <option value="en-IN-Chirp3-HD-Puck">Male (Premium Natural)</option>
                <option value="en-IN-Journey-F">Female (Conversational Fallback)</option>
                <option value="en-IN-Journey-D">Male (Conversational Fallback)</option>
                <option value="en-IN-Neural2-A">Female (Clear & Professional)</option>
                <option value="en-IN-Neural2-B">Male (Clear & Professional)</option>
              </optgroup>
              <optgroup label="Hindi (India)">
                <option value="hi-IN-Chirp3-HD-Kore">Female (Premium Natural)</option>
                <option value="hi-IN-Chirp3-HD-Puck">Male (Premium Natural)</option>
                <option value="hi-IN-Neural2-A">Female (Clear Hindi)</option>
                <option value="hi-IN-Neural2-B">Male (Clear Hindi)</option>
                <option value="hi-IN-Neural2-D">Female (Clear & Professional)</option>
                <option value="hi-IN-Neural2-C">Male (Clear & Professional)</option>
              </optgroup>
              <optgroup label="English (US)">
                <option value="en-US-Neural2-C">Female (US)</option>
                <option value="en-US-Neural2-E">Male (US)</option>
              </optgroup>
            </select>
          </Row>
          <Row label="Speaking Rate">
            <div className="flex items-center gap-2">
              <input type="range" min="0.5" max="2.0" step="0.1" value={voiceRate} onChange={(e) => setVoiceRate(parseFloat(e.target.value))} className="flex-1" />
              <span className="text-xs font-mono text-ink-muted w-8">{voiceRate.toFixed(1)}x</span>
            </div>
          </Row>
          <Row label="Voice Pitch">
            <div className="flex items-center gap-2">
              <input type="range" min="-10.0" max="10.0" step="1.0" value={voicePitch} onChange={(e) => setVoicePitch(parseFloat(e.target.value))} className="flex-1" />
              <span className="text-xs font-mono text-ink-muted w-8">{voicePitch > 0 ? "+" : ""}{voicePitch.toFixed(1)}</span>
            </div>
          </Row>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-sm btn-primary" onClick={testVoice} type="button">
              <I.volume width={14} height={14} /> Test voice
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => stopSpeech()} type="button">
              <I.volumeOff width={14} height={14} /> Stop
            </button>
            <span className="text-xs text-ink-muted">
              Active: <span className="font-semibold text-ink-hi">{activeVoice.label}</span>
            </span>
          </div>
          <p className="text-xs text-ink-faint">
            Premium profiles use Google Cloud Chirp 3 HD when BrainCore has Google credentials, then distinct male/female Edge neural voices as fallback. Adjust rate and pitch for a warmer human cadence.
          </p>
        </Card>

        {/* ── Profile ────────────────────────────────── */}
        <Card title="Profile">
          <Row label="Display name">
            <input className="input" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
          </Row>
          <Row label="Email">
            <input className="input" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
          </Row>
          <button className="btn btn-sm" onClick={() => push({ title: "Profile saved", body: `${profile.name} · ${profile.email}`, tone: "ok" })}>
            Save profile
          </button>
        </Card>

        </SettingsSection>

        {/* ═════ §5 Operations ═════════════════════════════════════════ */}
        <SettingsSection id="sec-operations" kicker="§5 Operations" title="Integrations &amp; gates" desc="Reports, spec history, cloud billing, cluster stacks, and the kube-linter policy gate.">
          <ReportsAndEmailCard />
          <SpecHistoryCard />
          <CloudBillingCard />
          <ClusterStacksCard />
          <KubeLinterCard />
        </SettingsSection>

        {/* ═════ §6 Reference ══════════════════════════════════════════ */}
        <SettingsSection id="sec-reference" kicker="§6 Reference" title="Shortcuts &amp; about" desc="Keyboard map and product metadata.">
          <Card title="Keyboard shortcuts">
            <div className="settings-shortcuts">
              {[
                ["⌘ K · /", "Command palette"],
                ["g d", "Dashboard"],
                ["g p", "Platforms"],
                ["g e", "Events"],
                ["g o", "Oracle"],
                ["g h", "Healings"],
                ["g x", "Security"],
                ["g a", "Automation"],
                ["g c", "Connectors"],
                ["g v", "Governance"],
                ["g m", "Assets"],
                ["g b", "Observability"],
                ["g n", "Incidents"],
                ["g r", "Recovery"],
                ["g u", "Agents"],
                ["g l", "Portal"],
                ["g w", "Docs"],
                ["g t", "DevTools"],
                ["g y", "Backend"],
                ["g q", "RBAC"],
                ["g s", "Sessions"],
                ["g k", "Keys"],
                ["g i", "Insights"],
                ["g ,", "Settings"],
                ["t", "Toggle theme"],
                ["r", "Refresh"],
                ["[", "Toggle drawer"],
                ["]", "Toggle sidebar"],
              ].map(([k, v]) => (
                <div key={k} className="settings-shortcut">
                  <span className="kbd">{k}</span>
                  <span className="settings-shortcut-label">{v}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="About">
            <div className="settings-about">
              <div><span>Product</span><span>INDRAJĀLA</span></div>
              <div><span>Surface</span><span>AETHER v4</span></div>
              <div><span>Framework</span><span>React 18 · Vite</span></div>
              <div><span>Design</span><span>Glass · Aurora · Hex</span></div>
            </div>
          </Card>
        </SettingsSection>

        {/* ═════ Danger zone ═══════════════════════════════════════════ */}
        <section id="sec-danger" className="settings-danger">
          <div className="settings-danger-text">
            <div className="text-eyebrow" style={{ color: "var(--status-error)" }}>Danger zone</div>
            <div className="settings-danger-title">Reset all local UI preferences</div>
            <div className="settings-danger-desc">Clears theme, motion, density, voice, and conversation history. Server-side data is untouched.</div>
          </div>
          <button className="btn btn-sm btn-danger" onClick={resetUI} disabled={!canManageSettings}>
            <I.refresh width={13} height={13} /> Reset all settings
          </button>
        </section>
      </div>
    </div>
  );
}

/** Section wrapper — kicker / title / description / responsive card grid. */
function SettingsSection({ id, kicker, title, desc, children }: { id: string; kicker: string; title: string; desc: string; children: React.ReactNode }) {
  return (
    <section id={id} className="settings-section">
      <header className="settings-section-head">
        <div className="text-eyebrow">{kicker}</div>
        <h2 className="settings-section-title" dangerouslySetInnerHTML={{ __html: title }} />
        <p className="settings-section-desc">{desc}</p>
      </header>
      <div className="settings-section-grid">{children}</div>
    </section>
  );
}

// ─── Cloud billing (§4 Gate D) ───────────────────────────────────────────────
function CloudBillingCard() {
  const [cfg, setCfg] = useState<{ provider: "aws" | "gcp" | "azure" | ""; primary: string; secondary: string; scope: string; monthly_ceiling_usd: number; enabled: boolean }>({
    provider: "", primary: "", secondary: "", scope: "", monthly_ceiling_usd: 0, enabled: true,
  });
  const [source, setSource] = useState<"stored" | "none">("none");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const c = await api.billingConfig();
      setCfg({
        provider: (c.provider ?? "") as "" | "aws" | "gcp" | "azure",
        primary: c.primary ?? "",
        secondary: c.secondary ?? "",
        scope: c.scope ?? "",
        monthly_ceiling_usd: c.monthly_ceiling_usd ?? 0,
        enabled: c.enabled ?? true,
      });
      setSource(c.source);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const save = async () => {
    if (!cfg.provider) { setMsg("Pick a cloud provider first."); return; }
    setBusy(true);
    try {
      const r = await api.billingConfigSet({
        provider: cfg.provider as "aws" | "gcp" | "azure",
        primary: cfg.primary || undefined,
        secondary: cfg.secondary || undefined,
        scope: cfg.scope || undefined,
        monthly_ceiling_usd: cfg.monthly_ceiling_usd || undefined,
        enabled: cfg.enabled,
      });
      setMsg(r.warning ? `Saved — ${r.warning}` : "Cloud billing configuration saved.");
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

  const labels = {
    aws: { primary: "Access Key ID", secondary: "Secret Access Key", scope: "Region (e.g. us-east-1)" },
    gcp: { primary: "Service Account JSON (paste full contents)", secondary: "(unused)", scope: "Project ID" },
    azure: { primary: "Client ID", secondary: "Tenant ID", scope: "Subscription ID" },
    "": { primary: "Primary credential", secondary: "Secondary credential", scope: "Scope" },
  } as const;
  const fields = labels[cfg.provider || ""];

  return (
    <Card title="Cloud billing (Gate D)">
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`chip ${source === "stored" ? "ok" : "warn"}`}>{source === "stored" ? "credentials stored" : "not configured"}</span>
          <span className="text-xs text-ink-faint">Activate later by filling in your provider credentials. cost_advisor falls back to declared-requests heuristics until then.</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="block">
            <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">Provider</span>
            <select className="input w-full text-sm" value={cfg.provider} onChange={(e) => setCfg((c) => ({ ...c, provider: e.target.value as "aws" | "gcp" | "azure" | "" }))}>
              <option value="">— select —</option>
              <option value="aws">AWS</option>
              <option value="gcp">Google Cloud</option>
              <option value="azure">Microsoft Azure</option>
            </select>
          </label>
          <label className="block">
            <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">Monthly ceiling (USD)</span>
            <input className="input w-full text-sm" type="number" value={cfg.monthly_ceiling_usd} onChange={(e) => setCfg((c) => ({ ...c, monthly_ceiling_usd: Number(e.target.value) || 0 }))} />
          </label>
          <label className="block sm:col-span-2">
            <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">{fields.primary}</span>
            <input className="input w-full text-sm" type="password" autoComplete="new-password" placeholder={cfg.primary === "•••" ? "(unchanged)" : ""} value={cfg.primary} onChange={(e) => setCfg((c) => ({ ...c, primary: e.target.value }))} />
          </label>
          <label className="block">
            <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">{fields.secondary}</span>
            <input className="input w-full text-sm" type="password" autoComplete="new-password" placeholder={cfg.secondary === "•••" ? "(unchanged)" : ""} value={cfg.secondary} onChange={(e) => setCfg((c) => ({ ...c, secondary: e.target.value }))} />
          </label>
          <label className="block">
            <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">{fields.scope}</span>
            <input className="input w-full text-sm" value={cfg.scope} onChange={(e) => setCfg((c) => ({ ...c, scope: e.target.value }))} />
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg((c) => ({ ...c, enabled: e.target.checked }))} />
            <span>Enabled — issue billing-API calls when activated</span>
          </label>
        </div>
        <button className="btn btn-sm btn-primary w-fit" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save billing configuration"}
        </button>
        {msg && <div className="text-xs font-mono break-words text-ink-muted">{msg}</div>}
      </div>
    </Card>
  );
}

// ─── Cluster stacks (deploy-into-cluster wizards) ────────────────────────────
function ClusterStacksCard() {
  const stacks = useQuery({ queryKey: ["sne-stacks"], queryFn: () => api.listStacks().then((r) => r.stacks) });
  const [selected, setSelected] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ["sne-stack", selected],
    queryFn: () => selected ? api.getStack(selected) : Promise.resolve(null),
    enabled: !!selected,
  });

  return (
    <Card title="Cluster stacks — deploy-into-cluster wizards">
      <div className="flex flex-col gap-3 text-sm">
        <div className="text-xs text-ink-muted">
          Well-known stacks (Prometheus / cert-manager / chaos-mesh / OpenTelemetry / metrics-server)
          rendered as ready-to-apply manifests. Ask Nārada to deploy any of them — it'll fetch the
          manifest and chain into kubectl_apply with dry-run + approval. Pure manifest review here
          for advance copy.
        </div>
        <ul className="flex flex-col gap-1">
          {(stacks.data ?? []).map((s) => (
            <li key={s.id}>
              <button
                className={`w-full text-left rounded-lg border px-3 py-2 transition-colors hover:bg-[rgba(120,148,255,.05)] ${selected === s.id ? "border-[var(--sky)]" : ""}`}
                style={{ borderColor: selected === s.id ? "var(--sky)" : "var(--hairline)" }}
                onClick={() => setSelected(selected === s.id ? null : s.id)}
              >
                <div className="font-semibold text-ink-hi">{s.label}</div>
                <div className="text-xs text-ink-muted mt-0.5">{s.description}</div>
                <div className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-faint mt-1">namespace · {s.default_namespace}</div>
              </button>
            </li>
          ))}
        </ul>
        {detail.data && (
          <pre
            className="font-mono text-[.7rem] leading-relaxed max-h-[24rem] overflow-y-auto overflow-x-hidden rounded-lg border px-3 py-2 text-ink-muted"
            style={{ borderColor: "var(--hairline)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}
          >
            {detail.data.manifest_yaml}
          </pre>
        )}
      </div>
    </Card>
  );
}

// ─── kube-linter (§1.5) status ───────────────────────────────────────────────
function KubeLinterCard() {
  const status = useQuery({ queryKey: ["sne-lint-status"], queryFn: () => api.lintStatus(), refetchInterval: 30_000 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const bootstrap = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.lintBootstrap();
      setMsg(r.installed ? `Installed at ${r.path}` : "Could not install (air-gapped? curl missing? network blocked?). Static admission still enforces the constitutional invariants.");
      await status.refetch();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <Card title="kube-linter (§1.5 policy gate)">
      <div className="flex flex-col gap-2 text-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`chip ${status.data?.installed ? "ok" : "warn"}`}>{status.data?.installed ? "installed" : "not installed"}</span>
          {status.data && <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted">v{status.data.version}</span>}
        </div>
        <div className="text-xs text-ink-muted break-words">
          Static analysis runs on every <code>kubectl_apply</code>. Findings flow back to the LLM as
          <code>kube_linter.blocking_findings</code> / <code>advisory_findings</code> so they can be addressed before the cluster sees the change.
        </div>
        <button className="btn btn-sm w-fit" disabled={busy || status.data?.installed} onClick={bootstrap}>
          {busy ? "Fetching…" : status.data?.installed ? "Already installed" : "Auto-fetch kube-linter binary"}
        </button>
        {msg && <div className="text-xs font-mono break-words text-ink-muted">{msg}</div>}
      </div>
    </Card>
  );
}

// ─── Reports & email integration ─────────────────────────────────────────────

function ReportsAndEmailCard() {
  const [status, setStatus] = useState<{ configured: boolean; transport: string; dry_run_dir: string } | null>(null);
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("INDRAJĀLA operational report");
  const [busy, setBusy] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);

  // ─── SMTP config form state ──────────────────────────────────────────
  const [smtp, setSmtp] = useState({
    host: "",
    port: 587,
    secure: false,
    user: "",
    pass: "",
    from: "",
    enabled: true,
  });
  const [smtpSource, setSmtpSource] = useState<"env" | "stored" | "none">("none");
  const [smtpExpand, setSmtpExpand] = useState(false);

  const refreshSmtp = useCallback(async () => {
    try {
      const c = await api.emailConfig();
      setSmtp({
        host: c.host ?? "",
        port: c.port ?? 587,
        secure: c.secure ?? false,
        user: c.user ?? "",
        pass: c.pass ?? "",
        from: c.from ?? "",
        enabled: c.enabled ?? true,
      });
      setSmtpSource(c.source);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { api.emailStatus().then(setStatus).catch(() => undefined); }, []);
  useEffect(() => { void refreshSmtp(); }, [refreshSmtp]);

  const saveSmtp = async () => {
    if (!smtp.host.trim()) {
      setLastResult("Host is required. Leaving empty would keep email in dry-run mode.");
      return;
    }
    setBusy("smtp-save");
    try {
      const res = (await api.emailConfigSet(smtp)) as unknown as { ok: boolean; warning?: string };
      setLastResult(res.warning ? `Saved — ${res.warning}` : "SMTP configuration saved.");
      await refreshSmtp();
      const s = await api.emailStatus();
      setStatus(s);
    } catch (e) {
      setLastResult(e instanceof Error ? e.message : String(e));
    } finally { setBusy(null); }
  };

  const testSmtp = async () => {
    if (!recipient.trim()) { setLastResult("Recipient email required for test."); return; }
    setBusy("smtp-test");
    try {
      const r = await api.emailTest(recipient.trim());
      setLastResult(r.ok ? `Test sent via ${r.transport}${r.dry_run_path ? ` → ${r.dry_run_path}` : ""}.` : `Failed: ${r.error ?? "unknown"}`);
    } catch (e) {
      setLastResult(e instanceof Error ? e.message : String(e));
    } finally { setBusy(null); }
  };

  const download = async (format: "pdf" | "xlsx" | "html") => {
    setBusy(format);
    try {
      const blob = await api.reportGenerate(format, "INDRAJĀLA operational report");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `indrajala-report-${Date.now()}.${format === "html" ? "html" : format}`;
      a.click();
      URL.revokeObjectURL(url);
      setLastResult(`Downloaded ${format.toUpperCase()} report.`);
    } catch (e) {
      setLastResult(e instanceof Error ? e.message : String(e));
    } finally { setBusy(null); }
  };

  const sendReport = async () => {
    if (!recipient.trim()) { setLastResult("Recipient email required."); return; }
    setBusy("send");
    try {
      const r = await api.reportSend({ to: recipient.trim(), subject, formats: ["pdf", "xlsx"] });
      setLastResult(r.ok ? `Sent via ${r.transport}${r.dry_run_path ? ` → ${r.dry_run_path}` : ""}.` : `Failed: ${r.error ?? "unknown"}`);
    } catch (e) {
      setLastResult(e instanceof Error ? e.message : String(e));
    } finally { setBusy(null); }
  };

  const triggerIncident = async () => {
    if (!recipient.trim()) { setLastResult("Recipient email required."); return; }
    setBusy("incident");
    try {
      const r = await api.emailIncidentAlert(recipient.trim(), true);
      setLastResult(r.ok ? `Incident alert sent via ${r.transport}.` : "Send failed.");
    } catch (e) {
      setLastResult(e instanceof Error ? e.message : String(e));
    } finally { setBusy(null); }
  };

  return (
    <Card title="Reports & email">
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`chip ${status?.configured ? "ok" : "warn"}`}>{status?.configured ? "SMTP configured" : "Dry-run mode"}</span>
          <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted">source · {smtpSource}</span>
          <button
            type="button"
            className="btn btn-sm btn-ghost ml-auto"
            onClick={() => setSmtpExpand((v) => !v)}
          >
            {smtpExpand ? "Hide SMTP setup" : "Configure SMTP"}
          </button>
        </div>

        {smtpExpand && (
          <div className="rounded-xl border px-3 py-3 flex flex-col gap-2" style={{ borderColor: "var(--hairline)" }}>
            {smtpSource === "env" && (
              <div className="text-xs text-ink-faint">
                SMTP is currently set via environment variables (INDRAJALA_SMTP_*). Env values override stored config; unset them to use the UI form.
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block text-sm">
                <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">Host</span>
                <input className="input w-full text-sm" placeholder="smtp.example.com" value={smtp.host} onChange={(e) => setSmtp((s) => ({ ...s, host: e.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">Port</span>
                <input
                  className="input w-full text-sm"
                  type="number"
                  placeholder="587"
                  value={smtp.port}
                  onChange={(e) => {
                    const port = Number(e.target.value) || 587;
                    // Auto-correct TLS based on port — 465 = TLS-on-connect, 587 = STARTTLS.
                    setSmtp((s) => ({ ...s, port, secure: port === 465 }));
                  }}
                />
              </label>
              <label className="block text-sm">
                <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">Username</span>
                <input className="input w-full text-sm" autoComplete="off" placeholder="apikey or user@example.com" value={smtp.user} onChange={(e) => setSmtp((s) => ({ ...s, user: e.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">Password / App token</span>
                <input className="input w-full text-sm" type="password" autoComplete="new-password" placeholder={smtp.pass === "•••" ? "(unchanged)" : "password"} value={smtp.pass} onChange={(e) => setSmtp((s) => ({ ...s, pass: e.target.value }))} />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted block mb-1">From</span>
                <input className="input w-full text-sm" placeholder='"INDRAJĀLA" <no-reply@your-domain>' value={smtp.from} onChange={(e) => setSmtp((s) => ({ ...s, from: e.target.value }))} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={smtp.secure}
                  onChange={(e) => setSmtp((s) => ({ ...s, secure: e.target.checked }))}
                />
                <span>TLS on connect (port 465)</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={smtp.enabled} onChange={(e) => setSmtp((s) => ({ ...s, enabled: e.target.checked }))} />
                <span>Enable real delivery</span>
              </label>
            </div>
            {smtp.port === 587 && smtp.secure && (
              <div className="text-xs" style={{ color: "var(--amber)" }}>
                Port 587 uses STARTTLS — uncheck "TLS on connect" (the server still upgrades to TLS, just after the initial handshake).
              </div>
            )}
            {smtp.port === 465 && !smtp.secure && (
              <div className="text-xs" style={{ color: "var(--amber)" }}>
                Port 465 uses TLS-on-connect — check "TLS on connect".
              </div>
            )}
            {smtp.host.toLowerCase().includes("gmail") && smtp.pass && smtp.pass !== "•••" && smtp.pass.length < 16 && (
              <div className="text-xs" style={{ color: "var(--rose)" }}>
                Gmail blocks regular passwords. You need an <b>App Password</b> (16-char) from{" "}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" style={{ color: "var(--sky)", textDecoration: "underline" }}>myaccount.google.com/apppasswords</a> — requires 2FA enabled on the account.
              </div>
            )}
            {smtp.from && !/<[^>]+@[^>]+>/.test(smtp.from) && !/^\S+@\S+\.\S+$/.test(smtp.from) && (
              <div className="text-xs" style={{ color: "var(--amber)" }}>
                FROM should be either a bare email (<code>name@domain</code>) or <code>"Name" &lt;name@domain&gt;</code>. The server will auto-add angle brackets but verify the address is correct.
              </div>
            )}
            <div className="flex flex-wrap gap-2 mt-1">
              <button type="button" className="btn btn-sm btn-primary" disabled={busy !== null} onClick={saveSmtp}>
                {busy === "smtp-save" ? "Saving…" : "Save SMTP config"}
              </button>
              <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={testSmtp}>
                {busy === "smtp-test" ? "Sending…" : "Send test email"}
              </button>
              <span className="text-xs text-ink-faint self-center">Stored at <code>.aether-runtime/smtp.json</code> on the BFF host (mode 0600).</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm btn-primary" disabled={busy !== null} onClick={() => download("pdf")}>
            {busy === "pdf" ? "Generating…" : "Download PDF"}
          </button>
          <button className="btn btn-sm" disabled={busy !== null} onClick={() => download("xlsx")}>
            {busy === "xlsx" ? "Generating…" : "Download Excel"}
          </button>
          <button className="btn btn-sm btn-ghost" disabled={busy !== null} onClick={() => download("html")}>
            {busy === "html" ? "Generating…" : "Preview HTML"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2">
          <input className="input text-sm" placeholder="ops@example.com" value={recipient} onChange={(e) => setRecipient(e.target.value)} aria-label="Recipient email" />
          <input className="input text-sm" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Email subject" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm btn-primary" disabled={busy !== null} onClick={sendReport}>
            {busy === "send" ? "Sending…" : "Email full report"}
          </button>
          <button className="btn btn-sm btn-danger" disabled={busy !== null} onClick={triggerIncident}>
            {busy === "incident" ? "Sending…" : "Email incident alert"}
          </button>
        </div>
        {lastResult && (
          <div className="text-xs font-mono break-words text-ink-muted">{lastResult}</div>
        )}
      </div>
    </Card>
  );
}

// ─── Spec folder history ─────────────────────────────────────────────────────

function SpecHistoryCard() {
  const entries = useQuery({ queryKey: ["spec-entries"], queryFn: () => api.specEntries(undefined, 50).then((r) => r.items), refetchInterval: 15_000 });

  return (
    <Card title="AI work spec (per-platform)">
      <div className="flex flex-col gap-2 text-sm">
        {(entries.data ?? []).length === 0 && (
          <div className="text-xs text-ink-muted">No entries yet. Ask Nārada something operational and the spec gets recorded automatically.</div>
        )}
        <ul className="flex flex-col gap-1 max-h-[20rem] overflow-y-auto pr-1">
          {(entries.data ?? []).map((e) => (
            <li key={e.id} className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--hairline)" }}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">{e.platform_slug}</span>
                <span className="font-mono text-[.66rem] text-ink-faint">{e.created_at.replace("T", " ").slice(0, 19)}</span>
              </div>
              <div className="text-ink-hi text-sm truncate mt-0.5" title={e.title}>{e.title}</div>
              <div className="flex flex-wrap gap-1.5 mt-1">
                <span className="chip">{e.tool_call_count} tool calls</span>
                {e.has_manifest && <span className="chip">manifest</span>}
                {e.provider && <span className="chip">{e.provider}</span>}
                {e.commit_sha
                  ? <span className="chip">commit {e.commit_sha.slice(0, 7)}</span>
                  : <span className="chip" style={{ borderColor: "var(--amber)", color: "var(--amber)" }}>git-ready (no remote)</span>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="panel">
      <div className="panel-h">
        <div>
          <div className="panel-kicker">Settings</div>
          <div className="panel-title">{title}</div>
        </div>
      </div>
      <div className="panel-b flex flex-col gap-3">{children}</div>
    </div>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="setting-row flex items-center justify-between gap-4">
      <span className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted">{label}</span>
      <div className="flex-1 max-w-md">{children}</div>
    </div>
  );
}
