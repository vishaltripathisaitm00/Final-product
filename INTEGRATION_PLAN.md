# INDRAJĀLA — Zero-Gap Integration Plan

> Concrete, execution-ready plan to evolve INDRAJĀLA into the fully autonomous,
> quantum-resistant, air-gapped AIOps platform of the 85-feature blueprint by
> porting algorithms and component designs (not foreign-language code) from the
> 76 reference repositories in `github-repo/`.
>
> **Status of this document.** Sections 0–I below are the plan. Two pieces of
> work in it are **already shipped and verified** in this branch:
> - Cleanup pass (partial) — see §C.
> - The `model-router` crate — rebuilt into the unified multi-provider dispatch
>   layer described in §E (`cargo test -p indrajala-model-router` → 16/16 pass).

---

## 0. Current-State Architecture Audit

### 0.1 What INDRAJĀLA is today

A Rust workspace of **37 crates** (38 directories — `crates/skills/` is a data
folder, not a crate) totalling **~86,700 LOC**, plus a **React 18 SPA**
(`ui/aether`, ~19k LOC TS/TSX) and a **Node BFF** (`ui/aether-server`, ~14.6k
LOC TS). It builds toward a single static binary; today it still depends on a
Python ML sidecar and MongoDB.

### 0.2 Stack in use vs. blueprint target

| Layer | Current | Blueprint target | Action |
|---|---|---|---|
| Rust edition | 2021 | 2021/2024 | Keep 2021; opt into 2024 after toolchain bump |
| Async runtime | tokio 1, axum 0.8, hyper 1 | same | OK |
| Embedded KV | heed 0.22 (LMDB) | heed | OK |
| SQL | rusqlite 0.32, sqlx 0.8 | embedded-only | Keep rusqlite; drop external pg |
| Multi-model DB | **absent** | SurrealDB (SQL+vector+graph+doc) | **Add `surrealdb` / `turso`** |
| K8s | kube 0.98, k8s-openapi 0.24 (v1_30) | latest | Bump to k8s 1.31+ openapi |
| Local ML | burn 0.14, linfa 0.7 + **Python `braincore/app`** | Burn only, no Python | **Port Python → Rust/Burn** |
| PQC | pqcrypto-kyber 0.8, pqcrypto-dilithium 0.5 | ML-KEM-1024 / ML-DSA-65 | Migrate to `ml-kem`/`ml-dsa` RustCrypto FIPS crates |
| LLM transport | reqwest 0.13, rustls 0.23 | same | OK |
| UI framework | React 18.3, Vite 5.3, Tailwind 3.4 | React 19, Tailwind v4, Vite 6+ | **Upgrade — see §G** |
| UI state/data | zustand 4.5, TanStack Query 5.51, framer-motion 11 | + legend-state, motion | **Add libs — see §G** |
| UI charts/3D | three 0.166, custom canvas | nivo, tremor, visx, three | **Add libs — see §G** |
| BFF datastore | **Mongoose / MongoDB**, pg 8 | none (SurrealDB in-binary) | **Remove Mongo + pg** |

### 0.3 Crate maturity (by LOC, a proxy — not a quality score)

| Tier | Crates |
|---|---|
| **Mature (>3k LOC)** | `web` 27k · `agents` 12.9k · `core` 6.7k · `narada` 4.5k · `terminal` 3.8k · `storage` 3.6k · `oracle` 3.2k · `predict` 3.0k |
| **Developing (1–3k)** | `security` 2.4k · `gpu` 2.4k · `adapters` 2.2k · `learning` 2.2k · `healing` 1.7k · `reporting` 1.2k · `hardening` 1.1k · `cli` 1.0k |
| **Stub / thin (<1k)** | `wasm-analytics` 937 · `sandbox` 846 · `p2p` 622 · `narada_local` 592 · **`model-router`** (was 505 → now ~1,150 ✅) · `hardware` 469 · `braincore` 403 · `evidence` 383 · `verification` 310 · `diagram` 284 · `platform-adapters` 263 · `orchestrator` 209 · `security-auditor` 155 · `mcp-gateway` 149 · `resilience` 125 · `edge` 125 · `self_update` 122 · `benchmarks` 90 · `coverage` 83 · `conformance` 75 · `state-observer` 56 |

### 0.4 Crates the blueprint requires that **do not exist yet**

`knowledge` (web crawl), `rag` (embedded vector search), `platform-registry`
(dynamic WASM adapters), `installer` (self-install/air-gap), `automation`
(cron/jobs), `diagnostics` (must-gather/sosreport). These must be created.

### 0.5 Headline maturity findings

- **Two competing LLM routers.** `model-router` held only routing *logic* (no
  dispatch); `agents/indrajala/` held a working dispatcher hardcoded to exactly
  3 providers, no local fallback, no cost tracking. **Resolved in §E.**
- **Orchestrator is a 209-LOC stub** — no real multi-agent coordination.
- **MCP gateway is a 149-LOC stub** — INDRAJĀLA is not yet a usable MCP server.
- **state-observer (56 LOC)** — Kubernetes informers essentially unimplemented.
- **Python sidecar.** `braincore/app/` (`dspy_pipeline.py`, `federated_client.py`,
  `tfhe_verifier.py`, …) contradicts the single-binary, air-gapped goal.
- **BFF persistence** uses MongoDB — blueprint mandates SurrealDB in-binary.
- **UI is 1–2 major versions behind** the blueprint on every front-end library.

---

## A. Executive Summary

INDRAJĀLA already has strong bones: a 27k-LOC `web` server (Axum + SSE/WS), a
12.9k-LOC `agents` crate with a real ReAct loop (`react.rs`, `reasoning.rs`,
`self_healing.rs`), mature `core`, `storage`, `narada`, and `oracle` crates. The
gap to the blueprint is concentrated in **orchestration, platform breadth,
sandboxing, the MCP surface, predictive ML, and the front-end**.

The approach is **port patterns, not code**: study each reference repo's
algorithm/architecture and re-implement it natively in Rust or TypeScript inside
the existing crate structure. Nothing from Python/Go is copied.

Highest-leverage ports:

| Capability | Primary source repos | Target crate |
|---|---|---|
| Multi-provider model routing ✅ done | (designed in-house, §E) | `model-router` |
| Multi-agent ReAct swarm | `swarm`, `langgraph`, `crewai`, `autogen` | `orchestrator` + `agents` |
| Anomaly detection / forecasting | `caravela`, `linfa`, `scanopy` | `predict` |
| MicroVM / sandbox execution | `microsandbox`, `firecracker-sdk`, `fctools`, `kuasar` | `sandbox` |
| MCP server | `rmcp`, `turbomcp`, `pulseengine-mcp` | `mcp-gateway` |
| Dynamic WASM adapters | `plugy` | `platform-registry` (new) |
| K8s informers / diagnostics | `kubewall`, `troubleshoot`, `KubeHeal` | `state-observer`, `diagnostics` (new) |
| Embedded multi-model DB | `surrealdb`, `turso` | `storage` |
| Offline RAG + live crawl | `leann-core`, `spider-rs` | `rag` (new), `knowledge` (new) |
| Front-end rebuild | `shadcn-ui`, `radix-ui`, `tremor`, `nivo`, `visx`, `legend-state`, `motion` | `ui/aether` |
| Chaos / load validation | `litmus`, `karga` | `resilience` |
| Security (PQC/OPA/Vault/TLS/SSO) | `pqc-combo`, `libQ`, `opa-rs`, `vaultrs`, `tokio-rustls-acme`, `ldap3` | `security` |
| Air-gap deploy & registry | `zarf`, `container_registry-rs` | `installer` (new) |

---

## B. Capability Gap Analysis

`Have` = working · `Partial` = stub/incomplete · `Gap` = absent.

| Capability cluster | State | Top source repos | Specific component to extract |
|---|---|---|---|
| Universal platform connectivity & dynamic adapters | Partial (`adapters` 2.2k, `platform-adapters` 263) | `plugy`, `kubewall`, `KubeHeal` | `plugy`'s WASM plugin host + capability model; `kubewall`'s multi-distro client config; one normalized resource graph (UIL) |
| Autonomous agentic loops | Partial (`agents` mature, `orchestrator` stub) | `swarm`, `langgraph`, `crewai`, `autogen` | `swarm` Planner→Executor→DomainAgent→Critic loop; `langgraph` graph state machine + checkpointing; `crewai` role/task model |
| Real-time anomaly detection & prediction | Partial (`predict` 3k) | `caravela`, `linfa`, `scanopy` | Isolation Forest (`caravela`/`linfa-ensemble`); Holt-Winters + linear regression (`linfa-ts`); Markov crash-loop model; seasonal decomposition |
| Knowledge retrieval (web + offline RAG) | Gap (`knowledge`,`rag` absent; `oracle` has TF-IDF) | `spider-rs`, `leann-core` | `spider-rs` async crawler + MCP tool surface; `leann-core` graph-based ANN vector index for offline Knowledge Packs |
| Self-healing & VE testing | Partial (`healing` 1.7k, `sandbox` 846) | `microsandbox`, `firecracker-sdk`, `Uffizzi`, `litmus`, `karga` | `microsandbox` microVM exec model; `firecracker-sdk`/`fctools` VM lifecycle; `Uffizzi` ephemeral-cluster concept; `litmus` chaos experiment schema; `karga` load profiles |
| Security (PQC, OPA, SSO, Vault, TLS) | Partial (`security` 2.4k, `hardening` 1.1k) | `pqc-combo`, `libQ`, `opa-rs`, `vaultrs`, `tokio-rustls-acme`, `ldap3` | ML-KEM/ML-DSA combos; `opa-rs` Rego evaluation; `vaultrs` secret backend; ACME auto-TLS; `ldap3` bind/search |
| MCP server | Partial (`mcp-gateway` 149) | `rmcp`, `turbomcp`, `pulseengine-mcp`, `lumino-mcp-server` | `rmcp` official protocol types + transport; `turbomcp` ergonomic tool macros; stdio + SSE transports |
| Embedded multi-model DB | Gap | `surrealdb`, `turso`, `heed` | `surrealdb` embedded engine (SQL+vector+graph+doc) to replace Mongo/Chroma/pg; `turso` as a lighter SQLite path |
| High-performance dashboard | Partial (React 18, custom canvas) | `shadcn-ui`, `tremor`, `nivo`, `visx`, `legend-state`, `motion`, `assistant-ui`/`react-o11y` | shadcn/radix primitives; `tremor` KPI/charts; `nivo` Canvas charts (60fps @ 10k pts); `legend-state` fine-grained reactivity; `react-o11y` span/trace viewer |
| Automation & operational tasks | Partial (`reporting` 1.2k; `automation` absent) | `turnkeeper`, `background-jobs` | `turnkeeper` cron scheduler; durable job queue; ticket/notification adapters in BFF |
| Deployment & self-sufficiency | Partial (`self_update` 122, `installer` absent) | `zarf`, `container_registry-rs` | `zarf` air-gap bundle/package model; `container_registry-rs` embedded OCI registry |

---

## C. Cleanup Manifest

**Already executed in this branch** (git-tracked, recoverable):

| Removed | Reason |
|---|---|
| `main.py` | Stale Kaggle-GPU ngrok bridge; **contained a hardcoded ngrok auth token** — rotate that token. Contradicts air-gapped single-binary goal. |
| `indrajala_animated_logo.html` | Legacy standalone HTML, referenced only by docs. |
| `VOICE-AGENT-DEMO.html` | Legacy standalone HTML demo, referenced only by docs. |

**Recommended next removals** (do with `cargo check` / `tsc` gating each step):

| Target | Reason |
|---|---|
| `braincore/app/` + `dspy_pipeline.py`, `federated_client.py`, `tfhe_verifier.py`, `requirements*.txt`, `Dockerfile` | Python ML sidecar — port to Rust/Burn in `braincore` crate, then delete. Until ported, keep but isolate. |
| `run_remote.sh` | Remote-GPU dev harness; now references the deleted `main.py`. |
| Committed `*.pyc` (`braincore/app/__pycache__/`) | Build artifacts must never be tracked; add to `.gitignore`. |
| `tmp_repos/` | Scratch clones of reference repos — confirm no in-progress work, then remove (the canonical copies live in `github-repo/`). |
| BFF `mongoose` + `pg` dependencies and their model files | MongoDB/Postgres replaced by embedded SurrealDB; 2 BFF files import mongoose. |
| `VOICE-AGENT-DEMO`/legacy `.md` sprawl (`FINAL-SUMMARY.md`, `PROJECT-COMPLETION.md`, `PHASE-2-GUIDE.md`, …) | Consolidate ~30 root `.md` files into `docs/`; keep `README`, `ARCHITECTURE`, `API`, this plan. |
| Redundant UI views (see §G panel-consolidation map) | 21 views collapse to 8 Spaces; the deleted views are the "mess" the brief calls out. |

> Do **not** delete `crates/skills/` — it holds k8s skill/prompt data, not code.

---

## D. Component-by-Component Integration Blueprint

For each crate: source → what to port → how to integrate → security note.

### `core`
Keep. Add a typed `UilGraph` (Universal Infrastructure Language) model that all
adapters normalize into — one node/edge schema across every platform. No new
deps. Security: UIL nodes carry a provenance + classification tag.

### `storage`
Port the **`surrealdb` embedded engine** behind a `MultiModelStore` trait
(SQL + vector + graph + document). Keep `heed` for hot KV, `rusqlite` for
relational. `turso` is the fallback embedded-SQLite path. New module
`storage/src/surreal.rs`. Security: storage stays inside the layer-6 encrypted
volume; SurrealDB file is sealed by the master key.

### `model-router` ✅ **shipped — see §E**

### `orchestrator` (stub → full engine)
Port the **`swarm` Planner→Executor→DomainAgent→Critic** loop and
**`langgraph`** graph-state-machine + checkpoint pattern. New modules:
`graph.rs` (typed node/edge state machine), `planner.rs`, `critic.rs`,
`domain_agent.rs`. Consumes `model-router` for every LLM call and the
`agents` ReAct primitives. Security: every node transition is OPA-checked
and written to the `evidence` audit log.

### `agents`
Already mature. Refactor `agents/indrajala/fallback.rs` to delegate to
`model-router::Router` (removes the hardcoded 3-provider array). Port
**LLM-as-a-Judge** self-reflection from `crewai`/`autogen` into `reasoning.rs`.

### `mcp-gateway` (stub → real server)
Port **`rmcp`** protocol types + stdio/SSE transports and **`turbomcp`**'s
tool-registration ergonomics. Expose `diagnostics`, `knowledge`, `sandbox`,
`healing` as MCP tools. Security: tools run through the WASM sandbox + OPA.

### `platform-registry` (new crate)
Port **`plugy`**'s WASM plugin host. Adapters are `.wasm` modules with a
capability manifest; loadable at runtime without recompilation. Security:
each plugin gets an explicit capability allow-list; layer-5 WASM sandbox.

### `state-observer` (stub → informers)
Port **`kubewall`**'s informer/watch architecture on `kube-rs`. Stream UIL
deltas over SSE. Security: read-only kubeconfig, no mutating verbs.

### `diagnostics` (new crate)
Port **`troubleshoot`** (support-bundle collectors) and platform-native
must-gather/sosreport invocation. Security: bundles are PQC-signed.

### `knowledge` (new crate)
Port **`spider-rs`** async crawler; expose as MCP tools. Connected-mode only.
Security: egress allow-list + content sanitization before RAG ingest.

### `rag` (new crate)
Port **`leann-core`**'s graph-based ANN index for offline Knowledge Packs.
Security: packs are signed; vectors stored in the encrypted volume.

### `predict`
Port **`caravela`** Isolation Forest (or `linfa-ensemble`), Holt-Winters via
`linfa-ts`, and a Markov crash-loop model. New: `anomaly.rs`, `forecast.rs`,
`markov.rs`. Security: inference is local-only; no data leaves the host.

### `sandbox`
Port **`microsandbox`** microVM exec model + **`firecracker-sdk`/`fctools`**
VM lifecycle; **`kuasar`** gives a unified microVM/container/WASM API.
Security: this *is* layer-5 — every risky shell command runs here first.

### `resilience`
Port **`litmus`** chaos-experiment schema + **`karga`** load profiles. Runs
only against sandbox/ephemeral targets. Security: chaos is OPA-gated and never
touches production without `evidence`-logged approval.

### `healing`
Wire the full pipeline: RCA (`orchestrator`) → plan → `sandbox` test →
`resilience` chaos → backup → approval → apply → auto-rollback. Port
`KubeHeal`'s remediation catalog. Security: layer-7 audit on every step.

### `security`
Migrate PQC to RustCrypto **`ml-kem`/`ml-dsa`**; port **`opa-rs`** Rego
evaluation, **`vaultrs`** secret backend, **`tokio-rustls-acme`** auto-TLS,
**`ldap3`**/OIDC SSO. This crate owns layers 1–4 + 6.

### `evidence`
Port a STARK prover for ZK compliance proofs; PQC-sign every audit record.

### `installer` (new crate)
Port **`zarf`**'s air-gap bundle model + **`container_registry-rs`** embedded
OCI registry; self-install as systemd/launchd service.

### `automation` (new crate)
Port **`turnkeeper`** cron scheduler over a durable `background-jobs` queue.

### `braincore`
Port the Python `braincore/app` pipeline to Rust/Burn; implement
`model-router::LocalEngine` so the router's local fallback is real GGUF
inference. Security: graceful CPU degradation via Burn NdArray.

---

## E. Multi-Model AI Router Design — ✅ SHIPPED

Built this session in `crates/model-router/` (16/16 tests pass). It replaces
both the routing-only stub and the hardcoded 3-provider dispatcher.

### Modules
| File | Responsibility |
|---|---|
| `lib.rs` | `Provider` (7: Groq, Cerebras, SambaNova, OpenRouter, OpenAI, Anthropic, Local), capability matrix, task classification, role selection, fallback-chain builder, ensemble voting, `PromptRegistry` |
| `dispatch.rs` | Provider-agnostic `ChatMessage`/`CompletionRequest`/`CompletionResponse`; `ApiStyle` (OpenAiCompatible · Anthropic · Local); per-provider `ProviderEndpoint`; `dispatch_once` — formats + sends + parses; `LocalEngine` trait |
| `router.rs` | `Router` — endpoint registry, fallback walk, per-model latency/token/cost metrics |

### How it satisfies §E requirements
- **Local GGUF via Burn/`braincore`** — `LocalEngine` trait; `braincore` implements it and is registered with `Router::with_local(...)`. No dependency from `model-router` onto the model runtime.
- **Cloud APIs** — Groq, OpenRouter, SambaNova, Cerebras, OpenAI (one OpenAI-compatible adapter) + Anthropic (Messages API adapter). Keys from `*_API_KEY` env or set at runtime.
- **Automatic fallback** — `complete()` classifies the query, then walks `[primary, …fallback_chain, Local]`; the local engine is always the terminal candidate, so an offline/degraded answer is always reachable.
- **Latency & cost tracking** — `ModelMetrics` per `ModelRef` (calls, failures, latency, tokens, estimated USD); `metrics_snapshot()` / `total_cost_usd()` feed the cost dashboard. Local inference is always $0.
- **Prompt formatting adapter per provider** — the `ApiStyle` split *is* the adapter (system-prompt lifting for Anthropic, `choices[]` vs `content[]` parsing).
- **ReAct / MCP integration** — `orchestrator` calls `Router::complete`; `RoutedCompletion.attempts` gives the ReAct trace exactly which providers were tried and why each fell back.

### Remaining for §E (next session)
Token-level **streaming** (`complete_stream` over SSE) for live thought
rendering, and wiring `agents/indrajala/fallback.rs` to delegate here.

---

## F. Autonomous Agentic Engine Blueprint

`orchestrator` + `agents` + `narada` combine into the ReAct engine:

1. **Planning** — `orchestrator::planner` decomposes the goal into a typed
   `OrchestrationPlan` (the `swarm` Planner pattern; already partially present).
2. **Execution** — spawn Domain Agents (network, storage, mesh, security) as
   `langgraph`-style graph nodes; each is a bounded ReAct loop from
   `agents/react.rs`.
3. **LLM-as-a-Judge** — `agents/reasoning.rs` Critic scores each tool result;
   low confidence → retry with a stronger `ModelRole` via `model-router`.
4. **Tools** — web search (`knowledge`), sandbox exec (`sandbox`), DB queries
   (`storage`), anomaly detection (`predict`), all surfaced via `mcp-gateway`.
5. **Memory** — `agents/memory.rs` + the existing Layered Context Budget System;
   episodic memory persisted to SurrealDB.
6. **Streaming** — every plan step, thought, tool call, and attempt streams to
   the UI over SSE (the `web` crate already has the SSE plumbing).

Each graph transition is OPA-checked and `evidence`-logged; budgets
(`Budget` in `orchestrator`) cap planner/executor/reviewer iterations.

---

## G. Dashboard & UI Integration Plan

### G.1 Stack modernization — ✅ SHIPPED & VERIFIED

Done this session. `ui/aether` `npm run build` + `npm run typecheck` both green.

| Package | From | To (shipped) |
|---|---|---|
| react / react-dom | 18.3 | **19.2.6** |
| vite | 5.3 | **8.0** (rolldown) |
| @vitejs/plugin-react | 4.3 | **6.0** |
| tailwindcss | 3.4 | **4.3** (`@tailwindcss/postcss`) |
| typescript | 5.5 | **6.0** |
| @tanstack/react-query | 5.51 | **5.100** |
| zustand | 4.5 | **5.0** |
| framer-motion | 11.3 | **12.39** |
| @react-three/fiber / drei | 8 / 9 | **9.6 / 10.7** (+ three 0.184) |
| react-router-dom | 6.24 | **7.15** |
| **new** | — | `@legendapp/state` 2.1, `web-vitals` 5.2 |

Migration notes (executed): Tailwind v4 via the official `@tailwindcss/upgrade`
codemod — `tailwind.config.ts` converted to a CSS-first `@theme` block in
`src/styles/index.css`, utility-class renames applied across 36 files,
`autoprefixer` dropped. `baseUrl` removed from `tsconfig.json` (TS6 deprecation;
`paths` resolves relative to the config). Vite 8/rolldown requires the function
form of `manualChunks` — `vite.config.ts` updated. Four React 19 type fixes:
`NodeJS.Timeout`→`ReturnType<typeof setInterval>`, three `RefObject<T>`→
`RefObject<T | null>`.

**Still to add when wired (§G.3):** shadcn-ui primitives (radix-ui),
`@tremor/react`, `@nivo/*`, `@visx/*` — deferred until the Space rebuild uses
them, to avoid unused dependencies and React-19 peer churn.

### G.2 Panel consolidation — 25 nav entries → 8 Spaces — ✅ SHIPPED

Done this session. The 25-item Rail is now 8 Spaces; every working view is
preserved and reachable as a sub-tab. Build green.

| Space (route) | Sub-tabs (existing views) |
|---|---|
| **Overview** `/overview` | Cockpit (`Dashboard`) |
| **Infrastructure** `/infrastructure` | Platforms · Assets · Observability · Events |
| **Operations** `/operations` | Healings · Incidents · Automation · Recovery |
| **Intelligence** `/intelligence` | Oracle · Insights · Agents · Local AI (`BrainCore`) |
| **Security** `/security` | Posture · Access (RBAC) · Keys · Sessions |
| **Connectors** `/connectors` | Integrations · Backend · Portal |
| **Governance** `/governance` | Controls · Docs · DevTools |
| **System** `/system` | Settings · Terminal |

Implementation: a single `src/lib/spaces.tsx` registry is the source of truth;
`src/components/SpaceView.tsx` is a generic tab shell; `App.tsx`, `routes.ts`
(Rail/Palette/TopBar), and RBAC gating are all generated from it. Every legacy
path (`/dashboard`, `/oracle`, `/ai/*`, …) redirects to its new Space/tab, so
old links and internal `navigate()` calls keep working. `PlatformDashboard`
stays a standalone `/platforms/:id` detail route. `BrainCore` was made
route-relative so it embeds as the Intelligence "Local AI" tab.

**Next (visual layer):** port shadcn/radix primitives + `tremor`/`nivo` charts
into `components/ui/`, then restyle each Space per `redesign-gui.md` tokens.
The IA is now clean; this is pure presentation polish on top.

### G.3 Component primitives — ✅ FOUNDATION SHIPPED

`ui/aether/src/components/ui.tsx` now provides a token-driven, shadcn-pattern
primitive set — `Card`/`CardHeader`/`CardTitle`/`CardBody`, `PageHeader`,
`Badge`, `Button`, `StatCard`, `Skeleton`, `EmptyState`, and a `cn()` helper —
all built on the Tailwind v4 `@theme` tokens. `SpaceView` uses them for a
polished segmented-control tab bar. Views restyle incrementally by swapping
hand-rolled surfaces for these primitives.

Chart libraries (`@tremor/react`, `@nivo/*`) were intentionally **deferred**:
`@tremor/react` still carries React 18 peer ranges that conflict with React 19,
and the codebase already ships working chart components (`Sparkline`,
`StreamChart`, `ResourceHeatmap`, `Ring`). Adopt `@nivo/*` (React-19-ready) when
a Space needs a chart the existing components don't cover.

Reference sources to draw further primitives from:

| Need | Source repo | Files |
|---|---|---|
| Primitives (Button, Dialog, Tabs, Select, Tooltip…) | `shadcn-ui` + `radix-ui` | `components/ui/*.tsx` |
| KPI tiles, bar/area/donut | `tremor` | wrap as `components/charts/*` |
| 60fps Canvas charts (10k+ pts) | `nivo` (Canvas variants) | heatmaps, timelines |
| Custom viz primitives | `visx` | topology, sparklines |
| Agent span/trace view | `react-o11y` / `assistant-ui` | `OracleSidebar` trace panel |
| Terminal | `xterm.js` (already used) | keep |

### G.4 Real-time data flow

- **REST** → TanStack Query (cache, retry, background refresh).
- **SSE** → native `EventSource` from the Rust `web` crate for agent thoughts,
  tool calls, plan steps, anomaly events.
- **High-frequency metrics** → `legend-state` observables for fine-grained,
  render-cheap updates feeding `nivo` Canvas charts at 60fps.
- **`OracleSidebar`** renders the `RoutedCompletion.attempts` trace + span
  timeline from `react-o11y`, with typewriter streaming.

### G.5 DashboardFactory

`DashboardFactory.tsx` reads the UIL graph for a connected platform and
auto-composes a Space from a layout registry (3D topology, health rings,
sparklines, event timeline) — inspired by `kubewall`/`matdash`. New platforms
get a full dashboard with zero bespoke code.

---

## H. Implementation Roadmap

Sequenced phases with testing gates. (Per direction, no time estimates — order
and gates only.)

| Phase | Work | Gate |
|---|---|---|
| 0 | Cleanup — finish §C removals; port/remove Python sidecar; drop Mongo/pg | `cargo check` workspace + `tsc` BFF pass |
| 1 | `storage` — SurrealDB `MultiModelStore`; migrate BFF off Mongo | Data round-trip tests |
| 2 | `model-router` streaming + `agents` delegates to it ✅ core done | `cargo test -p indrajala-model-router` |
| 3 | `orchestrator` — swarm/langgraph engine; Domain Agents | Plan/verify tests; ReAct e2e on a kind cluster |
| 4 | `mcp-gateway` — real MCP server (rmcp/turbomcp) | Claude Desktop connects + lists tools |
| 5 | `platform-registry` + `state-observer` — WASM adapters, informers | Multi-distro discovery → UIL |
| 6 | `predict` — anomaly + forecasting | Backtest on recorded metrics |
| 7 | `sandbox` + `resilience` + `healing` — full self-heal pipeline | Sandboxed fix → chaos → rollback e2e |
| 8 | `knowledge` + `rag` — crawl + offline Knowledge Packs | Air-gapped RAG answer quality |
| 9 | **UI** — stack upgrade, 8-Space rebuild, DashboardFactory | `npm run build` + Lighthouse/`web-vitals` 60fps |
| 10 | `security` hardening, `evidence` ZK, `installer` air-gap; full audit | 7-layer security audit; single-binary size check |

---

## I. Risk Assessment

| Risk | Impact | Mitigation |
|---|---|---|
| **Leaked ngrok token** in former `main.py` (git history) | Credential abuse | **Rotate the token now**; scrub history with `git filter-repo` if the repo is shared |
| GPU unavailable | Local inference slow | Burn NdArray CPU backend; `model-router` already degrades to `Local` last |
| Large-cluster informer load | state-observer overwhelms API server | Resync windows, field selectors, server-side pagination (`kubewall` pattern) |
| Porting Python ML → Rust/Burn | Accuracy drift vs. DSPy pipeline | Golden-output tests against the Python sidecar before deleting it |
| Free cloud-tier rate limits | Routing churn, latency | Per-model metrics + cost caps; fallback chain; ensemble only for Critical tasks |
| Air-gapped model/Knowledge-Pack updates | Staleness | Signed offline bundles via `zarf`; `installer` verifies PQC signatures |
| **Tailwind v3→v4 + React 18→19** | UI build breakage | Migrate behind a branch; `@config` keeps the JS theme; gate on `npm run build` |
| License incompatibility | Cannot ship a port | Audit each repo's license before porting; prefer MIT/Apache-2.0; record provenance |
| Single-binary size budget (~15 MB) | Bloat from SurrealDB/Burn/three assets | `opt-level=z` wasm profile, `strip`, feature-gate heavy crates, lazy-load UI chunks |
| Two-router transition | Behavior change in `agents` | Keep `agents` dispatcher until §H phase 2 delegation is tested side-by-side |

---

## Appendix — Work completed in this branch

- **Cleanup:** removed `main.py` (leaked secret), `indrajala_animated_logo.html`,
  `VOICE-AGENT-DEMO.html`.
- **`model-router`:** rebuilt as the unified multi-provider dispatch layer
  (`dispatch.rs`, `router.rs`, extended `lib.rs`); 7 providers, 3 API styles,
  fallback chain, pluggable `LocalEngine`, per-model latency/token/cost metrics.
  `cargo test -p indrajala-model-router` → **16 passed**; `orchestrator`
  (downstream consumer) still compiles.
- **UI stack modernization:** every `ui/aether` front-end package upgraded to
  its latest version — React 19.2, Vite 8 (rolldown), Tailwind v4, TypeScript 6,
  router 7, zustand 5, framer-motion 12, R3F 9/drei 10, TanStack Query 5.100,
  plus `@legendapp/state` and `web-vitals`. `npm run build` and `npm run
  typecheck` both green.
- **UI 8-Space consolidation:** the 25-entry Rail collapsed into 8 Spaces
  (`spaces.tsx` registry + generic `SpaceView` shell); routing, navigation, and
  RBAC generated from one source; legacy paths redirect to new locations. All
  21 views preserved as sub-tabs. `npm run build` green.
- **UI primitive library:** `components/ui.tsx` — token-driven primitives
  (Card, PageHeader, Badge, Button, StatCard, Skeleton, EmptyState);
  `SpaceView` restyled with a polished segmented-control tab bar. Build green.
- **"Indra's Net" signature design system:** an original identity (not from
  `redesign-gui.md` — designed fresh). One `:root` override re-skins the whole
  app — indigo-void canvas, electric-indigo primary, thread-gold signature.
  New geometry utilities: `ij-net` (jewel-lattice background), `ij-jewel`
  (panels as cut jewels with facet highlight + gold-glow hover), `ij-tick`
  (instrument registration ticks). Aurora retuned to indigo/violet/gold.
  Build green.
- **`start.sh` hardening:** `npm install` now uses `--legacy-peer-deps` and
  re-runs when any `package.json` changes; the Python BrainCore sidecar is
  best-effort (warns instead of aborting; `INDRAJALA_SKIP_BRAINCORE=1` to skip).
