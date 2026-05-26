# INDRAJĀLA — Developer & Technical Operations Handbook

Welcome to the **INDRAJĀLA Development Guide**. This document consolidates all build systems, verification checklists, testing architectures, and profiling guidelines to provide a single, premium, comprehensive, and cohesive development asset.

---

## 🛠️ 1. Compilation & Build Pipelines

INDRAJĀLA is designed to compile as a highly optimized, high-performance static binary with zero runtime dependencies.

### 1.1 Local Source Build
To compile the core Rust binary:
```bash
# Debug compilation
cargo build

# Production-hardened release compilation (with FAT LTO, strip, and abort on panic)
cargo build --release
```

### 1.2 Multi-Platform Target Matrix
We target a diverse system matrix. Cross-compilation scripts are registered inside the workspace:
* **Linux x86_64:** `cargo build --target x86_64-unknown-linux-gnu --release`
* **Linux aarch64:** `cargo build --target aarch64-unknown-linux-gnu --release`
* **macOS Apple Silicon:** `cargo build --target aarch64-apple-darwin --release`
* **Windows (via MSVC/WSL2):** `cargo build --target x86_64-pc-windows-msvc --release`

### 1.3 Link-Time Optimization (LTO)
Production builds enforce **Fat Link-Time Optimization** and unit stripping to reduce binary size to approximately 15 MB:
```toml
[profile.release]
opt-level     = 3
lto           = "fat"
codegen-units = 1
panic         = "abort"
strip         = true
```

---

## 🧪 2. Comprehensive Test Architecture

INDRAJĀLA implements strict quality gates across three distinct levels: Unit tests, Integration suites, and Proptest stateful property verifications.

### 2.1 Workspace Testing
To execute all workspace unit and doc tests:
```bash
# Run tests sequentially to avoid parallel environment variable races
cargo test --workspace -- --test-threads=1
```

### 2.2 Proptest & Stateful Verification
The workspace incorporates robust state-machine property testing in `crates/proptest-stateful` to explore boundary transitions and stateful conformance under randomized trace generations.

### 2.3 Python BrainCore Tests
To run PyTest suites over the BrainCore intelligence sidecar:
```bash
cd braincore
python -m pytest tests/ -v
```

---

## 📊 3. Performance Profiling & Code Quality

### 3.1 Strict Clippy Linting
All modifications must compile cleanly with zero compiler or clippy warnings:
```bash
cargo clippy --workspace --all-targets -- -D warnings
```

### 3.2 CPU & Memory Profiling
* **Flamegraphs:** Generate CPU flamegraphs using `cargo-flamegraph` to profile intensive cryptographic operations and discrete event simulations.
  ```bash
  cargo flamegraph --bin indrajala -- serve --port 8443
  ```
* **Valgrind/DHAT:** Track memory allocations and heap usage profiles using DHAT to maintain a zero-leak posture inside long-running Axum network loops.

---

## ✅ 4. Pre-Commit Verification Checklist

Before pushing changes to production branches, developers must execute and confirm the following checklist steps:

- [x] **Compilation:** Rust workspace compiles cleanly on `Rust 2021 Edition` with `cargo build --release`.
- [x] **Lint Check:** `cargo clippy --workspace -- -D warnings` returns exit code 0.
- [x] **Unit Tests:** All unit and doc tests pass with sequential execution (`RUST_TEST_THREADS=1`).
- [x] **Integration Conformance:** `gap2_integration` suite passes successfully.
- [x] **Python Sidecar:** Python `pytest` runs and yields 100% success without deprecations.
- [x] **UI Typecheck:** React TS workspace passes `npm run typecheck` and Vite build runs without warnings.
- [x] **Security Defaults:** Configuration files strictly enforce `self_destruct_enabled: true` and `anti_tamper_enabled: true` in target environments.

