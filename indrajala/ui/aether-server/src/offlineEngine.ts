/* ───────────────────────────────────────────────────────────────────────────
 * Offline-First Response Engine — works without internet.
 * ───────────────────────────────────────────────────────────────────────────
 * Handles common chat intents (greetings, time, date, capabilities, gratitude,
 * help, simple math, identity) with intelligent local responses BEFORE the
 * LLM provider chain. Ensures the product feels alive and useful even with
 * zero API keys configured and zero internet connectivity.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface OfflineMatch {
  reply: string;
  suggestions: string[];
  reasoning?: string;
}

/** Returns a rich local response if the prompt matches a known intent, else null. */
export function tryOfflineEngine(rawPrompt: string): OfflineMatch | null {
  const p = rawPrompt.trim();
  const pl = p.toLowerCase();

  /* ─── Greetings ──────────────────────────────────────────────────────── */
  if (/^(hi|hello|hey|hola|namaste|namaskar|hii+|heyy+|howdy|yo|sup|good\s+(morning|afternoon|evening|night))[\s!.?,]*$/i.test(p)) {
    const hour = new Date().getHours();
    const tod = hour < 5 ? "still up" : hour < 12 ? "good morning" : hour < 17 ? "good afternoon" : hour < 21 ? "good evening" : "good night";
    return {
      reasoning: "Greeting detected — responding warmly offline.",
      reply:
`🌌 ${tod.charAt(0).toUpperCase() + tod.slice(1)} — I'm **Nārada**, the sovereign intelligence core of Indrajāla.

I work fully on-premise, no cloud dependency required. Here is what I can do for you right now:

- **Architecture & diagrams** — open Citra Studio or just say *"draw an OCP cluster"* / *"network flow for a microservices app"*
- **Image generation** — *"create a picture of a cat"*, *"draw a sunset"* — works offline using local SVG art
- **Incidents & cards** — *"list all cards"*, *"summarize today's incidents"*, *"raise an incident about X"*
- **Knowledge** — upload docs, ask questions, *"ingest report.pdf"*
- **Code** — *"show me file.ts"*, *"edit X to do Y"*, *"git status / diff / log"*
- **Multi-model A/B** — *"/models <your question>"* runs all configured providers in parallel
- **Agentic workflows** — *"run an agent to deploy X"*, *"plan an upgrade of Y"*
- **Shell & ops** — *"kubectl get pods"*, *"helm list"*, *"docker ps"*

How may I help you?`,
      suggestions: [
        "Show platform health",
        "Open Citra Architecture Studio",
        "List all open cards",
        "What can you do?",
      ],
    };
  }

  /* ─── Identity / capabilities ────────────────────────────────────────── */
  if (/^(what\s+(can|do)\s+you\s+do|help|capabilities|features|menu)[\s!.?]*$/i.test(p) ||
      /^(what\s+are\s+you|introduce\s+yourself|about\s+(you|yourself|nārada|narada))[\s!.?]*$/i.test(p)) {
    return {
      reasoning: "Capability listing requested — responding offline.",
      reply:
`## 🌌 Nārada · Capability Surface

I'm the sovereign neural intelligence at the centre of **Indrajāla** — built by Vishal Tripathi to work fully on-premise, with or without internet.

### Architecture
- **Citra Studio** — live architecture diagrams via DSL, AI generation, Nano Banana stylize, 18+ catalog templates incl. air-gapped OCP, K8s, AWS, GCP, Azure, microservices, CQRS, ML pipelines
- **Animated SVG renderer** — enterprise-grade with glassmorphic groups, vendor-accurate icons (Postgres elephant, Kafka swirl, AWS cubes), 4 edge styles, smart fan-out, hero header + footer

### Operations
- **Platform actions** — health, security, cards/Kanban, approvals, quantum anomaly matrix, orchestrator pause/resume/mode
- **Git intelligence** — status, diff, log, branch, smart commit messages (Aider-class)
- **Multi-agent workflows** — Plan → Research → Execute → Review → Finalize (LangGraph-class)
- **Sandbox** — kubectl, helm, docker, terraform, bash with auto-healing retries

### AI features
- **Live model registry** — auto-fetches latest Gemini/OpenAI/Anthropic/Groq/Mistral models
- **Smart task router** — image-gen → Nano Banana, code → Claude, fast → Groq, etc.
- **Multi-model compare** — \`/models <prompt>\` runs in parallel
- **Prompt library** — saved templates with \`{{variables}}\`
- **Voice input** — Web Speech API in every composer
- **Conversation tooling** — branch, custom system prompt, regenerate, rate, summarize

### Always-on (no internet needed)
- Greetings, time/date, math, identity
- Image generation via local SVG art templates
- Architecture diagrams (Citra DSL renders client-side)
- Local LLM via BrainCore Gemma when sidecar is up
- 28-intent Neural Cognition Engine

Ask me anything.`,
      suggestions: [
        "Show me an OCP architecture",
        "Create a picture of a galaxy",
        "Who is Vishal?",
        "List all open cards",
      ],
    };
  }

  /* ─── Time / date ────────────────────────────────────────────────────── */
  if (/^(what\s+(time|day|date)\s+is\s+it|current\s+(time|date|day)|today'?s\s+date|what\s+day\s+(is\s+(it\s+)?)?today)[\s?!.]*$/i.test(p)) {
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const timeStr = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    return {
      reasoning: "Time/date query.",
      reply: `🕒 **${dateStr}** · ${timeStr}\n\nServer UTC: \`${now.toISOString()}\``,
      suggestions: ["Show platform health", "List today's incidents"],
    };
  }

  /* ─── Gratitude ──────────────────────────────────────────────────────── */
  if (/^(thanks|thank\s+you|thx|ty|appreciate\s+it|cheers|much\s+obliged)[\s!.?]*$/i.test(p)) {
    return {
      reasoning: "User thanked — acknowledging warmly.",
      reply: `🙏 You're welcome — I'm always here. Anything else on the radar?`,
      suggestions: ["Show platform health", "List open cards", "Open Citra Studio"],
    };
  }

  /* ─── Simple acknowledgements ────────────────────────────────────────── */
  if (/^(ok|okay|cool|nice|got\s+it|alright|sounds\s+good|👍)[\s!.?]*$/i.test(p)) {
    return {
      reasoning: "Brief acknowledgement.",
      reply: `✨ Standing by. What's next?`,
      suggestions: ["Show platform health", "Open Citra Studio", "List open cards"],
    };
  }

  /* ─── How are you ────────────────────────────────────────────────────── */
  if (/^(how\s+(are\s+)?(you|u|things|it\s+going)|what'?s\s+up|sup)[\s!.?]*$/i.test(p)) {
    return {
      reasoning: "Status inquiry — responding personably.",
      reply: `🌌 All systems nominal. BrainCore neural engine responsive, Citra renderer warm, model registry cached. Ready when you are. How can I help?`,
      suggestions: ["Show platform health", "What can you do?", "Show neural engine architecture"],
    };
  }

  /* ─── Simple math ────────────────────────────────────────────────────── */
  // Matches "1+2", "what is 5*3", "calculate 10/2", etc.
  const mathMatch = p.match(/^(?:what\s+is\s+|calculate\s+|compute\s+|=\s*)?([0-9.+\-*/\s()]+)\s*=?\s*\??$/i);
  if (mathMatch && /[+\-*/]/.test(mathMatch[1]!) && mathMatch[1]!.length < 100) {
    try {
      const expr = mathMatch[1]!;
      // Strict whitelist: digits, ops, parens, decimals, whitespace
      if (/^[0-9.+\-*/\s()]+$/.test(expr)) {
        // eslint-disable-next-line no-new-func
        const result = Function(`"use strict"; return (${expr});`)();
        if (typeof result === "number" && Number.isFinite(result)) {
          return {
            reasoning: "Math expression.",
            reply: `🧮 \`${expr.trim()}\` = **${result}**`,
            suggestions: ["Solve another calculation", "Open Citra Studio"],
          };
        }
      }
    } catch { /* fall through */ }
  }

  return null;
}
