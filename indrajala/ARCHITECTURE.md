# INDRAJĀLA — System Architecture & Design Specification

This document serves as the **Master Architectural Specification** for INDRAJĀLA. It defines the workspace topology, five structural rings, Python BrainCore sidecar interfaces, SQL migration architectures, and advanced self-healing workflows.

---

## 🪐 1. The 5-Ring Workspace Topology

To ensure modular isolation, strict boundaries, and optimized dependencies, INDRAJĀLA partitions its **56+ Rust crates** across a **5-Ring Structural Topology**:

```mermaid
graph TD
    subgraph Ring 0: Core Foundation
        core[indrajala-core]
        storage[indrajala-storage]
        security[indrajala-security]
    end
    subgraph Ring 1: API & Interfaces
        web[indrajala-web]
        cli[indrajala-cli]
        p2p[indrajala-p2p]
    end
    subgraph Ring 2: Core Intelligence
        narada[indrajala-narada]
        predict[indrajala-predict]
        router[indrajala-model-router]
    end
    subgraph Ring 3: Platform Adapters
        adapters[indrajala-adapters]
        terminal[indrajala-terminal]
        ebpf[indrajala-ebpf-agent]
    end
    subgraph Ring 4: Orchestration & Conformance
        healing[indrajala-healing]
        sandbox[indrajala-sandbox]
        twin[indrajala-digital-twin]
    end

    Ring 0 --> Ring 1
    Ring 1 --> Ring 2
    Ring 2 --> Ring 3
    Ring 3 --> Ring 4
```

### Ring 0: Core Foundation
* **`indrajala-core`:** Defines system-wide configuration primitives, environment loading, and core thread context pools.
* **`indrajala-storage`:** Ultra-fast key-value store using LMDB for transaction logs and SQLite for query indexing and audit logs.
* **`indrajala-security`:** Manages master key validation, anti-tampering (ptrace lock), post-quantum Kyber, and AMD SEV-SNP/Intel TDX attested enclaves.

### Ring 1: API & Interfaces
* **`indrajala-web`:** Integrates the Axum network router, REST endpoints, real-time WebSockets, SSE channels, and GraphQL/gRPC definitions.
* **`indrajala-cli`:** CLI execution parser and scrollable Ratatui terminal dashboard.
* **`indrajala-p2p`:** Optional peer-to-peer federated learning network.

### Ring 2: Core Intelligence
* **`indrajala-narada` & `indrajala-oracle`:** Cognitive reasoning engines executing RAG over local vector databases.
* **`indrajala-predict`:** telemetric forecasting suite executing local LSTM predictions.
* **`indrajala-model-router`:** Carbon-aware dynamic model routing using dynamic multi-objective Pareto scalarization.

### Ring 3: Platform & Telemetry Adapters
* **`indrajala-adapters` & `indrajala-platform-adapters`:** Low-impact controllers scanning GKE, EKS, AKS, vanilla K8s, and Red Hat OpenShift.
* **`indrajala-ebpf-agent`:** BPF-bridge executing sliding-window rolling Z-Score statistical network packet classifications.

### Ring 4: Healing & Orchestration
* **`indrajala-healing` & `indrajala-orchestrator`:** Gated self-healing planners assessing mutual exclusion conflict matrices.
* **`indrajala-sandbox`:** Shadow cluster engine and chaos test harness.
* **`indrajala-digital-twin`:** Priority-based pod preemption scheduler managing up to $10,000$ pods under $1.0$ second.

---

## 🗄️ 2. Database Migration Matrix

INDRAJĀLA implements a secure, Postgres-compatible schema comprising **14 structured database migrations**:

| Migration | Target Schema | Purpose |
| :--- | :--- | :--- |
| **`001_init.sql`** | `platforms` | Registers connected EKS/AKS/GKE clusters and API credentials. |
| **`002_audit_trail.sql`** | `audit_logs` | Storage system for security events and lockouts. |
| **`003_incidents.sql`** | `incidents` | Tracks active cluster anomalies and diagnostic statuses. |
| **`004_remediation.sql`** | `healing_plans` | Persists approved and rollbacked execution payloads. |
| **`005_predictions.sql`** | `telemetry_forecasts` | Tracks LSTM predictions and actual outcome statistics. |
| **`006_knowledge_graph.sql`** | `bitemporal_facts` | Stores temporal facts and provenance episodes. |
| **`007_autonomy_stats.sql`** | `agent_stats` | Tracks agent success rates and Shannon Entropy logs. |
| **`008_ebpf_flows.sql`** | `network_flows` | Indexes statistical packet flow records. |
| **`009_enclave_attests.sql`** | `attestations` | Validates and stores TEE guest measurements. |
| **`010_model_carbon.sql`** | `carbon_metrics` | Evaluates regional grid carbon intensity offsets. |
| **`011_users_rbac.sql`** | `rbac_accounts` | Manages five-layer user permission roles. |
| **`012_wasms.sql`** | `wasm_modules` | Registers synthesized WebAssembly healing primitives. |
| **`013_approvals.sql`** | `approval_tickets` | BFT consensus signatures for actions and graduations. |
| **`014_backups.sql`** | `backup_catalog` | Encrypted transaction logs and snapshot catalog indices. |

---

## 💬 3. BrainCore Sidecar Interface

The **BrainCore** service is a Python-powered sidecar running FastAPI, ChromaDB, and PyTorch models. It acts as the local LLM reasoning host and vector memory store.
* **Bi-temporal RAG Pipeline:** Generates stable fallback embeddings for unstructured documents and ingests web crawled endpoints into the Chroma vector database.
* **Predictive retrainer:** Runs offline LSTM fine-tuning loops over incident history to optimize failure prediction heuristics.
* **Autopilot & Agentic Runtime:** Dynamic LangGraph and AutoGen executors coordinating multi-agent loops to generate advanced remediation plans.
