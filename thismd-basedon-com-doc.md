
# INDRAJĀLA — Product Remediation & Enhancement Master Prompt

**You are a world‑class Rust systems architect, full‑stack engineer, and technical documentation specialist.** Your task is to remediate the INDRAJĀLA codebase based on a comprehensive audit that has identified critical gaps between documentation promises and actual implementation, code hygiene issues, stub crate bloat, and missing 2026 competitive features. Execute each task precisely, with no ambiguity.

---

## 0. Context — What the Audit Found

The INDRAJĀLA codebase is **substantially larger and more ambitious than its README suggests** — 56 active workspace crates + 2 vendored, ~104K Rust LOC, ~9.6K Python LOC (BrainCore), ~30K TypeScript LOC (Aether UI). The Rust workspace compiles cleanly with zero warnings, has ~1,771 tests, and a well-organized handler/route pattern.

**However, breadth has outpaced depth.** The audit identified:

| Category | Count | Severity |
|----------|-------|----------|
| Stub crates (< 100 LOC) | 15+ | 🔴 High |
| Documentation/reality drift items | 20+ | 🔴 High |
| `config.yaml` defaults disabling security features promised in README | 7+ | 🔴 Critical |
| Empty or near-empty crates shipping as "features" | 6 | 🔴 High |
| Monolithic 4,806-LOC Python file | 1 | 🟡 Medium |
| Missing CI gates (clippy, cargo-audit, Python tests, UI typecheck) | 8+ | 🟡 Medium |
| 2026 table‑stake gaps (GraphRAG, eBPF, OTel) | 3 | 🟡 Medium |
| Root doc sprawl (30+ overlapping markdown files) | 30+ | 🟢 Low-Medium |

---

## 1. Tier 0 — Critical Hygiene (Must Complete First)

### Task 1.1 — Reconcile `config.yaml` with Documentation Promises

The following `config.yaml` values **contradict the README and ARCHITECTURE.md**. Change them immediately:

| Key | Current `config.yaml` Value | Correct Value (per README) |
|-----|---------------------------|---------------------------|
| `security.self_destruct_enabled` | `false` | `true` |
| `security.anti_tamper_enabled` | `false` | `true` |
| `security.max_auth_attempts` | `10` | `3` |
| `security.session_ttl_seconds` | `86400` | `3600` |
| `security.integrity_check_interval_seconds` | `3600` | `60` |
| `security.audit_log_enabled` | `false` | `true` |

Also update `config.example.yaml` to match these secure defaults.

### Task 1.2 — Remove Committed Build Artifacts

Delete these from the repository (do not just add to `.gitignore` — remove from Git history):

- `back-clone/` — entire directory (manual repo snapshot)
- `tmp_repos/pydantic-ai/` — reference fork
- `.coverage` — build artifact
- `target/` — if present outside `.gitignore`
- `.venv/` — if present
- `.pytest_cache/` — if present
- `.braincore/models/` — keep the directory, but ensure only the actual bundled model (gemma-2-2b GGUF) is committed; large model files should be in `.gitignore` with a download script

### Task 1.3 — Strengthen `.gitignore`

Add these patterns to `.gitignore`:

target/
.venv/
.pytest_cache/
.coverage
pycache/
*.pyc
node_modules/
ui/aether/dist/
ui/aether/node_modules/
back-clone/
tmp_repos/
.log
/braincore/.braincore/models/.gguf
!/braincore/.braincore/models/gemma-2-2b-it-Q4_K_M.gguf
text


---

## 2. Tier 0 — Documentation Reconciliation

### Task 2.1 — Consolidate Root Markdown Files

There are **30+ `.md` files** at the repo root. Consolidate them into exactly **5 canonical documents**:

| New File | Absorbs These Existing Files |
|----------|------------------------------|
| `README.md` (rewritten) | `README.md`, `START-HERE.md`, `INDEX.md`, `OVERVIEW.md`, `PROJECT-COMPLETION.md`, `FINAL-SUMMARY.md` |
| `ARCHITECTURE.md` (rewritten) | `ARCHITECTURE.md`, `SYSTEM-MAP.md`, `PHASE2-COMPLETION.md`, `TECH-STACK.md` |
| `DEVELOPMENT.md` (new) | `ENHANCEMENT-LOG.md`, `VERIFICATION-CHECKLIST.md`, `BUILD.md`, `TESTING.md` |
| `DEPLOYMENT.md` (existing, update) | `DEPLOYMENT.md`, `AIRGAP.md`, `SECURITY.md` sections on deploy |
| `ROADMAP.md` (new) | `PENDING-ENHANCEMENTS.md`, `TODO.md`, `AGENTIC_AIOPS_TODO.md` |

Delete all absorbed files after consolidation. Update all internal cross-references.

### Task 2.2 — Update README.md to Reflect Reality

Rewrite README.md with these accurate values:

- **Crate count:** "56+ workspace crates" (not "7 crates")
- **Rust LOC:** "~104,000" (not "3,500")
- **Rust Edition:** "2021" (not "2024" — the README aspirationally calls it "Rust 2024" but `Cargo.toml` says `edition = "2021"`)
- **Python LOC:** "~9,600" (BrainCore sidecar)
- **TypeScript LOC:** "~30,300" (Aether UI)
- **Tests:** "~1,771" (Rust)
- **Route count:** "80+ REST endpoints + 35+ BrainCore endpoints"
- **Default security posture:** accurately reflect the now-corrected `config.yaml` defaults
- **Deployment reality:** "single binary + optional Python AI sidecar + optional Node BFF" (not "single 15 MB binary" — that's the Rust core only)

### Task 2.3 — Update ARCHITECTURE.md

- Replace the "7 crates" diagram with an accurate diagram showing the 5 rings of the workspace (Foundation, API & Interface, Intelligence, Adapters & Platform, Cross-Cutting & Aspirational)
- Add the BrainCore sidecar and Aether UI as first-class architecture components
- Document the 14 SQL migrations and their purposes
- Document the actual config values after remediation
- Remove claims about features that are stub-only (digital-twin, eBPF, governance, shadow-cluster) — or clearly mark them as "Phase 3-4 (planned)"

---

## 3. Tier 0 — Crate Cleanup

### Task 3.1 — Delete or Merge Truly Empty Stubs

These crates have **< 100 LOC and no live callers**. Take the following actions:

| Crate | Current LOC | Action |
|-------|------------|--------|
| `crates/rag` | < 5 | **Delete.** Real RAG lives in `oracle` + BrainCore. Remove from workspace members. |
| `crates/knowledge` | < 5 | **Delete.** Real KB lives in BrainCore ChromaDB + `oracle/knowledge.rs`. Remove from workspace members. |
| `crates/narada_local` | ~10 | **Delete.** Superseded by BrainCore + `model-router`. Remove from workspace members. |
| `crates/ebpf-agent` | < 5 | **Delete.** Empty crate. Re-create when actual eBPF implementation begins. Remove from workspace members. |
| `crates/digital-twin` | ~10 | **Delete.** Phase 4 vision. Re-create when implementation begins. Remove from workspace members. |
| `crates/shadow-cluster` | 70 | **Merge** into `crates/healing` as a submodule until it exceeds 500 LOC. |
| `crates/governance` | 56 | **Merge** into `crates/security` as a submodule. |
| `crates/installer` | 62 | Keep but mark as "Phase 3" in documentation. It's wired to a route. |

### Task 3.2 — Inline Thin Handler Files

These handler files are **< 10 LOC**. Inline them into grouped handler modules or into `routes.rs`:

- `crates/web/src/handlers/orchestrator.rs`
- `crates/web/src/handlers/knowledge.rs`
- `crates/web/src/handlers/rag.rs`
- `crates/web/src/handlers/automation.rs`
- `crates/web/src/handlers/diagnostics.rs`
- `crates/web/src/handlers/installer.rs`
- `crates/web/src/handlers/platform_registry.rs`
- `crates/web/src/handlers/resilience.rs`

Create a single `handlers/misc.rs` that groups all of these. Update `routes.rs` imports.

### Task 3.3 — Update Workspace Cargo.toml

After deletions and merges, update the root `Cargo.toml` workspace members list to remove the deleted crates. Run `cargo check --workspace` to confirm clean compile.

---

## 4. Tier 1 — CI & Quality Gates

### Task 4.1 — Expand CI Pipeline

Edit `.github/workflows/ci.yml` to add these steps after the existing `cargo test` step:

1. **Clippy (strict):**
   ```yaml
   - name: Clippy
     run: cargo clippy --workspace -- -D warnings

    Security audit:
    yaml

    - name: Install cargo-audit
      run: cargo install cargo-audit
    - name: Security audit
      run: cargo audit --deny warnings

    License compliance:
    yaml

    - name: Install cargo-deny
      run: cargo install cargo-deny
    - name: License check
      run: cargo deny check licenses
    - name: Advisory check
      run: cargo deny check advisories

    Python tests:
    yaml

    - name: Setup Python
      uses: actions/setup-python@v5
      with:
        python-version: '3.11'
    - name: Install Python deps
      run: pip install -r braincore/requirements.txt
    - name: Run pytest
      run: cd braincore && python -m pytest tests/ -v

    UI typecheck:
    yaml

    - name: Setup Node
      uses: actions/setup-node@v4
      with:
        node-version: '20'
    - name: Install UI deps
      run: cd ui/aether && npm ci
    - name: Typecheck UI
      run: cd ui/aether && npx tsc --noEmit

    Fuzz smoke test (2 min):
    yaml

    - name: Fuzz smoke
      run: |
        cd fuzz
        for target in fuzz_targets/*.rs; do
          name=$(basename "$target" .rs)
          timeout 120 cargo fuzz run "$name" -- -max_total_time=60 || true
        done

Task 4.2 — Add SBOM Generation to Release Workflow

Add a step to .github/workflows/release.yml:
yaml

- name: Generate SBOM
  run: |
    cargo install cargo-cyclonedx
    cargo cyclonedx --workspace --all-features --output-format json
    mv cyclone.json indrajala-sbom-${GITHUB_REF_NAME}.json
- name: Upload SBOM
  uses: actions/upload-artifact@v4
  with:
    name: sbom
    path: indrajala-sbom-*.json

Task 4.3 — Create deny.toml

Create deny.toml at the repo root with:
toml

[advisories]
vulnerability = "deny"
unmaintained = "warn"
yanked = "deny"

[licenses]
allow = ["MIT", "Apache-2.0", "BSD-3-Clause", "ISC", "MPL-2.0", "OpenSSL"]
deny = ["GPL-2.0", "GPL-3.0", "AGPL-3.0"]
copyleft = "warn"

[bans]
multiple-versions = "warn"
wildcards = "deny"

[sources]
unknown-registry = "deny"
unknown-git = "warn"

5. Tier 1 — BrainCore Refactoring
Task 5.1 — Split braincore/app/main.py (4,806 LOC) into Routers

Create this structure:
text

braincore/app/
├── main.py                  # App creation, middleware, startup/shutdown (≤ 200 LOC)
├── routers/
│   ├── __init__.py
│   ├── agentic.py           # /agent/*, /agentic/* endpoints
│   ├── chat.py              # /chat, /chat/stream, /generate
│   ├── knowledge.py         # /knowledge/*, /ingest/*, /crawl, /research
│   ├── memory.py            # /memory/*, /graph/*
│   ├── voice.py             # /voice/*
│   ├── training.py          # /training/*, /finetune/*, /optimize, /feedback
│   ├── model.py             # /model/*, /models, /predict
│   ├── analyze.py           # /analyze/*
│   └── system.py            # /health, /ready, /model/status
├── agent_engine.py          # (keep, already separate)
├── rag.py                   # (keep)
├── predictor.py             # (keep)
├── finetune.py              # (keep)
├── lora_job.py              # (keep)
├── tts.py                   # (keep)
├── ollama_import.py         # (keep)
└── updater.py               # (keep)

Move route handlers from main.py to the appropriate router file. Update imports in main.py. Verify all 35+ endpoints still work.
Task 5.2 — Add Type Hints Throughout BrainCore

Ensure every function in every router file has complete Python type hints. Add mypy to the Python CI step:
yaml

- name: Type check Python
  run: cd braincore && mypy app/ --strict

6. Tier 2 — Close 2026 Competitive Gaps
Task 6.1 — Implement GraphRAG in crates/knowledge-graph

The current crates/knowledge-graph is 300 LOC of graph types — not the full GraphRAG that 2026 competitors (Causely, Robusta) offer. Expand it:

    Add dependency: surrealdb (already declared) for graph storage

    Implement graph ingestion from state-observer events:

        Deployment → ReplicaSet → Pod relationships

        Pod → Service → Ingress → Endpoint relationships

        Node → Pod placement relationships

    Implement graph traversal queries:

        blast_radius(resource) — what else is affected if this resource fails?

        dependency_chain(resource) — what does this resource depend on?

        affected_services(node) — which services run on this node?

    Wire into the NĀRADA oracle: before proposing a remediation, the agent queries the graph to validate blast radius

    Wire into the healing pipeline: remediation plans must pass a "blast radius ≤ threshold" check against the graph

Task 6.2 — Implement eBPF Agent in crates/ebpf-agent

Re-create crates/ebpf-agent (deleted in Tier 0 as empty) with a real implementation:

    Add dependencies: aya, aya-log, tokio, kube, tracing

    Compile an eBPF program that attaches TC classifiers to pod network interfaces

    Stream flow events (5-tuple, bytes, packets, direction, pod identity) over gRPC

    Detect anomalies: TCP retransmission spikes, DNS failure bursts, connection-refused floods

    Emit UIL EbpfAnomaly events into the state-observer pipeline

    Surface eBPF metrics in the Aether UI ResourceHeatmap

Task 6.3 — Confirm OpenTelemetry End-to-End

Verify that OTel traces, metrics, and logs flow to a backend:

    Add an integration test that starts a Jaeger container, configures INDRAJĀLA to export to it, makes a request, and asserts a trace appears

    Document the OTel configuration in DEPLOYMENT.md

    Add a /api/health/telemetry endpoint that reports OTel exporter health

7. Tier 2 — Test Coverage Expansion
Task 7.1 — Add UI Tests

Create ui/aether/src/__tests__/ with Vitest + React Testing Library:

    OracleChat.test.tsx — renders messages, streams responses

    DashboardFactory.test.tsx — generates platform dashboard from UIL data

    NotificationCenter.test.tsx — renders notifications, marks as read

Task 7.2 — Add End-to-End Tests

Create tests/e2e/ with real test cases (replace the README-only placeholder):

    tests/e2e/healing_pipeline.rs — pod crash → detect → diagnose → plan → approve → execute → verify

    tests/e2e/oracle_query.rs — user asks "how many nodes?" → agent calls kubectl → returns accurate count

    tests/e2e/document_generation.rs — user requests HLD → document generated with C4 diagrams

8. Summary — Execution Order
Phase	Tasks	Verification
Tier 0 (now)	1.1 config fix, 1.2 remove artifacts, 1.3 gitignore	config.yaml matches README; git status clean
Tier 0 (now)	2.1 consolidate docs, 2.2 rewrite README, 2.3 update ARCHITECTURE	All docs accurate; no contradictory claims
Tier 0 (now)	3.1 delete/merge stubs, 3.2 inline thin handlers, 3.3 update workspace	cargo check --workspace still clean; crate count reduced
Tier 1 	4.1 expand CI, 4.2 SBOM, 4.3 deny.toml	CI passes all new gates
Tier 1 	5.1 split main.py, 5.2 type hints	All BrainCore endpoints work; mypy passes
Tier 2 (1-2 quarters)	6.1 GraphRAG, 6.2 eBPF, 6.3 OTel test	Graph queries return correct blast radius; eBPF detects anomalies; OTel traces visible
Tier 2	7.1 UI tests, 7.2 e2e tests	Tests pass in CI; coverage increases



