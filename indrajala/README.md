# INDRAJĀLA — Universal Infrastructure Platform

Welcome to **INDRAJĀLA** (Indra's Net), the world's first autonomous universal infrastructure management and self-healing orchestration platform. Like the mythical Net of Indra—where every individual jewel reflects the brilliance of all others—INDRAJĀLA connects your platforms, forecasts systemic failures, and triggers BFT-gated self-healing workflows with absolute speed, zero downtime, and complete cryptographic security.

---

## 🔮 1. Core Architectural Pillars

### 🧠 1.1 Graduated Autonomy & BFT Consensus
* **Graduated Autonomy Engine:** Promotes and demotes execution agents across a 5-level graduation sequence (`Advisory` -> `Assisted` -> `Supervised` -> `Trusted` -> `FullAutonomous`). Incorporates Shannon Entropy scoring over sliding event streams to avoid bot gaming or trivial action cheating.
* **Byzantine Consensus Board:** Board decisions are guarded by cryptographically attested peer voter signatures requiring at least 2 distinct peer endorsements to finalize graduations.

### ⚡ 1.2 Digital Twin & Priority Preemption
* **Sub-Second Scheduling Simulator:** Evaluates resource placements for up to $10,000$ pods in less than $1.0$ second. Supports full taint/toleration modeling, node anti-affinity constraints, and priority-based preemption to evict lower-priority pods when headroom is scarce.
* **SHAP Explainability Logs:** Generates real-time, trace-level counterfactual explanations explaining exactly why scheduling placements succeed or fail.

### 🛡️ 1.3 Absolute Systemic Hardening
* **TPM 2.0 / HSM Cryptographic master Keys:** Integrates 512-bit Ed25519 signatures, post-quantum secure CRYSTALS-Kyber key exchanges, and hardware-backed credential vaults.
* **Intrusion Chassis & Tamper Loop:** Monitors physical and runtime debugger interfaces (GDB/ptrace), initiating a 7-pass irreversible DOD-grade memory zeroization countdown upon breach detection.

---

## 📂 2. Enterprise Workspace Topology

INDRAJĀLA is designed as a unified monorepo encompassing **56+ workspace crates** (~104,000 Rust LOC), a Python-powered **BrainCore** intelligence sidecar (~9,600 LOC), and a premium **Aether WebUI** (~30,000 TypeScript LOC).

```
indrajala/
├── crates/                    # 56-member Rust workspace
│   ├── core, storage, security, cli      # Foundation
│   ├── web (28K LOC)                     # Axum REST + GraphQL + gRPC + WS + SSE + MCP
│   ├── adapters, platform-adapters       # K8s/EKS/AKS/GKE/OpenShift, PTY terminal
│   ├── narada, oracle, predict, agents   # AI / RAG / forecasting
│   ├── healing, orchestrator, evidence   # Approval-gated remediation
│   ├── model-router, ai-model-directory-router  # Multi-provider LLM gateway
│   ├── reporting, documentation, hardening      # PDF/XLSX, doc engine, OS hardening
│   ├── security-guard, sandbox, mcp-gateway     # Vuln scan, sandbox runner, MCP
│   ├── knowledge-graph, knowledge, rag          # GraphRAG + vector RAG
│   ├── ebpf-agent, digital-twin, shadow-cluster # Kernel telemetry, simulation
│   └── ...39 more specialized crates
├── braincore/                 # Python FastAPI AI sidecar (~9.6K LOC)
├── ui/aether/                 # React 19 + Vite frontend (~30K LOC)
├── ui/aether-server/          # Node TypeScript BFF (autopilot, vector memory, TTS)
├── deploy/                    # Hardened Dockerfile, Helm Charts, and systemd configurations
└── migrations/                # 14 SQL database migration schemas
```

---

## 🚀 3. Quick Start Deployment

### 3.1 Step 1: Initialize the Master Cryptographic Key
Generate the key file and set your master passphrase env variable:
```bash
# Generate key
indrajala key generate --validity-days 365 --output /etc/indrajala/master.key

# Set master key passphrase
export INDRAJALA_MASTER_PASSPHRASE="your-highly-secure-master-passphrase"
```

### 3.2 Step 2: Launch the Core Daemon Server
Start the Axum Web engine, TTY Terminal listener, and real-time event dispatcher:
```bash
indrajala serve --config /etc/indrajala/config.yaml
```

### 3.3 Step 3: Connect and Scan Your Infrastructure
Initiate low-impact telemetry scans against target Kubernetes platforms:
```bash
indrajala scan kubernetes \
  --api-url https://api.cluster.local:6443 \
  --token $(cat /var/run/secrets/kubernetes.io/serviceaccount/token)
```

---

## 📖 4. Documentation Mapping

Detailed architectural descriptions and runbooks are available inside the target files:
* [**ARCHITECTURE.md**](ARCHITECTURE.md) — Comprehensive design, rings of the workspace, and database migrations.
* [**DEVELOPMENT.md**](DEVELOPMENT.md) — Multi-target compilation pipelines, test suites, and profiling setups.
* [**DEPLOYMENT.md**](DEPLOYMENT.md) — Secure air-gapped installations, cluster scaling guidelines, and recovery protocols.
* [**ROADMAP.md**](ROADMAP.md) — Development backlogs, phase lists, and future research paths.
