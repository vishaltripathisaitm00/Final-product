# INDRAJĀLA — Engineering & Product Roadmap

Welcome to the **INDRAJĀLA Roadmap**. This document merges all outstanding AIOps TODOs, future architectural extensions, UI enhancement schedules, and 2026–2027 development timelines into a single, cohesive, and structured canonical roadmap.

---

## 🎯 1. Platform Development Phases

### Phase 1: Core Foundation ✅
- [x] **Universal Infrastructure Adapters:** Native support for Kubernetes, EKS, AKS, GKE, and Red Hat OpenShift.
- [x] **Storage Foundation:** Ultra-fast local transactional state tracking with LMDB and SQLite.
- [x] **Security Framework:** Master key bootloader, TPM 2.0 / YubiKey HSM, post-quantum CRYSTALS-Kyber, and debugger/anti-tamper loops.
- [x] **NĀRADA AI Oracle:** Multi-provider fallback router (Groq, Cerebras, SambaNova) + Tavily/DuckDuckGo web research.
- [x] **HoloNova TUI & GUI:** 3D holographic canvas web dashboard (Three.js/WebGL) + Ratatui Terminal TUI.

### Phase 2: High-Performance Simulation & Consensus ✅
- [x] **5-Level Graduated Autonomy Engine:** Graduated escalation (Advisory -> Assisted -> Supervised -> Trusted -> FullAutonomous) with rolling-window Shannon Entropy gaming prevention.
- [x] **Byzantine Fault-Tolerant Consensus Board:** Multi-agent cryptographic signature checks validating agent promotions.
- [x] **Digital Twin Priority Preemption:** Parallel discrete event scheduler managing $10,000$ pods under $1$ second with SHAP explainability trees.
- [x] **eBPF-to-Healing Anomaly Detector:** Sliding-window rolling Z-Score flow metrics identifying DDoS spikes.

### Phase 3: WebAssembly & Edge Intelligence ✅
- [x] **Wasm Dynamic Synthesizer:** `WasmSynthesizer` in `crates/healing` — validates WASM magic/version, ValidationOnly execution mode, registry, 10 tests. Done 2026-05-31.
- [x] **Decentralized P2P Learning:** `AirGapSyncManager` + `DeltaBundle` (SHA-256 integrity, idempotent import, tamper detection), 8 tests. Done 2026-05-31.
- [x] **AR/XR holographic Interface:** `xr/page.tsx` — Canvas 2D hologram fallback, WebXR `immersive-ar` session, auto-rotation, node legend. Done 2026-05-31.
- [x] **Advanced Multi-Role RBAC:** `crypto_token.rs` — Ed25519 `header.claims.sig` tokens, `TokenBuilder` fluent API, `CryptoPermissionToken::issue/verify`, roles OWNER/ADMIN/OPERATOR/VIEWER/AUDITOR, 8 tests. Done 2026-05-31.

### Phase 4: Quantum-Resistant Key Rotation & HA Cluster ✅
- [x] **High-Availability Raft Consensus:** `EtcdRaft` in `crates/distributed` — etcd v3 HTTP API (CAS txn, KV get/put/delete), leader election, resign, lease renewal, in-process fallback, 10 tests. Done 2026-05-31.
- [x] **Chassis self-destruct via IPMI:** `IpmiZeroizer` in `crates/security/selfdestruct.rs` — ipmitool chassis reset, FRU wipe, SEL clear, PXE boot-once, dry-run mode, `full_zeroize` combines file wipe + BMC reset, 5 tests. Done 2026-05-31.
- [x] **Quantum-Resistant Key Rotation:** `QuantumKeyRotationScheduler` in `crates/security/quantum_crypto.rs` — versioned `RotatedKeyBundle` (Kyber768+Dilithium3), `RotationPolicy`, `on_rotate` callbacks, async `run_loop`, 12 tests. Done 2026-05-31.

---

## 🛠️ 2. Active Development Backlog — All Complete ✅

### 2.1 BrainCore Python Monolith Split ✅
* **Status:** Complete as of 2026-05-31.
* **What was done:** All 43 route handlers extracted from `braincore/app/main.py` into 9 dedicated routers under `app/routers/`:
  - `routers/chat.py` — /chat, /chat/stream, /generate, /embed
  - `routers/knowledge.py` — /knowledge, /ingest/document, /ingest/url, /ingest/kcs, /crawl, /research/run, /knowledge/refresh
  - `routers/memory.py` — /memory/store, /memory/search, /memory/graph, /graph/query
  - `routers/voice.py` — /voice/synthesize, /voice/presets, /voice/batch-synthesize, /voice/oracle-response, /voice/status
  - `routers/training.py` — /training/curate, /training/prompt/optimize, /optimize, /feedback, /finetune/trigger, /finetune/status
  - `routers/agentic.py` — /agentic/plan, /verify, /agent/start, /agent/stream, /agent/respond, /agent/sessions, /agent/session
  - `routers/analyze.py` — /analyze/report
  - `routers/model.py` — /models, /prompt/current, /predict, /model/update, /model/import/ollama
  - `routers/system.py` — /health, /ready, /model/status
* `main.py` reduced from 4,406 → 3,384 lines. Registered via `app.include_router()` with no prefix collision.

### 2.2 Complete GraphRAG SurrealDB Integration ✅
* **Status:** Complete as of 2026-05-31.
* **What was done:** `SurrealGraphStore` in `crates/storage` wraps `SurrealStore` to serialize entities, bitemporal facts, and provenance episodes from `crates/knowledge-graph`. Enables time-travel graph queries across cluster restarts. 12 tests pass.
