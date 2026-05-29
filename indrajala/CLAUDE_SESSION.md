# INDRAJĀLA — Claude Session Context File
#
# This file is the single source of truth for all planning, decisions, and
# implementation status across sessions. Update it at the end of every session.
# If context compacts or a new session starts, read this file first.
#
# Last updated: 2026-05-29 (session 3)

---

## Product Overview

**INDRAJĀLA** — Sovereign AI-native infrastructure operations platform.

| Layer | Tech | Port |
|---|---|---|
| Rust backend | Axum + LMDB + SQLite | 8443 (HTTPS) |
| BFF (TypeScript) | Express + Node.js | 4317 |
| UI (Next.js) | React + Tailwind + Shadcn | 5173 |
| Grafana | Docker `grafana/grafana:12.0.2` | 3000 |
| Prometheus | Docker `prom/prometheus:latest` | 9090 |
| Node Exporter | Docker `prom/node-exporter:latest` | 9100 |

**Key directories:**
- `indrajala/start.sh` — single-command startup of all services
- `indrajala/ui/aether-server/` — BFF (TypeScript/Express)
- `indrajala/ui/aether/` — Next.js UI
- `indrajala/observability/grafana/` — Grafana dashboards + provisioning
- `indrajala/observability/prometheus/` — Prometheus scrape config
- `indrajala/crates/` — Rust crates

---

## Implementation Status

### ✅ COMPLETED

#### AI Providers & Chat (Narada)
- **Provider catalog** — 18+ providers in dropdown, auto-fills endpoint URL when selected
- **Multiple provider instances** — same provider can be added as openai, openai-2, openai-3
- **Hedged parallel fallback `raceWithHedge<T>`** — starts next provider after 800ms, instantly on error; user never waits >0.8s for fallback
- **OpenRouter** — full integration, free models available (deepseek-r1, llama-3.3-70b, gemini)
- **Custom provider CRUD** — add/test/enable/disable/delete in Settings → Providers
- **Groq model `llama-3.3-70b-versatile`** — added to model dropdown, set as Groq default
- **Provider/model hidden from chat** — no internal details (which model, which provider) shown to user
- **Auto-scroll lag fixed** — uses instant `scrollTop` instead of queued smooth scroll
- **Thinking animation stable** — no more flicker between "Thinking…" and "Thought for Xs"
- **Model routing fixed** — `llama-3.3-70b-versatile` now routes to Groq (not Cerebras); `-versatile` suffix check runs first
- **Execution auto-retry** — when sandbox command fails, auto-analyzes error and retries with fixes (redirect → -L, SSL → -k, not-found → wget, permission → sudo) up to 3 attempts; LLM only sees successful output or exhausted message
- **Web search / KB system prompt** — context-aware: when KB or web results present, AI answers directly, never suggests curl/wget for info retrieval
- **KB UI complete** — Brain icon in Composer opens KB file picker; sidebar panel shows ingested docs with delete; message bubbles show "Recalled from: doc.pdf" citations with `Brain + FileText` chips; `knowledge_recall` SSE event handled

#### Security Gates
- **Semgrep SAST** — Docker `semgrep/semgrep:latest` runs at startup, results at `.aether-runtime/sast-results.json`
- **OWASP ZAP DAST** — Docker `ghcr.io/zaproxy/zaproxy:stable` runs 30s after startup
- **BFF routes** — `GET/POST /api/v1/security/sast`, `GET/POST /api/v1/security/dast`, `GET /api/v1/security/overview`
- **Security gates page** — SemgrepPanel + ZapPanel always visible (no connector needed)
- Skip env vars: `INDRAJALA_SKIP_SAST=1`, `INDRAJALA_SKIP_DAST=1`

#### CI/CD Pipelines
- **AWS CodePipeline** — connector panel with `normalizeAWSCodePipeline()` parser
- **Tekton** — connector panel, reads Kubernetes PipelineRun CRD status
- **Spinnaker** — connector panel, maps `terminal` → `failed`

#### Observability (Prometheus — new this session)
- **Prometheus embedded** — `prom/prometheus:latest` Docker container, starts in `start_prometheus()` in start.sh
- **Node Exporter** — `prom/node-exporter:latest` for host CPU/RAM/disk/network metrics
- **BFF `/metrics` endpoint** — `GET /api/v1/metrics` returns Prometheus text format with:
  - `indrajala_cards_total{severity}` — incident cards by severity
  - `indrajala_cards_by_status_total{status}` — cards by status
  - `indrajala_active_incidents_total` — non-resolved incidents
  - `indrajala_agents_total{status}` / `indrajala_agents_online_total`
  - `indrajala_ai_provider_enabled{provider}` / `indrajala_ai_providers_enabled_total`
  - `indrajala_ai_requests_total{provider}` / `indrajala_ai_errors_total{provider}` (counters)
  - `indrajala_security_findings_total{tool,severity}` — SAST + DAST findings
  - `indrajala_connectors_total{kind}` — connected platform connectors
  - `indrajala_bff_uptime_seconds`
- **Grafana dashboard rewritten** — `indrajala-live.json` now uses Prometheus datasource (uid: `indrajala-prometheus`) with real PromQL, not Infinity plugin
- **Datasource provisioning** — `indrajala.yaml` sets Prometheus as default, removed Infinity
- **Grafana** — upgraded from 11.3.0 → 12.0.2 with `docker pull` on every start, `GF_INSTALL_PLUGINS=""` (Infinity removed)
- **Prometheus config** — `observability/prometheus/prometheus.yml` scrapes BFF (10s), backend (15s), node (15s)
- Skip env: `INDRAJALA_SKIP_PROMETHEUS=1`

#### Sovereign GUI (earlier sessions)
- 5-mode shell: SENTINEL / INVESTIGATE / OBSERVE / HEAL / COMMAND
- SovereignShell, Sidebar, SentinelMode, NotificationCenter
- NeuralLattice (SVG — not R3F yet), ApprovalPanel, EmptyState, CommandPalette
- Geist Mono fonts, sovereign.css design tokens (--sov-* vars)
- All done in `indrajala/ui/aether/src/components/sovereign/`

---

### ⏳ PENDING (not yet implemented)

| # | Task | Details |
|---|---|---|
| 1 | **Auto-capability detection** | When a connector (GitHub, K8s, Prometheus, Jira) is added via `POST /devops/connectors`, auto-trigger relevant actions: GitHub → SAST scan, K8s → namespace discovery, Prometheus → import alerts. Hook goes in `routes/index.ts` at the connector POST handler. |
| 2 | **Execution auto-retry** | When a sandbox command fails (exit_code != 0), auto-retry with fixes: `curl` redirect → add `-L`; SSL error → add `-k`; command not found → try alternative. Currently the BFF just reports failure. Fix in `routes/index.ts` around `executeSandboxCommand()` call (line ~2824). |
| 3 | **Web search answer quality** | System prompt still tells AI to "always provide executable commands" — AI gives curl commands for info queries even when web search already answered it. Need two fixes: (a) update system prompt to say "when web search context provided, answer DIRECTLY, never suggest curl/wget for info retrieval"; (b) web search context injection is correct but AI ignores it due to system prompt priority. |
| 4 | **Model routing bug** | `llama-3.3-70b-versatile` routes to Cerebras instead of Groq. In `routes/index.ts` line ~2913: `selectedModel.startsWith("llama-3.3")` → cerebras. Fix: check for `-versatile` suffix → groq first. |
| 5 | **NeuralLattice 3D (R3F)** | Current implementation is SVG-based. Spec requires Three.js/R3F canvas. |
| 6 | **BrainCore Python split** | `braincore/app/main.py` is 4,806 LOC monolith. Split into `routers/chat.py`, `routers/knowledge.py`, `routers/memory.py`, `routers/voice.py`, `routers/training.py`. |
| 7 | **GraphRAG SurrealDB persistence** | `crates/knowledge-graph` has in-memory bitemporal store but no DB persistence. |

---

## Key Architecture Decisions

### Hedged fallback (raceWithHedge)
- File: `ui/aether-server/src/aiEngine.ts`
- `HEDGE_DELAY_MS = 800` — starts next provider 800ms after no response
- Built-in providers race first, then custom providers in sequence
- No user-visible delay even with 10,000 configured providers

### Prometheus-first observability
- Prometheus is now the single metrics backend — no Infinity plugin needed
- All INDRAJĀLA operational metrics flow: BFF `/metrics` → Prometheus → Grafana
- Node Exporter covers host-level metrics (CPU, RAM, disk, network)
- To add a new metric: add it to the `/metrics` endpoint in `routes/index.ts`

### AI provider routing (chat-stream)
- File: `ui/aether-server/src/routes/index.ts` (line ~2904)
- Model → provider detection by prefix: `gpt-*` → openai, `claude-*` → anthropic, etc.
- BUG: `llama-3.3*` → cerebras (should be → groq for `-versatile` models)
- Provider defaults: groq=`llama-3.3-70b-versatile`, cerebras=`llama-3.3-70b`, sambanova=`Meta-Llama-3.3-70B-Instruct`

### Security scanning
- SAST: Semgrep scans `ui/aether-server/src/` at startup
- DAST: ZAP baseline scan against BFF (port 4317) with 30s startup delay
- Results stored in `.aether-runtime/sast-results.json` and `dast-results.json`
- BFF reads them on demand — no polling needed

### Custom AI providers
- Stored in `ai-engine.json` (AETHER_RUNTIME_DIR)
- All use OpenAI-compatible `/v1/chat/completions` format
- Interface: `StoredCustomProvider` in `ui/aether-server/src/aiEngine.ts`
- Tried after all built-in providers exhaust in fallback chain

---

## File Registry (critical files)

| File | Purpose |
|---|---|
| `indrajala/start.sh` | Startup: Rust backend, BFF, UI, Grafana, Prometheus, SAST, DAST |
| `ui/aether-server/src/routes/index.ts` | All BFF API routes (~4500 lines) |
| `ui/aether-server/src/aiEngine.ts` | AI provider logic, fallback, custom providers |
| `ui/aether-server/src/securityScans.ts` | Semgrep + ZAP result readers and scan triggers |
| `ui/aether/src/app/(dashboard)/narada/page.tsx` | Chat UI (Narada) |
| `ui/aether/src/app/(dashboard)/settings/providers/page.tsx` | AI provider settings UI |
| `ui/aether/src/app/(dashboard)/security-gates/page.tsx` | Security gates page |
| `ui/aether/src/app/(dashboard)/pipelines/page.tsx` | CI/CD pipelines page |
| `observability/grafana/dashboards/indrajala-live.json` | Main Grafana dashboard (Prometheus-based) |
| `observability/grafana/provisioning/datasources/indrajala.yaml` | Grafana datasource provisioning |
| `observability/prometheus/prometheus.yml` | Prometheus scrape config |
| `ui/aether/src/components/aether/markdown-renderer.tsx` | Chat markdown renderer |
| `ui/aether/src/lib/api/client.ts` | Frontend API client |

---

## User Preferences & Rules

- **Never expose internals in chat** — model name, provider, routing decisions must NEVER appear in the Narada chat UI
- **Answers should be direct** — when web search provides context, synthesize a direct answer; never tell user to "run curl" for information they already asked for
- **Auto-heal on failure** — when a command fails, the product should retry with different approaches automatically, not just report failure
- **No delays visible to user** — fallback must be seamless; 800ms hedge is the maximum acceptable provider switch time
- **Everything built-in** — prefer embedding open-source tools (Semgrep, ZAP, Prometheus, Grafana) over asking user to set up connectors
- **TypeScript must be zero errors** — run `npx tsc --noEmit` on both packages after every session's changes

---

## How to Resume a Session

1. Read this file first
2. Check pending tasks table above
3. Run `npx tsc --noEmit` in both `ui/aether-server/` and `ui/aether/` to check health
4. Check `git log --oneline -10` to see recent changes
5. Pick up from pending task #1 (auto-capability detection) unless user specifies otherwise
