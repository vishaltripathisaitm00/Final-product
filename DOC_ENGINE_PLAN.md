# INDRAJĀLA — Documentation & Report Engine: Implementation Analysis

> Analysis requested by `document.md` ("first create a `.md` file … then move
> to implementation"). This is the *how* — repo selection, file-by-file
> changes, and the fit against INDRAJĀLA's **existing** architecture — before
> any code is written.

---

## 0. The most important finding — do not build in a vacuum

`document.md` proposes a brand-new `crates/documentation` crate that implements
PDF / DOCX / XLSX / templating from scratch. **INDRAJĀLA already has that.**

`crates/reporting/` (1.2k LOC) already ships:
`pdf.rs · docx.rs · xlsx.rs · csv_report.rs · json.rs · generator.rs ·
template.rs · store.rs` — a working report generator with a template system
and a store. `crates/diagram/` already renders topology SVG.

**Recommendation:** the documentation engine is the *evolution* of `reporting`,
not a parallel crate. Concretely:

- Create `crates/documentation` as the **new orchestration + AI + ingestion +
  diagram layer**, and have it **depend on `reporting`** for the format
  backends that already exist (DOCX/XLSX/CSV).
- Move/expand `reporting`'s `pdf.rs` only where the new engines (`ironpress`,
  `renderreport`) genuinely beat the current `printpdf`/`lopdf` path.
- Fold `crates/diagram` into `documentation/src/diagrams/` or have
  `documentation` depend on it. Don't duplicate SVG rendering.

This avoids two crates that both "generate PDFs" — exactly the kind of mess the
GUI cleanup just removed.

---

## 1. Repo inventory — `doc-repo/` reality check

| Repo | Present | Role | Use as |
|---|---|---|---|
| `ironpress` | ✅ | Markdown/HTML → PDF, pure Rust | **Path dependency** — primary PDF engine |
| `renderreport` | ✅ | Typst data-report engine | **Path dependency** — data-heavy reports |
| `office_oxide` | ✅ | Fast DOCX/XLSX/PPTX I/O | **Path dependency** — fast Office export |
| `mermaid-rs` | ✅ | Mermaid → SVG, pure Rust | **Path dependency** — air-gapped diagrams |
| `katana-canvas-forge` | ✅ | Diagram render runtime | Study; optional dependency |
| `deepwiki-rs` | ✅ | AI C4 architecture generator | **Study + port** the C4 analysis logic |
| `likec4` | ✅ | Architecture-as-Code DSL + React | DSL parser (Rust) + `@likec4/react` (UI) |
| `ast-to-mermaid` | ✅ | Code → Mermaid via Tree-sitter | Study + port for code-level C4 |
| `kreuzberg` | ✅ | 88-format document ingestion | **Study + use** for import/extraction |
| `lontar` | ❌ missing | Unified document model | crates.io (`lontar`) — or skip, `reporting` covers it |
| `papermake` | ❌ missing | Typst PDF | crates.io — `renderreport` already covers Typst |
| `markdown-editor` | ❌ missing | React MD editor | npm equivalent, or build on existing `MarkdownRenderer.tsx` |
| `react-print-pdf` | ❌ missing | React → PDF | optional UI polish only |
| `readur` | ❌ missing | Doc-management UI | study patterns only — not blocking |
| `kroki` | ❌ missing | Diagram REST API | implement a thin HTTP client; connected-mode only |

> **Dependency caveat:** `ironpress`/`renderreport`/`office_oxide`/`mermaid-rs`
> must be wired as **path dependencies** (`path = "../../doc-repo/<name>"`),
> not version deps — the `document.md` `Cargo.toml` versions (`ironpress="1.4"`
> etc.) are unverified and likely won't resolve from crates.io. First task of
> implementation: `cargo check` each path dep in isolation.

---

## 2. New crate: `crates/documentation`

Adapted from `document.md` §2.1, trimmed to avoid duplicating `reporting`:

```
crates/documentation/
├── Cargo.toml          # path deps on doc-repo engines + indrajala-reporting
├── src/
│   ├── lib.rs          # public API, re-exports
│   ├── engine.rs       # DocumentEngine — orchestrates generate/regenerate
│   ├── ai_pipeline.rs  # AI regeneration (extract → LLM → AST → enhance)
│   ├── models/         # Document AST: document.rs, section.rs, diagram.rs
│   ├── ingestion/      # kreuzberg.rs (import), ocr.rs
│   ├── formats/        # pdf.rs (ironpress/renderreport); docx/xlsx/pptx
│   │                   #   DELEGATE to indrajala-reporting where it exists
│   ├── diagrams/       # mermaid.rs, c4.rs (deepwiki-rs port), likec4.rs, kroki.rs
│   └── templates/      # typst/, html/, tera/ template assets
```

Storage: **use the existing `crates/storage`** (heed + rusqlite) for templates,
documents, and jobs. `document.md`'s SurrealDB schema is aspirational —
SurrealDB is **not yet in the workspace** (see `INTEGRATION_PLAN.md §0.2`).
Define the tables as a `storage` module now; switch the backend to SurrealDB
when that migration lands. Don't block the doc engine on it.

---

## 3. File-by-file change map

### New files
| Path | Purpose |
|---|---|
| `crates/documentation/**` | the new crate (above) |
| `crates/web/src/handlers/documentation.rs` | REST handlers — `/api/docs/*`, `/api/diagrams/render` |
| `ui/aether/src/views/Documents.tsx` | the Documentation Space view (see §5) |
| `ui/aether/src/components/documentation/*` | `DocGenerator`, `UploadRegenerator`, `DiagramCanvas`, `DocHistory`, `LivePreview` |

### Modified files
| File | Change |
|---|---|
| `Cargo.toml` (workspace) | add `crates/documentation` to `members` |
| `crates/agents/src/indrajala/` (tools) | add `GenerateDocumentTool` + `RegenerateDocumentTool` to the ReAct tool pool |
| `crates/narada/` (intent classifier) | add intents: `GenerateHLD`, `GenerateReport`, `GenerateDiagram`, `RegenerateDocument`, `ImportDocument` |
| `crates/orchestrator/` | add a `DocumentGenerationAgent` domain agent (multi-step: fetch → AST → render → store) |
| `crates/oracle/` | stream doc-generation progress over the existing SSE channel |
| `crates/model-router/` | **already done** — `Router::complete` is the LLM call the regeneration pipeline uses |
| `crates/web/src/routes.rs` | mount the new `handlers/documentation` routes |
| `ui/aether/src/lib/spaces.tsx` | add a **Documents** tab to a Space (Governance or its own) |
| `ui/aether/src/components/OracleSidebar.tsx` | quick-actions: "Generate HLD", "Audit Report" |

---

## 4. Implementation phases (sequenced, gated)

| Phase | Work | Gate |
|---|---|---|
| 0 | Wire `doc-repo` path deps; `cargo check` each in isolation; resolve version conflicts | each engine compiles standalone |
| 1 | `documentation` crate skeleton + Document AST (`models/`) | `cargo check -p documentation` |
| 2 | Format backends — `pdf.rs` (ironpress/renderreport), delegate DOCX/XLSX to `reporting` | AST → valid PDF/DOCX in a test |
| 3 | Diagrams — `mermaid.rs` (mermaid-rs), `c4.rs` (deepwiki-rs port) | Mermaid → SVG air-gapped test |
| 4 | Ingestion — `kreuzberg.rs` extract | extract PDF/DOCX/MD in a test |
| 5 | `ai_pipeline.rs` + `DocumentEngine` — regeneration via `model-router` | upload → regenerate e2e |
| 6 | `web` REST handlers + SSE progress | `/api/docs/generate` returns a job |
| 7 | ReAct tools + narada intents + orchestrator agent | "Generate HLD" in Oracle works |
| 8 | UI — Documents Space, UploadRegenerator, DiagramCanvas, DocHistory | `npm run build` green |
| 9 | Templates seeded; air-gap + audit hardening | 50-page report < 15s; `cargo test` |

---

## 5. UI placement

The 8-Space IA has room: add **Documents** as a tab under the **Governance**
Space (`/governance/documents`) — or, if it grows, promote it. It is *not* a
9th top-level Space; the brief was to keep the rail at 8. The Oracle Sidebar
gets the natural-language triggers (`DocChatIntegration` pattern).

---

## 6. Risks & gaps

| Risk | Mitigation |
|---|---|
| `doc-repo` engines may not compile against the workspace's dep versions (edition 2021 vs `documentation` wanting 2024) | Phase 0 isolates each; pin the workspace edition; patch path deps |
| `ironpress`/`renderreport` API unknown until studied | Phase 0 reads their `lib.rs` / examples before `formats/` is written |
| SurrealDB assumed by `document.md` but absent | Use `storage` (heed/rusqlite) now; SurrealDB is a separate migration |
| Duplicate PDF/DOCX paths (`reporting` vs new crate) | §0 — `documentation` depends on `reporting`; no duplication |
| `kreuzberg` is Python-rooted | Use its Rust crate / CLI; if neither, OCR/extraction is connected-mode-degraded |
| 6 repos missing from `doc-repo/` | Only `kroki` (thin HTTP client) and `likec4` React matter; rest have substitutes |
| Air-gap | `ironpress` + `mermaid-rs` + `reporting` are pure Rust — verified in Phase 9 |

---

## 7. Bottom line

This is a real multi-phase feature. The disciplined path: **Phase 0 first**
(prove the `doc-repo` engines compile as path deps), then build `documentation`
crate-up, reusing `reporting`/`diagram` instead of duplicating them, and add the
**Documents** tab to the Governance Space. Implementation begins at Phase 0 on
approval of this analysis.
