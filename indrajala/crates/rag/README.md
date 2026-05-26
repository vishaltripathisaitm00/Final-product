# indrajala-rag — STATUS: STUB / RESERVED

> ⚠ **This crate is a reserved namespace, not a working implementation.**

Current LOC: < 5. The active retrieval-augmented-generation pipeline lives in
two other places:

1. **`crates/oracle`** — TF-IDF + KB lookup (synchronous Rust path).
2. **`braincore/app/rag.py`** — ChromaDB-backed vector RAG (Python sidecar).

This crate exists so a future native-Rust vector RAG layer can be added
without renaming the workspace. Do **not** import it as if it were functional;
its `lib.rs` is intentionally minimal.

**Tracking:** see `comprehensive-documentation.md` §15.3 and §19 (Tier 0).
