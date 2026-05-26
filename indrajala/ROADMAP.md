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

### Phase 2: High-Performance Simulation & Consensus (Current) ✅
- [x] **5-Level Graduated Autonomy Engine:** Graduated escalation (Advisory -> Assisted -> Supervised -> Trusted -> FullAutonomous) with rolling-window Shannon Entropy gaming prevention.
- [x] **Byzantine Fault-Tolerant Consensus Board:** Multi-agent cryptographic signature checks validating agent promotions.
- [x] **Digital Twin Priority Preemption:** Parallel discrete event scheduler managing $10,000$ pods under $1$ second with SHAP explainability trees.
- [x] **eBPF-to-Healing Anomaly Detector:** Sliding-window rolling Z-Score flow metrics identifying DDoS spikes.

### Phase 3: WebAssembly & Edge Intelligence (Q3–Q4 2026) 🚀
- [ ] **Wasm Dynamic Synthesizer:** WebAssembly sandbox allowing automated runtime generation and safe compilation of custom healing primitives.
- [ ] **Decentralized P2P Learning:** Secure, privacy-preserving federated training loops exchanging anonymized weight differentials between air-gapped clusters.
- [ ] **AR/XR holographic Interface:** Immersive WebXR capabilities for monitoring cluster clusters in extended reality environments.
- [ ] **Advanced Multi-Role RBAC:** Structural validation roles (`OWNER`, `ADMIN`, `OPERATOR`, `VIEWER`, `AUDITOR`) with cryptographically sealed permission tokens.

### Phase 4: Quantum-Resistant Key Rotation & HA Cluster (Q1 2027) 🔮
- [ ] **High-Availability Raft Consensus:** Dynamic etcd-backed or embedded Raft multi-master configuration of INDRAJĀLA control planes.
- [ ] **Chassis self-destruct via IPMI:** Low-level BMC hardware integration enabling secure physical overvoltage physical zeroization under chassis intrusion detection.
- [ ] **Quantum-Resistant Key Rotation:** Fully automated, continuous Kyber and Dilithium signature key rotations.

---

## 🛠️ 2. Active Development backlog

### 2.1 BrainCore Python Monolith Split
* **Problem:** `braincore/app/main.py` is a monolithic 4,806 LOC asset combining all endpoints, background model loops, and memory stores.
* **Goal:** Split into dedicated API routers under `app/routers/` to improve maintainability and unit isolation:
  - `routers/chat.py` (FastAPI /chat and /generate endpoints)
  - `routers/knowledge.py` (FastAPI /knowledge and /ingest endpoints)
  - `routers/memory.py` (FastAPI /memory endpoints)
  - `routers/voice.py` (FastAPI /voice endpoints)
  - `routers/training.py` (FastAPI /finetune and LoRA endpoints)

### 2.2 Complete GraphRAG SurrealDB Integration
* **Problem:** `crates/knowledge-graph` manages bitemporal validities in memory but lacks DB persistence.
* **Goal:** Implement the SurrealDB storage adapter inside `crates/storage` to serialize entities, bitemporal facts, and provenance episodes, enabling robust time-travel graph queries across cluster restarts.
