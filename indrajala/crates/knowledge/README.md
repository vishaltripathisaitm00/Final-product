# indrajala-knowledge — STATUS: STUB / RESERVED

> ⚠ **This crate is a reserved namespace, not a working implementation.**

Current LOC: < 5. The active knowledge base lives in:

1. **`crates/oracle/knowledge.rs`** — built-in static KB entries.
2. **`braincore/app/main.py`** + ChromaDB at `.braincore/chromadb/` — vector
   knowledge ingested from documents, URLs, and Red Hat KCS.
3. **HTTP routes** `/api/v1/knowledge/*` (BrainCore) and `/knowledge/search`
   (Rust web crate).

This crate is reserved for a future native-Rust knowledge graph or curated
KB cache. **Do not depend on it as if it were functional today.**

**Tracking:** see `comprehensive-documentation.md` §15.3 and §19 (Tier 2 — GraphRAG).
