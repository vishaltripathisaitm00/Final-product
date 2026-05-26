# Changelog

## [1.0.0] - 2026-04-11
### Added
- Stable FFI C-ABI interface for bindings.
- Python PyO3 bindings with abi3 forward compatibility.
- Vektori provider trait integration.
- Embedding module scaffolding.
- Multi-metric search (Cosine, Dot, L2, Manhattan) with SIMD acceleration via `wide`.
- Hybrid search with metadata filtering and time decay.
- CLI enhancements.
- Production CI, pre-commit hooks, and strict clippy policies.

### Fixed
- Stabilized storage layer file descriptor modes.
- Fixed FFI safety violations and marked functions as unsafe.
