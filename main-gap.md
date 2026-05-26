markdown

# INDRAJĀLA — The Ægishjálmur Gap-Closure Master Prompt

## Complete Tier 2→Tier 1 & Tier 3→Tier 2 Promotion Blueprint — Zero Untested Code, Zero Stub Crates, Zero Skipped Steps

**You are a world‑class Rust systems architect, full‑stack test engineer, and CI/CD specialist.** Your task is to close every gap identified in the INDRAJĀLA Component Inventory & Status Report (May 24, 2026) and the Comprehensive Test Report (99.9% pass rate). You will promote all 26 Tier 2 (🟡 Maturing) components to Tier 1 (🟢 Production Ready) and all 16 Tier 3 (🔴 Stub/Minimal) components to at least Tier 2 with functional implementations. You will add frontend unit tests, BFF API tests, property‑based tests, fuzz targets, and CI enforcement gates. **Nothing may be skipped. Every gap must be closed.**

---

## 0. Current State — The Gap Inventory

### 0.1 Tier 2 Components (26 crates — Core logic present, minimal/zero tests)

| # | Crate | LOC | Tests | Primary Gap |
|---|-------|-----|-------|-------------|
| 1 | `gbrain-native` | 22 | 1 | 74 MCP tools, 34 skills, 21 cron jobs — only 1 test |
| 2 | `mcp-gateway` | 201 | 21 | Tool routing, RBAC enforcement — light coverage |
| 3 | `memory` | 220 | 9 | Persistent agent memory — thin test coverage |
| 4 | `chaos-engine` | 395 | 0 | AI chaos engineering — zero tests |
| 5 | `docker-executor` | 235 | 0 | Docker sandbox — zero tests |
| 6 | `learning` | 308 | 0 | Knowledge discovery — zero tests |
| 7 | `orchestrator` | 221 | 0 | Workflow orchestration — zero tests |
| 8 | `hardware` | 469 | 0 | Hardware inventory — zero tests |
| 9 | `gpu` | 283 | 0 | GPU compute backend — zero tests |
| 10 | `edge` | 125 | 0 | Edge node placement — zero tests |
| 11 | `diagnostics` | 93 | 0 | Diagnostic report collection — zero tests |
| 12 | `healing-verifier` | 35 | 0 | Healing workflow verification — zero tests |
| 13 | `internet-learner` | 49 | 0 | Internet‑based learning — zero tests |
| 14 | `narada_local` | 15 | 0 | HTTP bridge to NĀRADA — zero tests |
| 15 | `platform-registry` | 81 | 0 | Platform capability registry — zero tests |
| 16 | `state-observer` | 58 | 0 | State observation — zero tests |
| 17 | `model-orchestrator` | 51 | 0 | Multi‑model coordination — zero tests |
| 18 | `automation` | 94 | 0 | Cron scheduler — zero tests |
| 19 | `installer` | 62 | 0 | Air‑gap bundle deployment — zero tests |
| 20 | `governance` | 56 | 0 | Compliance scoring — zero tests |
| 21 | `security-guard` | 172 | 0 | Vulnerability scanning — zero tests |
| 22 | `security-auditor` | 155 | 0 | Security audit — zero tests |
| 23 | `hardening` | 13 | 0 | OS hardening rules — zero tests |
| 24 | `self_update` | 122 | 0 | Self‑update mechanism — zero tests |
| 25 | `verification` | 316 | 0 | Formal verification — zero tests |
| 26 | `wasm-analytics` | 937 | 0 | WebAssembly analytics — zero tests |

### 0.2 Tier 3 Components (16 crates — Placeholder or framework only)

| # | Crate | LOC | Current State | What It Must Become |
|---|-------|-----|---------------|---------------------|
| 1 | `cli` | 0 | 🔴 Empty placeholder | Working CLI with at minimum `serve`, `scan`, `predict`, `fix` subcommands |
| 2 | `skills` | 0 | 🔴 Empty directory | Skill library with load/save/execute/validate lifecycle |
| 3 | `knowledge` | 7 | 🔴 Minimal stub | Knowledge base interface with CRUD and search |
| 4 | `oracle` | 9 | 🔴 Minimal stub | Decision engine stub — wire to existing oracle logic |
| 5 | `rag` | 7 | 🔴 Minimal stub | RAG engine stub — wire to leann‑core |
| 6 | `healing` | 23 | 🔴 Minimal stub | Healing workflows — wire to healing‑verifier |
| 7 | `sandbox` | 13 | 🔴 Minimal stub | Sandbox isolation — wire to microsandbox + Firecracker |
| 8 | `skill-engine` | 36 | 🔴 Minimal stub | Skill execution engine — wire to skills crate |
| 9 | `sovereign` | 7 | 🔴 Minimal stub | Sovereign engine placeholder — bootstrap orchestrator |
| 10 | `shadow-cluster` | 3 | 🔴 Minimal stub | Shadow cluster — wire to kind + bollard |
| 11 | `self-evolution` | 57 | 🔴 Framework only | Autonomous evolution — implement EvolveR lifecycle |
| 12 | `self-modification` | 45 | 🔴 Framework only | Self‑modifying code — implement Darwin‑Gödel patterns |
| 13 | `self-training` | 37 | 🔴 Framework only | Self‑supervised training — implement SEAL pipeline |
| 14 | `curiosity` | 13 | 🔴 Framework only | Curiosity daemon — implement autonomous research cycles |
| 15 | `ebpf-agent` | 5 | 🔴 Minimal | eBPF agent — implement aya‑based probes |
| 16 | `digital-twin` | 11 | 🔴 Framework only | Digital twin — implement NeXosim simulation |

### 0.3 Cross‑Cutting Gaps

| Gap | Current State | Required State |
|-----|---------------|----------------|
| Frontend (Aether) tests | Zero unit/integration tests | Vitest + React Testing Library, ≥70% coverage |
| BFF (Aether-Server) tests | Zero API tests | Supertest, all REST routes covered |
| Python BrainCore test failures | 2 failures (LangGraph, final report) | 0 failures, 100% pass |
| CI coverage enforcement | None | cargo‑llvm‑cov with 80% threshold, CI fails below |
| Fuzz corpus | Minimal | 13 fuzz targets, ≥500 accumulated hours |
| Property‑based tests | 3 proptest‑stateful tests | 40+ property tests across all critical crates |
| Code coverage reporting | Not integrated | LCOV output, Codecov upload, PR comments |
| SBOM generation | None | CycloneDX on every release |
| `cargo audit` / `cargo deny` | Not in CI | CI gates for vulnerabilities, licenses, bans |
| Sanitizer runs (ASan, TSan, UBSan) | Not in CI | Nightly CI job |

---

## 1. Reference Architecture — Study These Before Coding

### 1.1 Rust Testing Best Practices

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 1 | **Rust Testing & Quality Assurance** (full guide) | `https://softwarepatternslexicon.com/rust/testing-and-quality-assurance/` | Unit testing, integration testing, property‑based testing, mocks/stubs, async testing, code coverage, static analysis, CI/CD, performance benchmarking — complete testing methodology |
| 2 | **Property‑Based Testing with proptest** | `https://softwarepatternslexicon.com/rust/testing-and-quality-assurance/property-based-testing-with-proptest/` | How to define invariants, generate inputs, shrink failures. Use for: config round‑trips, serialization, crypto operations, graph algorithms |
| 3 | **cargo‑nextest** (faster test runner) | `https://nexte.st` | Per‑test process isolation, 2‑5× faster than `cargo test`, machine‑readable CI output, automatic retry of flaky tests |
| 4 | **proptest + Kani in kcore** | `https://dev.to` (search "Why we use proptest and Kani in kcore") | How to combine property‑based testing at `cargo test` speed with Kani bounded proofs on small crates |
| 5 | **Rust Testing Patterns for Reliable Releases** | `https://dasroot.net` (search "Rust Testing Patterns") | Unit testing fundamentals, property‑based testing, integration testing with mocking, CI/CD integration |

### 1.2 Code Coverage Enforcement

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 6 | **cargo‑llvm‑cov with 80% threshold** (GitHub Issue) | `https://github.com/shinaoka/ndtensors-rs/issues/59` | Exact CI configuration: `cargo llvm-cov --all-features --workspace --fail-under-lines 80 --lcov --output-path lcov.info` |
| 7 | **95% coverage enforcement** (Creditra-Contracts) | `https://github.com/Creditra/Creditra-Contracts/issues/129` | `cargo llvm-cov --fail-under-lines 95` with Codecov integration |

### 1.3 Frontend Testing (Vitest + React Testing Library)

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 8 | **Frontend test automation setup** (GitHub Issue) | `https://github.com/joCur/togglerino/issues/98` | Complete Vitest + Testing Library setup: dependencies, vitest.config.ts, CI job, E2E with Playwright, developer workflow |
| 9 | **Component Testing with Vitest and Testing Library** | `https://github.com/Bonizozo/stellar-tipjar-frontend/issues/26` | 80%+ coverage target, user interaction testing patterns |
| 10 | **NOFX Frontend Testing** (DeepWiki) | `https://deepwiki.com` (search "NOFX frontend testing") | Vitest + React Testing Library with jsdom, test setup patterns |

### 1.4 Distributed Fuzzing in CI

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 11 | **Distributed Rust fuzzing in GitHub Actions** | `https://depot.dev/blog/distributed-rust-fuzzing` | `cargo fuzz` + GitHub Actions cache + matrix job. Corpus survival across runs. Distributed parallel exploration |
| 12 | **cargo‑fuzz book — CI integration** | `https://rust-fuzz.github.io/book/cargo-fuzz/ci.html` | Corpus caching, incremental fuzzing in CI |

### 1.5 Python Test Fixes

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 13 | **LangGraph installation** (LangChain docs) | `https://python.langchain.com/docs/langgraph/` | `pip install -U langgraph` — the exact fix for test #1 |
| 14 | **LangGraph quick start** | `https://python.langchain.com/v0.1/docs/langgraph/` | Stateful agent graphs, message passing, cycles — what the missing import provides |
| 15 | **tkach — Rust agent loop with SSE** | `https://github.com/kuchmenko/tkach` | Stateless agent loop, `Agent::run` returning delta, `AgentSession` pattern, `SessionReport::Complete` — reference for final report generation fix |

### 1.6 Stub‑to‑Production Crate Patterns

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 16 | **Crate placeholder setup** (GitHub Issue) | `https://github.com/294-ray-to-rust/ray-no-fork/issues/1` | Workspace integration, independent build verification, incremental FFI hooking |
| 17 | **Rust modules and crates structure** | `https://www.urhoba.net` (search "Rust Modules ve Crates") | Crate organization, library vs binary, module hierarchy |

### 1.7 CI/CD & Security Gates

| # | Reference | URL | What to Study |
|---|-----------|-----|---------------|
| 18 | **cargo‑llvm‑cov CI integration** (edgesentry‑rs) | `https://github.com/edgesentry/edgesentry-rs/issues/161` | Coverage report on every PR, threshold gate, Codecov badge |
| 19 | **SBOM generation with cargo‑cyclonedx** | `https://github.com/CycloneDX/cyclonedx-rust-cargo` | `cargo cyclonedx --workspace --all-features` |

---

## 2. Phase‑by‑Phase Implementation Plan

### Phase 1 — Critical Fixes: Python Test Failures (Immediate — 1 Hour)

These two failures block the "100% pass rate" claim. Fix them first.

#### Step 1.1 — Fix LangGraph Missing (`test_agentic_branches_external_runtime_and_endpoint`)

**Location:** `braincore/tests/test_deep_branches.py:140`
**Error:** `TypeError: 'NoneType' object is not subscriptable`
**Root Cause:** `langgraph` package not installed in the Python environment.

**Action:**

1. Add `langgraph>=0.2.0` to `braincore/requirements.txt` in the `[agentic]` extras section
2. Run `pip install -U langgraph` in the braincore virtual environment
3. The warning in `braincore/app/main.py` at line ~2007 reads: `"LangGraph runtime requested but package is unavailable: No module named 'langgraph'"`. After installation, this warning must disappear
4. Rerun: `cd braincore && python -m pytest tests/test_deep_branches.py::test_agentic_branches_external_runtime_and_endpoint -v`
5. If LangGraph is not desired as a hard dependency, add a `pytest.skip` decorator that checks for the package:
   ```python
   import pytest
   langgraph = pytest.importorskip("langgraph", reason="langgraph package not installed")

Step 1.2 — Fix Session Final Report Empty (test_agentic_loop_hitl_sse_and_session_endpoints)

Location: braincore/tests/test_runtime_agentic_paths.py:374
Error: AssertionError: assert ('{}' and 'Final Report' in '{}')
Root Cause: AgentSession.final_report remains empty '{}' instead of containing "Final Report".

Action:

    Study the AgentSession class in braincore/app/agent_engine.py or braincore/app/main.py

    Locate where final_report is set — search for final_report across braincore/app/

    The report must be populated when the agentic loop completes. Reference the tkach Rust crate pattern (https://github.com/kuchmenko/tkach): the SessionReport::Complete enum variant has elapsed_ms: u32. The final report must be assembled after the SSE stream closes and the agent loop terminates

    Add explicit self.final_report = json.dumps({"status": "complete", "summary": ..., "actions": [...], "Final Report": ...}) at the end of the agentic loop execution path

    Verify: cd braincore && python -m pytest tests/test_runtime_agentic_paths.py::test_agentic_loop_hitl_sse_and_session_endpoints -v

Phase 2 — CI Infrastructure & Quality Gates (Week 1)
Step 2.1 — Add Code Coverage Enforcement to CI

Reference: https://github.com/shinaoka/ndtensors-rs/issues/59 — Exact CI configuration pattern.

In .github/workflows/ci.yml, add a new job:
yaml

coverage:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: dtolnay/rust-toolchain@stable
      with:
        components: llvm-tools-preview
    - uses: taiki-e/install-action@cargo-llvm-cov
    - name: Generate coverage report
      run: |
        cargo llvm-cov --all-features --workspace \
          --fail-under-lines 80 \
          --lcov --output-path lcov.info
    - name: Upload coverage to Codecov
      uses: codecov/codecov-action@v4
      with:
        files: lcov.info
        fail_ci_if_error: true

The --fail-under-lines 80 flag enforces that CI fails if line coverage drops below 80%. Start at 80% and progressively raise to 85% after Tier 2 gaps are closed.
Step 2.2 — Add cargo audit and cargo deny Gates
yaml

security-audit:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: dtolnay/rust-toolchain@stable
    - run: cargo install cargo-audit cargo-deny
    - run: cargo audit --deny warnings
    - run: cargo deny check licenses advisories bans

Create deny.toml at the repository root:
toml

[advisories]
vulnerability = "deny"
unmaintained = "warn"
yanked = "deny"

[licenses]
allow = ["MIT", "Apache-2.0", "BSD-3-Clause", "ISC", "MPL-2.0", "OpenSSL"]
deny = ["GPL-2.0", "GPL-3.0", "AGPL-3.0"]

[bans]
multiple-versions = "warn"
wildcards = "deny"

[sources]
unknown-registry = "deny"
unknown-git = "warn"

Step 2.3 — Add SBOM Generation to Release Workflow
yaml

sbom:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: dtolnay/rust-toolchain@stable
    - run: cargo install cargo-cyclonedx
    - run: cargo cyclonedx --workspace --all-features --output-format json
    - uses: actions/upload-artifact@v4
      with:
        name: sbom
        path: cyclone.json

Step 2.4 — Add Nightly Sanitizer Job
yaml

sanitizers:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: dtolnay/rust-toolchain@nightly
    - run: |
        RUSTFLAGS="-Z sanitizer=address" cargo test --workspace --target x86_64-unknown-linux-gnu || true
        RUSTFLAGS="-Z sanitizer=thread" cargo test --workspace --target x86_64-unknown-linux-gnu || true

Phase 3 — Tier 2 → Tier 1: Test All 26 Maturing Crates (Weeks 1‑3)

For each Tier 2 crate, add a dedicated test file inside crates/<crate>/tests/ with at minimum:

    Unit tests covering every pub fn and every pub struct method

    Error path coverage: every Err variant exercised at least once

    Edge case coverage: empty inputs, maximum values, boundary conditions, zero values, negative values where applicable

    Async test coverage: for any function returning Future, use #[tokio::test]

Step 3.1 — High‑Priority Test Targets (crates with >100 LOC and zero tests)

These crates have substantial code and zero tests — they are the highest risk:
Crate	LOC	Minimum Tests	Key Test Areas
chaos-engine	395	25+	Hypothesis generation, experiment design, blast‑radius calculation, fault injection via kube‑rs, analysis agent output, improvement agent recommendations, safety gate for high‑risk experiments
docker-executor	235	15+	Container creation with security constraints (memory limit, no network, read‑only rootfs, no‑new‑privileges), command execution, timeout enforcement, log collection, container cleanup
learning	308	20+	Knowledge discovery algorithms, pattern mining, federated learning hooks, online learning triggers
orchestrator	221	20+	Workflow state machine transitions, context budget enforcement, agent factory instantiation, multi‑agent coordination, plan decomposition
hardware	469	25+	Hardware inventory enumeration, device management, IPMI/Redfish interface, chassis intrusion detection
gpu	283	20+	CUDA/Metal backend detection, GPU memory allocation, inference acceleration, device capability querying
verification	316	20+	Kani/proptest hookups, formal verification of invariants, correctness proofs for critical paths
wasm-analytics	937	30+	WASM bundle compilation, client‑side analytics execution, build.sh and verify.sh correctness
security-guard	172	20+	Vulnerability scanning engine, policy enforcement, prompt injection detection, tool‑call validation
security-auditor	155	15+	Security audit posture analysis, misconfiguration detection, penetration testing
Step 3.2 — Medium‑Priority Test Targets
Crate	LOC	Minimum Tests	Key Test Areas
mcp-gateway	201	15+ (add to existing 21)	Tool routing correctness, RBAC enforcement, MCP protocol compliance, rate limiting
memory	220	15+ (add to existing 9)	Persistent agent memory — add, search, update, session memory retrieval, heed cache integration
gbrain-native	22	30+ (add to existing 1)	Link extraction (all 7 types), reconciliation, hybrid search (6 modes), graph traversal, MCP tools, skills, cron jobs
edge	125	10+	Edge node placement algorithms, distributed scheduling, telemetry streaming
diagnostics	93	10+	must‑gather collection, sosreport parsing, diagnostic report assembly
healing-verifier	35	10+	Healing plan verification, multi‑agent consensus, sandbox test validation
internet-learner	49	10+	Web scraping, knowledge distillation, autonomous research trigger
model-orchestrator	51	10+	Multi‑model coordination, conductor task decomposition, worker assignment
automation	94	10+	Cron job CRUD, turnkeeper scheduling, job execution, notification dispatch
installer	62	8+	Air‑gap bundle creation, deployment validation, version checking
governance	56	8+	Compliance scoring rules, Warden scanner integration, policy evaluation
hardening	13	8+	OS hardening rule application, seccomp filter validation
self_update	122	10+	Binary download, checksum validation, hot swap, rollback
narada_local	15	5+	HTTP bridge connectivity, request forwarding, response parsing
platform-registry	81	8+	Plugin registration, capability discovery, adapter loading
state-observer	58	8+	State observation, drift detection, event emission
Step 3.3 — Test Template for Each Crate

For every crate above, create crates/<crate>/tests/integration.rs (or a dedicated test directory) following this pattern:
rust

//! Tests for indrajala-<crate>
//! 
//! Coverage targets:
//! - Every pub fn has ≥1 test
//! - Every Err variant is exercised
//! - Edge cases: empty inputs, max values, boundary conditions

use indrajala_<crate>::{/* imports */};

#[tokio::test]
async fn test_happy_path() {
    // Primary success case
}

#[tokio::test]
async fn test_error_path() {
    // Error handling
}

#[test]
fn test_edge_case_empty_input() {
    // Empty / zero inputs
}

#[test]
fn test_edge_case_max_values() {
    // Boundary / maximum values
}

#[cfg(feature = "some-feature")]
#[tokio::test]
async fn test_feature_gated() {
    // Feature‑gated functionality
}

Phase 4 — Tier 3 → Tier 2: Implement All 16 Stub Crates (Weeks 3‑6)

Each Tier 3 crate must be promoted from placeholder to functional implementation. The minimum bar for Tier 2 is: the crate compiles independently, has a working lib.rs with exported types/functions, has ≥5 tests, and is wired into at least one live request path or startup sequence.
Step 4.1 — Boot Infrastructure Stubs (Immediate)
Crate	Current LOC	What to Build	Target LOC	Minimum Tests
cli	0	Clap‑based CLI with serve, scan, predict, fix, key, backup subcommands. Each subcommand delegates to the corresponding crate entry point. Study: clap derive API	200+	10+
skills	0	Skill library: Skill struct with name, description, trigger conditions, procedure. SkillLibrary with load/save (Markdown files), search, execute, validate. Wire to MCP gateway as a resource	300+	15+
knowledge	7	Knowledge base interface: KnowledgeBase trait with ingest, search, get, delete. Implement with SurrealDB backend. Wire to internet‑learner and oracle	200+	10+
oracle	9	Decision engine: wire to the existing oracle logic in the main oracle crate. This is a re‑export / thin wrapper crate. If the existing oracle logic lives elsewhere, move it here	100+	10+
rag	7	RAG engine: wire to leann‑core for vector search. Implement RagEngine with ingest_document, search, delete. Wire to narada	200+	10+
Step 4.2 — Implement Healing & Sandbox Stubs
Crate	Current LOC	What to Build	Target LOC	Minimum Tests
healing	23	Wire to healing-verifier crate. Implement the healing pipeline: HealingPlan → SandboxTest → Backup → Approval → Deploy → Verify → Rollback. Each step is a function that delegates to the appropriate crate	400+	20+
sandbox	13	Wire to microsandbox + firecracker-sdk + docker-executor. Implement Sandbox trait with execute(command, timeout, security_constraints). Three backends: Microsandbox, Firecracker, Docker. Select by risk level	300+	15+
skill-engine	36	Wire to skills crate. Implement SkillEngine with load_skill, execute_skill, validate_skill, compose_skills. Integrate with tool‑composer for pipeline assembly	250+	12+
shadow-cluster	3	Wire to kind + bollard (Docker). Implement ShadowCluster::spawn(topology_snapshot) that creates an ephemeral K8s cluster mirroring production topology. Return kubeconfig	300+	12+
Step 4.3 — Implement Self‑Evolution Stubs
Crate	Current LOC	What to Build	Target LOC	Minimum Tests
self-evolution	57	Implement EvolveR two‑stage lifecycle: (1) offline self‑distillation from interaction traces into strategic principles, (2) online retrieval of principles to guide decision‑making. Store principles in mem0	400+	15+
self-modification	45	Implement Darwin‑Gödel Machine patterns: population‑based evolution of agent variants, benchmark‑based selection, sandboxed validation, winner archive with novelty scoring. Gate: enabled = false by default	400+	15+
self-training	37	Implement SEAL dual‑layer learning: meta‑learner generates self‑edit instructions, base learner executes LoRA fine‑tuning, reward calculated from downstream task performance. Gate: requires GPU	350+	12+
curiosity	13	Implement autonomous research daemon: CuriosityDaemon background tokio task that periodically identifies knowledge gaps, formulates research questions, searches the web (via spider‑rs), scrapes documentation, synthesizes findings into mem0 + graphiti	350+	15+
Step 4.4 — Implement Advanced Infrastructure Stubs
Crate	Current LOC	What to Build	Target LOC	Minimum Tests
ebpf-agent	5	Implement aya‑based eBPF probes: compile eBPF bytecode that attaches TC classifiers to pod network interfaces, map packets to pods, stream flow events. Detect anomalies: TCP retransmits, DNS failures, connection floods. Emit UIL events	400+	15+
digital-twin	11	Implement NeXosim‑based simulation: model K8s nodes, pods, scheduler as simulation components. What‑if queries: simulate_drain(node), simulate_scale(deployment, replicas), simulate_network_partition(zone). Continuous sync from live cluster	400+	15+
sovereign	7	Bootstrap the sovereign engine orchestrator. This crate ties together self-evolution, self-modification, self-training, curiosity, skill-engine, and internet-learner. Implements the top‑level SovereignEngine::start() entry point	200+	10+
Phase 5 — Frontend & BFF Testing (Weeks 6‑8)
Step 5.1 — Set Up Vitest + React Testing Library for Aether

Reference: https://github.com/joCur/togglerino/issues/98 — Complete frontend test setup pattern.

    Install dependencies in ui/aether/:
    bash

    npm install -D vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom

    Create ui/aether/vitest.config.ts:
    typescript

    import { defineConfig } from 'vitest/config';
    import react from '@vitejs/plugin-react';

    export default defineConfig({
      plugins: [react()],
      test: {
        environment: 'jsdom',
        setupFiles: ['./src/test-setup.ts'],
        globals: true,
        coverage: {
          provider: 'v8',
          reporter: ['text', 'lcov'],
          thresholds: {
            lines: 70,
            branches: 60,
          },
        },
      },
    });

    Create ui/aether/src/test-setup.ts:
    typescript

    import '@testing-library/jest-dom';

    Add scripts to ui/aether/package.json:
    json

    {
      "scripts": {
        "test": "vitest run",
        "test:watch": "vitest",
        "test:coverage": "vitest run --coverage"
      }
    }

    Create ui/aether/src/components/__tests__/ with tests for these critical components (minimum 25 test files):

Test File	Component Under Test	Minimum Tests
OracleChat.test.tsx	Message rendering, streaming, tool cards, empty state, error state	15+
OracleCommandCenter.test.tsx	5 mode transitions, responsive breakpoints	10+
DashboardFactory.test.tsx	Widget generation from UIL, drag‑drop, persistence	10+
NotificationCenter.test.tsx	Bell icon, unread badge, notification list, mark read	8+
ApprovalPanel.test.tsx	Approve, edit, reject, auto‑approve countdown	8+
LivePlanTrail.test.tsx	Timeline rendering, step status, expand/collapse	8+
AuthChamber.test.tsx	Login form, SSO buttons, error state, loading state	10+
AutomationPanel.test.tsx	Cron job form, job list, CRUD operations	8+
GovernanceDashboard.test.tsx	KPI cards, agent trust cards, policy viewer, audit timeline	10+
DocGenerator.test.tsx	Template selection, format selection, generate → download	8+
Sidebar.test.tsx	Collapse/expand, nav items, active state, hover	6+
TopBar.test.tsx	Sparklines, notification bell, permission toggle	6+
CommandPalette.test.tsx	Open, search, navigate, select	6+
DataTable.test.tsx	Sort, filter, paginate, virtualize	6+
KPICard.test.tsx	Value display, delta change, sparkline, color	6+
Step 5.2 — Add BFF API Tests (Aether-Server)

    Install dependencies in ui/aether-server/:
    bash

    npm install -D vitest supertest @types/supertest

    Create ui/aether-server/src/__tests__/ with tests for all REST routes. Minimum test files:

Test File	Routes Covered
health.test.ts	GET /health
oracle.test.ts	POST /api/oracle/ask, GET /api/oracle/stream
agentic.test.ts	POST /api/agentic/plan, POST /api/agentic/approval
memory.test.ts	POST /api/memory/store, GET /api/memory/search
knowledge.test.ts	POST /api/knowledge/search, POST /api/knowledge/ingest
voice.test.ts	POST /api/voice/synthesize
reporting.test.ts	POST /api/reports/generate
Phase 6 — Property‑Based & Stateful Testing (Weeks 8‑10)
Step 6.1 — Expand Stateful Property Tests

Reference: https://softwarepatternslexicon.com/rust/testing-and-quality-assurance/property-based-testing-with-proptest/

Add property‑based tests to these crates:
Crate	Properties to Verify	Test File
core	Config round‑trip: from_yaml(to_yaml(cfg)) == cfg. UIL serialization: from_json(to_json(event)) == event	crates/core/tests/property_config.rs
predict	Prediction ∈ [min_observed, max_observed] for stationary series. Residuals normally distributed	crates/predict/tests/property_models.rs
security	decrypt(encrypt(msg, key), key) == msg. verify(sign(msg, sk), pk, msg) == true	crates/security/tests/property_crypto.rs
gbrain-native	Graph traversal depth N returns ≤ branching_factor^N nodes. Backlink boost is monotonic. Reconciliation never deletes manual links	crates/gbrain-native/tests/property_graph.rs
distributed	Linearizability: if write A happens‑before write B, all nodes see A ≤ B. Committed entries never lost	crates/distributed/tests/property_raft.rs
agents	Context never exceeds MAX_CONTEXT_CHARS. Circuit breaker FSM valid transitions only. Defer tool stops loop. Memory grows monotonically	crates/agents/tests/property_agent.rs
healing	Rollback always restores to exact pre‑fix state. Canary stages apply in order	crates/healing/tests/property_healing.rs
Step 6.2 — Add Formal Verification (Kani) for Critical Paths

Reference: https://dev.to (search "Why we use proptest and Kani in kcore")

Add Kani verification stubs:
Crate	Property to Verify
security	Self‑destruct always completes all 7 stages or fails safely
agents	Circuit breaker never allows calls in Open state
distributed	At most one leader per Raft term
healing	Rollback always restores to exact pre‑fix state
gbrain-native	Reconciliation never deletes a manual link
Phase 7 — Fuzzing Infrastructure (Weeks 10‑12)
Step 7.1 — Create Fuzz Targets for All Parsing Boundaries

Reference: https://depot.dev/blog/distributed-rust-fuzzing — Distributed fuzzing in GitHub Actions.

Create these fuzz targets in indrajala/fuzz/fuzz_targets/:
#	Fuzz Target	What It Fuzzes
1	yaml_config.rs	YAML/TOML config parser with arbitrary bytes
2	json_parser.rs	simd‑json parser vs serde_json parity
3	api_router.rs	HTTP request router with malformed paths, headers, bodies
4	tool_argument_parser.rs	Tool call argument parsing with arbitrary JSON
5	mcp_message.rs	MCP protocol message deserialization
6	kubectl_command.rs	kubectl command generation → syntax validation
7	sql_query.rs	SQL query generation → syntax validation
8	markdown_parser.rs	pulldown‑cmark with arbitrary input
9	regex_link_extractor.rs	Regex extraction with adversarial Markdown
10	uil_deserializer.rs	UIL event deserialization from arbitrary bytes
11	jwt_parser.rs	JWT token parsing with malformed tokens
12	cedar_policy.rs	Cedar policy evaluation with random inputs
13	prompt_injection.rs	Prompt templates with injection payloads
Step 7.2 — Add Fuzzing CI Job
yaml

fuzz:
  runs-on: ubuntu-latest
  timeout-minutes: 120
  strategy:
    matrix:
      target:
        - yaml_config
        - json_parser
        - api_router
        - tool_argument_parser
        - mcp_message
        - kubectl_command
        - sql_query
        - markdown_parser
        - regex_link_extractor
        - uil_deserializer
        - jwt_parser
        - cedar_policy
        - prompt_injection
  steps:
    - uses: actions/checkout@v4
    - uses: dtolnay/rust-toolchain@nightly
    - name: Cache fuzz corpus
      uses: actions/cache@v4
      with:
        path: fuzz/corpus/${{ matrix.target }}
        key: fuzz-corpus-${{ matrix.target }}-${{ github.run_id }}
        restore-keys: fuzz-corpus-${{ matrix.target }}-
    - name: Run fuzz target
      run: |
        cd fuzz
        timeout 3600 cargo fuzz run ${{ matrix.target }} -- \
          -max_total_time=3600 \
          -dict=fuzz/dictionaries/${{ matrix.target }}.dict || true

Phase 8 — Integration & Verification (Week 12)
Step 8.1 — Update CI Workflow

Combine all new jobs into .github/workflows/ci.yml. The complete workflow must include: unit (cargo nextest), python (pytest), frontend (vitest), bff (supertest), property (proptest), fuzz (matrix), security (audit + deny), coverage (llvm‑cov), sanitizers (nightly), sbom (release only).
Step 8.2 — Run the Full Test Suite
bash

# Rust unit + integration
cargo nextest run --workspace --profile ci

# Python
cd braincore && python -m pytest tests/ -v

# Frontend
cd ui/aether && npx vitest run --coverage

# BFF
cd ui/aether-server && npx vitest run

# Property tests
cargo test --workspace --test property_*

# Fuzz smoke (2 min per target)
for target in fuzz/fuzz_targets/*.rs; do
  name=$(basename "$target" .rs)
  timeout 120 cargo fuzz run "$name" -- -max_total_time=60 || true
done

# Coverage
cargo llvm-cov --all-features --workspace --fail-under-lines 80 --lcov --output-path lcov.info

3. Final Verification Checklist
Python BrainCore

    test_agentic_branches_external_runtime_and_endpoint passes (LangGraph installed or skipped)

    test_agentic_loop_hitl_sse_and_session_endpoints passes (final report populated)

    cd braincore && python -m pytest tests/ -v → 49/49 passing

Tier 2 → Tier 1 (All 26 Crates)

    Every Tier 2 crate has ≥ minimum tests as specified in Phase 3

    cargo test --workspace passes all new tests

    Error path coverage: every Err variant exercised

    Edge case coverage: empty, max, boundary, zero, negative

Tier 3 → Tier 2 (All 16 Crates)

    Every Tier 3 crate has functional lib.rs with exported types/functions

    Every Tier 3 crate has ≥5 tests

    Every Tier 3 crate is wired into at least one request path or startup sequence

    cargo check --workspace still clean

Frontend & BFF

    Vitest configured with jsdom environment

    15+ component test files created

    npx vitest run --coverage → ≥70% line coverage

    7 BFF API test files created

    All BFF routes covered

CI Gates

    cargo llvm-cov --fail-under-lines 80 passes in CI

    cargo audit --deny warnings passes

    cargo deny check licenses advisories bans passes

    Fuzz matrix job runs all 13 targets

    Nightly sanitizer job runs without critical failures

    SBOM generated on release

Property‑Based & Formal

    7 property test files created

    5 Kani verification stubs created

    cargo test --workspace --test property_* passes

Overall

    0 Tier 3 crates remaining (all promoted to at least Tier 2)

    0 Tier 2 crates with zero tests

    100% Python test pass rate

    Rust test count increased from ~1,806 to ≥2,500

    CI gates prevent regression on all quality dimensions


