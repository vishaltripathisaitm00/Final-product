# INDRAJĀLA — GBrain-Native Self-Wiring Knowledge Graph Engine

## Consolidated Master Implementation Prompt — Zero Third‑Party Dependencies, Enhanced with 2026 Research

**You are a world‑class Rust systems architect, knowledge graph engineer, and AI memory researcher.** Your task is to study the GBrain open‑source repository (already cloned at `gbrain-repo/`), extract every algorithm and design pattern, enhance the architecture with cutting‑edge 2026 research findings, and re‑implement the complete self‑wiring knowledge graph engine **natively inside INDRAJĀLA** using Rust and SurrealDB, with zero dependency on GBrain, Bun, PGLite, or any TypeScript runtime.

---

## 0. The Vision — A Memory That Compounds

GBrain (garrytan/gbrain, MIT license, ~14,000 GitHub stars as of May 2026) is the production AI agent memory system behind Garry Tan's personal agent setup — managing 17,888 pages, 4,383 people, 723 companies, with 21 autonomous cron jobs running nightly. Its core innovation: every Markdown page write auto‑extracts entity references and creates typed links (`works_at`, `founded`, `invested_in`, `advises`, `attended`) with **zero LLM calls** — pure deterministic regex extraction. Hybrid search (keyword + vector + graph boost) achieves P@5 49.1%, R@5 97.9% on a 240‑page corpus, beating its own graph‑disabled variant by +31.4 points.[reference:0][reference:1]

GBrain proves three principles that INDRAJĀLA will internalize:

1. **Zero‑LLM link extraction scales.** Regex‑based entity extraction makes large‑scale backfill possible. LLM extraction would be more flexible but would make processing thousands of pages "realistically impossible."[reference:2]
2. **Graph is an independent ranking signal.** Backlink boost (`score *= 1.0 + 0.05 * ln(1 + backlink_count)`) works even when embeddings are unavailable — keyword search + graph boost continues to function in air‑gapped mode.
3. **The brain compounds autonomously.** 21 cron jobs — the "dream cycle" — run nightly: consolidating memory, enriching entities, fixing citations, extracting links. The brain is smarter every morning without anyone touching it.

Because INDRAJĀLA must operate air‑gapped with zero external dependencies, and because the upstream GBrain repo could be removed or changed at any time, you will **extract its architecture and re‑implement it natively in Rust**, enhanced by the latest 2026 memory research.

---

## 1. Reference Architecture — Study These Before Coding

### 1.1 Primary Source (Must Read Every Line)

| Reference | URL | What to Study |
|-----------|-----|---------------|
| **GBrain source repository** | `https://github.com/garrytan/gbrain` | Full TypeScript source — link extraction (`src/core/link-extraction.ts`), hybrid search (`src/core/search/hybrid.ts`), graph traversal (`src/core/graph/`), reconciliation, 74 MCP tools, 34 skills |
| **GBrain architecture deep‑dive** | `https://zenn.dev/headwaters/articles/8bc4e8c3119fa3` | 9‑table schema, link extraction algorithm, reconciliation with provenance, backlink‑boosted ranking, recursive CTE graph traversal |
| **GBrain explained (Vectorize)** | `https://vectorize.io/articles/what-is-gbrain` | Three‑layer architecture, brain repo design, hybrid search pipeline, cron job fleet |
| **GBrain evals** | `https://github.com/garrytan/gbrain-evals` | Benchmark suite — P@5, R@5 metrics, 240‑page Opus corpus |

### 1.2 2026 Research Enhancements (Must Study)

| Reference | URL | What to Extract |
|-----------|-----|-----------------|
| **CogniFold** — Proactive Memory via Cognitive Folding | `https://arxiv.org/abs/2605.13438` | Three‑layer CLS theory extension (hippocampus → neocortex → prefrontal intent layer). Graph‑topology self‑organization: structures merge when semantically similar, decay when stale, relink through associative recall, surface intents when cluster density crosses threshold.[reference:3] |
| **SAGE** — Self‑Evolving Agentic Graph‑Memory Engine | `https://arxiv.org/abs/2605.12061` | Memory writer + Graph Foundation Model reader with feedback loop. After two self‑evolution rounds, achieves 82.5/91.6 Recall@2/5 on NQ. Graph memory that improves itself through downstream feedback.[reference:4] |
| **CraniMem** — Gated and Bounded Memory | `https://arxiv.org/abs/2603.15642` | Goal‑conditioned gating + utility tagging with bounded episodic buffer. Scheduled consolidation replays high‑utility traces into the knowledge graph while pruning low‑utility items. More robust than Vanilla RAG and Mem0 under distraction.[reference:5] |
| **GAAMA** — Graph Augmented Associative Memory | `https://arxiv.org/abs/2603.27910` | Three‑step pipeline: (1) verbatim episode preservation, (2) LLM‑based extraction of atomic facts and topic‑level concept nodes, (3) synthesis of higher‑order reflections. Hierarchical KG with 4 node types, 78.9% on multi‑session benchmark.[reference:6] |
| **"Useful Memories Become Faulty"** — LLM Consolidation Warning | `https://arxiv.org/abs/2605.13438` (related) | Critical finding: LLM‑consolidated memory degrades over time. Raw episodic preservation outperforms consolidated summaries. Gate consolidation explicitly rather than firing indiscriminately.[reference:7] |

### 1.3 Rust‑Native Infrastructure (Complementary Implementations)

| Reference | URL | What to Extract |
|-----------|-----|-----------------|
| **EdgeQuake** — High‑Performance Rust GraphRAG | `https://github.com/raphaelmansuy/edgequake` | LightRAG algorithm in Rust: entities → knowledge graph → hybrid retrieval. 6 query modes (naive vector to graph‑traversing hybrid), <200ms hybrid query latency, 300MB memory per core (vs 3GB for LightRAG), async‑first Tokio architecture, React 19 frontend with Sigma.js.[reference:8] |
| **OverGraph** — Embedded Graph Database | `https://github.com/Uranid/overgraph` | Pure Rust embedded graph DB, sub‑microsecond reads, memory‑mapped for zero‑copy access through OS page cache, temporal validity windows, exponential decay scoring, automatic retention policies, schemaless properties via MessagePack. No server, no Docker.[reference:9] |
| **Mnem** — Git for Knowledge Graphs | `https://github.com/Uranid/mnem` | Versioned, content‑addressed knowledge graph for AI agent memory. Think Git, but the diff is over a graph and the merge is over embeddings. Versioned, mergeable agent memory with hybrid GraphRAG retrieval. Local‑first.[reference:10] |
| **VecLite** — Embedded Vector DB | `https://github.com/rithulkamesh/veclite` | SQLite‑for‑vectors: in‑process, single‑file, HNSW approximate search, metadata filtering, vector‑native SQL dialect. 84ms to search 100k vectors. Designed for applications requiring vector search without a separate database server.[reference:11] |
| **NodeDB** — Multi‑Modal Embedded DB | `https://crates.io/crates/nodedb` (crates.io) | Replaces PostgreSQL + pgvector + Redis + Neo4j + ClickHouse + Elasticsearch with a single process. Vector search, graph traversal, document storage, columnar analytics, timeseries, key‑value, full‑text search — all share the same storage and query planner.[reference:12] |
| **SurrealDB Knowledge Graph** (official) | `https://surrealdb.com/docs/surrealdb` | Native graph queries, vector search, full‑text search, multi‑model. Use for: graph traversal (RELATE, SELECT with graph patterns), vector similarity, full‑text indexing.[reference:13] |
| **CodeGraph‑Rust** — SurrealDB‑backed Code GraphRAG | `https://github.com/Jakedismo/codegraph-rust` | 100% Rust code graphRAG with AST parsing, SurrealDB backend, MCP tools for agentic code analysis.[reference:14] |

---

## 2. What GBrain Does — The Five Core Algorithms to Port + Six Research Enhancements

### 2.1 Deterministic Link Extraction (Zero LLM) — GBrain Core

GBrain's link extraction in `src/core/link-extraction.ts` uses **pure regex**, not LLM calls. Priority order: `founded` → `invested_in` → `advises` → `works_at` → `attended` → `page_role` → `mentions`.[reference:15]

**GBrain insight:** "Using regex instead of LLM for extraction gives reproducibility, speed, and zero cost — critical for backfilling thousands of pages."

**Enhancement — SAGE Self‑Evolving Writer:** From SAGE's memory writer, add incremental graph construction where the system learns which link types are most useful based on downstream retrieval feedback. After each search that uses graph links, boost the confidence of link types that contributed to successful answers and decay those that didn't.[reference:16]

**Enhancement — GAAMA Hierarchical Extraction:** From GAAMA, add a third extraction layer: beyond regex‑based entity links, periodically run LLM‑based extraction (only during nightly consolidation, not per‑write) to create higher‑order concept nodes and reflective summaries that connect entity clusters.[reference:17]

### 2.2 Reconciliation with Provenance — GBrain Core

After extraction, GBrain compares extracted links against existing database links, respecting provenance:
- `markdown`‑derived edges: can be added/removed by auto‑link
- `frontmatter`‑derived edges: only the originating page's frontmatter can remove them
- `manual`‑derived edges: never removed by auto‑link

**GBrain insight:** "Reconciliation is not simply DELETE and INSERT. It looks at the provenance of each edge and only updates edges that the current page is responsible for."

### 2.3 Hybrid Search with Backlink Boost — GBrain Core

Pipeline: intent detection → query expansion → keyword search → vector search → RRF fusion → cosine re‑score → **backlink boost** (`score *= 1.0 + 0.05 * ln(1 + backlink_count)`) → salience + recency boost → deduplication.[reference:18]

**GBrain insight:** "Graph is used as an independent ranking signal, not just a supplement to vector search. The backlink boost works even when embeddings are unavailable."

**Enhancement — EdgeQuake 6‑Mode Query:** From EdgeQuake, add six query modes selectable per‑query: (1) Naive vector, (2) Local (neighborhood), (3) Global (community), (4) Hybrid (local + vector), (5) Graph‑only (no vector), (6) Naive vector + graph hybrid. Each mode optimizes for different question types.[reference:19]

**Enhancement — CogniFold Associative Recall:** From CogniFold, add graph‑topology self‑organization: when a search traverses a path, strengthen those edges. Edges not traversed for N days decay. The graph reshapes to match retrieval patterns — frequently queried paths become "highways."[reference:20]

### 2.4 Recursive CTE Graph Traversal — GBrain Core

GBrain traverses the knowledge graph using PostgreSQL recursive CTEs with depth clamped to 10 (DoS protection).

**GBrain insight:** "Graph traversal can fan‑out rapidly — each node averaging 10 edges means depth 1: 10, depth 2: 100, depth 3: 1,000. External MCP tool callers could pass depth=100,000, so clamping is essential."

**Enhancement — OverGraph Temporal Validity Windows:** From OverGraph, add temporal validity windows to every edge. Each edge has `valid_from` and `valid_until` timestamps. Traversal at a given timestamp only follows edges valid at that time. Superseded edges are automatically excluded, enabling "point‑in‑time" knowledge graph queries.[reference:21]

**Enhancement — Mnem Versioned Graphs:** From Mnem, add content‑addressed graph versioning. Every graph mutation produces a new version hash. The system can diff between versions, merge branches (from different agents), and rollback to any prior state. Combined with provenance tracking, this gives complete auditability of every knowledge change.[reference:22]

### 2.5 Compiled Truth + Append‑Only Timeline — GBrain Core

GBrain separates each page into:
- **compiled_truth:** The current understanding, always rewritten as new information arrives
- **timeline:** Append‑only, never rewritten, the evidence base

**Enhancement — "Faulty Memories" Warning Gate:** From the "Useful Memories Become Faulty" paper, implement a consolidation gate: LLM‑based truth compilation only fires when the quality score of new evidence exceeds a threshold. Raw timeline entries are preserved regardless. The system monitors whether compiled truths are drifting from their evidence base and reverts to raw timeline when drift detected.[reference:23]

### 2.6 (NEW) CraniMem Gated Write Engine

**Source:** `https://arxiv.org/abs/2603.15642`

Not every event deserves permanent memory. Implement a utility scorer that gates writes to the long‑term knowledge graph:
- `utility_score(event) = relevance × novelty × goal_alignment`
- Only events above threshold enter the graph
- Below‑threshold events stay in a bounded episodic buffer (FIFO, max 1000 entries)
- Scheduled consolidation replays high‑utility episodes into the graph while pruning low‑utility ones[reference:24]

### 2.7 (NEW) CogniFold Intent Surfacing

**Source:** `https://arxiv.org/abs/2605.13438`

The prefrontal intent layer — beyond the hippocampus (episodic) and neocortex (semantic) layers — monitors concept‑cluster density in the knowledge graph. When a cluster reaches critical density (e.g., 15+ linked pages about "node‑7 failures"), it autonomously surfaces an intent: "INVESTIGATE: node‑7 failure pattern." This makes the memory proactively suggest actions, not just passively answer queries.[reference:25]

### 2.8 (NEW) SAGE Reader‑Writer Feedback Loop

**Source:** `https://arxiv.org/abs/2605.12061`

The memory system operates as two cooperating roles:
- **Memory Writer:** Incrementally constructs structured graph memory from interaction histories
- **Memory Reader (GFM‑based):** Performs retrieval and provides feedback to the writer — "this link was crucial for answering query X" or "this node was irrelevant noise"
- The writer adjusts its future construction based on reader feedback, closing the self‑improvement loop without human intervention[reference:26]

### 2.9 (NEW) GAAMA Hierarchical Concept Nodes

**Source:** `https://arxiv.org/abs/2603.27910`

Three‑step pipeline for higher‑order knowledge:
1. **Verbatim episode preservation** — raw conversations, incident logs, diagnostic traces
2. **LLM‑based extraction** (nightly) — atomic facts and topic‑level concept nodes
3. **Synthesis** — higher‑order reflections connecting concept clusters ("node‑7 failures are correlated with kernel version X.Y and storage driver Z")
This creates a hierarchical graph: raw episodes → entity links → concept nodes → reflective summaries.[reference:27]

---

## 3. Technology Stack — Rust‑Native, Embedded, Single‑Binary

| GBrain Component | INDRAJĀLA Replacement | Why |
|-----------------|----------------------|-----|
| PGLite (WASM Postgres) | **SurrealDB 2.x** (already in INDRAJĀLA) | Multi‑model: graph + vector + full‑text + document. Single‑file embedded. No separate server. |
| pgvector (HNSW) | **leann‑core** (already in `crates/rag`) OR **VecLite** (`https://github.com/rithulkamesh/veclite`) | Embedded, single‑file, HNSW approximate search, metadata filtering |
| Bun runtime | Rust `tokio` + `axum` | INDRAJĀLA's existing async runtime — already compiled into the binary |
| TypeScript | Rust | Performance, type safety, single‑binary deploy, no runtime dependency |
| MCP server (74 tools) | INDRAJĀLA's `crates/mcp-gateway` | Already supports MCP tool registration with JSON Schema validation |
| 34 skills (Markdown) | INDRAJĀLA agent tools (Rust) | Skills become `ToolPipeline` instances using the tool‑composer crate |
| Minions job system | INDRAJĀLA's `turnkeeper` scheduler | Already in `crates/automation` |
| Redis caching | **heed** (LMDB, already in INDRAJĀLA) | Memory‑mapped, zero‑copy, sub‑microsecond reads |

**Optional alternative for extreme performance:** **OverGraph** (`https://github.com/Uranid/overgraph`) as a secondary graph backend for sub‑microsecond graph traversal, or **NodeDB** (`https://crates.io/crates/nodedb`) as an all‑in‑one embedded database replacing SurrealDB + leann‑core + heed with a single process.

---

## 4. New Crate: `crates/gbrain-native/`

### 4.1 File Structure

crates/gbrain-native/
├── Cargo.toml
├── src/
│ ├── lib.rs # Public API, re‑exports
│ ├── engine.rs # GBrainEngine — page lifecycle, dream cycle orchestrator
│ ├── schema.rs # Database schema — 9 tables + 3 enhancement tables, migrations
│ ├── models/
│ │ ├── mod.rs
│ │ ├── page.rs # Page, PageKind, CompiledTruth, Frontmatter
│ │ ├── chunk.rs # ContentChunk, ChunkSource, Modality
│ │ ├── link.rs # Link, LinkType, LinkSource, Provenance, TemporalValidity
│ │ ├── timeline.rs # TimelineEntry — append‑only evidence
│ │ ├── fact.rs # Fact — short‑term/working memory
│ │ ├── code_edge.rs # CodeEdge (resolved + unresolved)
│ │ ├── concept.rs # (NEW) ConceptNode — GAAMA hierarchical concept
│ │ ├── episode.rs # (NEW) EpisodicBuffer — CraniMem bounded buffer
│ │ └── intent.rs # (NEW) SurfacedIntent — CogniFold intent emergence
│ ├── extraction/
│ │ ├── mod.rs
│ │ ├── link_extractor.rs # Deterministic regex‑based link extraction
│ │ ├── entity_extractor.rs # Person/company/meeting entity extraction
│ │ ├── frontmatter.rs # Frontmatter parser (YAML)
│ │ └── concept_extractor.rs # (NEW) LLM‑based concept extraction (nightly only)
│ ├── reconciliation/
│ │ ├── mod.rs
│ │ └── reconciler.rs # LinkReconciler — provenance‑aware diff
│ ├── search/
│ │ ├── mod.rs
│ │ ├── hybrid.rs # HybridSearch — 6 query modes (EdgeQuake‑enhanced)
│ │ ├── keyword.rs # Full‑text keyword search (SurrealDB FTS)
│ │ ├── vector.rs # Vector similarity search (leann‑core or VecLite)
│ │ └── ranking.rs # Backlink boost + CogniFold associative recall decay
│ ├── graph/
│ │ ├── mod.rs
│ │ ├── traversal.rs # GraphTraverser — recursive or graph‑query, temporal windows
│ │ ├── query.rs # graph‑query CLI equivalent (depth, type, direction, timestamp)
│ │ └── self_organization.rs # (NEW) CogniFold topology self‑organization
│ ├── code_graph/
│ │ ├── mod.rs
│ │ ├── extractor.rs # Code symbol extraction (tree‑sitter)
│ │ ├── resolver.rs # Symbol resolution (resolved vs unresolved edges)
│ │ └── query.rs # code‑def, code‑refs, code‑callers
│ ├── gating/
│ │ ├── mod.rs
│ │ ├── utility_scorer.rs # (NEW) CraniMem utility scoring
│ │ └── episodic_buffer.rs # (NEW) Bounded episodic buffer (FIFO, max 1000)
│ ├── consolidation/
│ │ ├── mod.rs
│ │ ├── dream_cycle.rs # Nightly consolidation orchestrator
│ │ ├── truth_compiler.rs # Compiled truth generation with drift detection
│ │ └── feedback_loop.rs # (NEW) SAGE reader‑writer feedback
│ ├── skills/
│ │ ├── mod.rs
│ │ └── skill_registry.rs # 34 skill implementations as agent tools
│ ├── mcp/
│ │ ├── mod.rs
│ │ └── tools.rs # Register all 74+ GBrain MCP tools + new enhancement tools
│ ├── sync/
│ │ ├── mod.rs
│ │ ├── ingester.rs # Markdown file → page + chunks pipeline
│ │ ├── watcher.rs # File system watcher for live sync
│ │ └── backfill.rs # gbrain extract links --source db equivalent
│ ├── jobs/
│ │ ├── mod.rs
│ │ └── cron.rs # 21+ autonomous cron jobs (dream cycle, enrichment, concept extraction)
│ ├── versioning/
│ │ ├── mod.rs
│ │ └── graph_version.rs # (NEW) Mnem‑inspired content‑addressed graph versioning
│ └── storage/
│ ├── mod.rs
│ ├── surrealdb.rs # SurrealDB backend (primary)
│ └── overgraph.rs # (NEW) Optional OverGraph backend for ultra‑fast traversal
text


### 4.2 Dependencies (`Cargo.toml`)

```toml
[package]
name = "gbrain-native"
version = "0.1.0"
edition = "2024"

[dependencies]
# Core INDRAJĀLA deps
tokio = "1"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
serde_yaml = "0.9"
tracing = "0.1"
thiserror = "2"
uuid = { version = "1", features = ["v4"] }
chrono = "0.4"
regex = "1"
pulldown-cmark = "0.12"

# Database backends
surrealdb = "2"
heed = "0.20"

# Vector search
leann-core = { path = "../rag" }
# Optional: veclite = "1.1"

# Tree-sitter for code graph
tree-sitter = "0.24"

# MCP
rmcp = "0.16"

# Optional high‑performance graph backend
# overgraph = "0.2"
# nodedb = "0.1"

5. Database Schema — 9 GBrain Tables + 4 Enhancement Tables
5.1 Core GBrain Tables (ported from gbrain-repo/src/core/schema.ts)
Table	Purpose	Key Fields
pages	One brain page	id, source_id, slug, type, page_kind, title, compiled_truth, timeline, frontmatter, emotional_weight, effective_date
content_chunks	Search unit per page	page_id, chunk_index, chunk_text, chunk_source, embedding, search_vector, language, symbol_name, modality
links	Typed edges between pages	from_page_id, to_page_id, link_type, context, link_source, origin_page_id, origin_field, resolution_type, valid_from, valid_until (temporal validity from OverGraph enhancement)
timeline_entries	Append‑only evidence	page_id, entry_date, entry_text, entry_source, entry_kind
facts	Short‑term/working memory	fact_text, source, confidence, created_at, expires_at
code_edges_chunk	Resolved code edges	from_chunk_id, to_chunk_id
code_edges_symbol	Unresolved symbol references	from_chunk_id, to_symbol_qualified
meetings	Meeting‑specific data	page_id, attendees, date, location, transcript
page_metadata	Extended metadata	page_id, key, value
5.2 Enhancement Tables
Table	Purpose	Source
concept_nodes	GAAMA hierarchical concept nodes	GAAMA — nightly LLM extraction produces topic‑level concept nodes linked to entity pages
episodic_buffer	CraniMem bounded episodic buffer	CraniMem — FIFO buffer, max 1000 entries, utility‑scored, pruned on consolidation
surfaced_intents	CogniFold intent emergence	CogniFold — concept clusters exceeding density threshold produce surfaced intents
graph_versions	Mnem content‑addressed versions	Mnem — each graph mutation produces a version hash; supports diff, merge, rollback
5.3 SurrealDB Schema Definitions

Define all tables using SurrealDB's DEFINE TABLE statements. For graph relationships, use SurrealDB's native RELATE statements:
sql

-- Example: Typed link between two pages
RELATE $from_id->works_at->$to_id
SET context = "...", link_source = "markdown", origin_page_id = $page_id;

For hybrid search, create full‑text indexes:
sql

DEFINE INDEX content_fts ON content_chunks FIELDS chunk_text SEARCH ANALYZER standard;

For vector search, store embeddings in SurrealDB and use vector similarity functions with HNSW indexing via leann‑core.
6. Step‑by‑Step Implementation
Phase 1 — Study the GBrain Source Code

Execute:
bash

git clone https://github.com/garrytan/gbrain gbrain-repo/

Read these files in gbrain-repo/:

    src/core/link-extraction.ts — deterministic link extraction algorithm

    src/core/search/hybrid.ts — hybrid search pipeline with backlink boost

    src/core/graph/ — recursive CTE graph traversal

    src/core/schema.ts or migration files — 9‑table database schema

    src/core/reconciliation.ts — provenance‑aware link reconciliation

    src/mcp/ — all 74 MCP tool definitions

    skills/ — all 34 skill Markdown files

Read the architecture analysis at https://zenn.dev/headwaters/articles/8bc4e8c3119fa3.

Read the research papers at:

    https://arxiv.org/abs/2605.13438 (CogniFold)

    https://arxiv.org/abs/2605.12061 (SAGE)

    https://arxiv.org/abs/2603.15642 (CraniMem)

    https://arxiv.org/abs/2603.27910 (GAAMA)

    https://arxiv.org/abs/2605.13438 (Faulty Memories — related paper)

Study the Rust reference implementations:

    https://github.com/raphaelmansuy/edgequake — EdgeQuake GraphRAG

    https://github.com/Uranid/overgraph — OverGraph embedded graph DB

    https://github.com/rithulkamesh/veclite — VecLite embedded vector DB

Phase 2 — Create Crate Scaffolding and Port Database Schema

Create crates/gbrain-native/ with the full file structure defined in Section 4.1. Add it to the INDRAJĀLA workspace Cargo.toml. Initialize Cargo.toml with the dependencies from Section 4.2. In schema.rs, implement all 13 tables in SurrealDB (9 GBrain core + 4 enhancement). Run cargo check to verify compilation.
Phase 3 — Port the Link Extraction Algorithm

In crates/gbrain-native/src/extraction/link_extractor.rs:

Build a LinkExtractor struct with priority‑ordered regex patterns:
rust

pub struct LinkExtractor {
    patterns: Vec<(Regex, LinkType, u8)>,  // (pattern, link_type, priority)
}

Priority order: founded (priority 1) → invested_in (2) → advises (3) → works_at (4) → attended (5) → page_role (6) → mentions (7). Extract entity references from Markdown content and frontmatter. Return Vec<ExtractedLink> with (from_page_id, to_page_id, link_type, context, link_source, origin_page_id, origin_field, resolution_type). For infrastructure domain, add additional patterns: deployed_on, depends_on, exposes, configured_by, monitored_by.
Phase 4 — Port the Reconciliation Algorithm

In crates/gbrain-native/src/reconciliation/reconciler.rs:

Implement the LinkReconciler that:

    Loads existing links for the current page from SurrealDB

    Groups existing links by link_source

    Extracts new link candidates from current page content + frontmatter

    Computes differential update: links_to_add (new not in existing), links_to_remove (existing eligible not in new), links_to_keep (manual + frontmatter from other pages)

    Applies INSERT and DELETE operations with full audit logging

The critical design rule: manual links are never auto‑deleted; each page is only responsible for its own edges.
Phase 5 — Port the Hybrid Search Pipeline (6‑Mode Enhanced)

In crates/gbrain-native/src/search/hybrid.rs:

Implement 6 query modes (EdgeQuake‑enhanced):

    Mode 1 — Naive vector: Pure HNSW cosine similarity via leann‑core

    Mode 2 — Local: Neighborhood graph traversal (1‑hop from seed nodes)

    Mode 3 — Global: Community‑level graph traversal (PageRank‑weighted)

    Mode 4 — Hybrid: Local graph + vector with RRF fusion

    Mode 5 — Graph‑only: No vector, pure graph traversal with backlink boost

    Mode 6 — Naive hybrid: Vector + graph with RRF fusion (GBrain default)

The full pipeline for Mode 6: intent detection → query expansion → keyword search (SurrealDB FTS) → vector search (leann‑core HNSW) → RRF fusion → cosine re‑score → backlink boost (score *= 1.0 + 0.05 * ln(1 + backlink_count)) → salience + recency boost → deduplication.

Enhancement — CogniFold Associative Recall Decay: After each search, strengthen edges that contributed to successful results (weight += 0.01) and decay edges not traversed for 7 days (weight *= 0.95 per week). The graph reshapes to match actual retrieval patterns.

Air‑gapped mode: Mode 5 (graph‑only) and Mode 3 (keyword + graph) continue to function without embeddings — graph backlink boost alone provides the ranking signal.
Phase 6 — Port the Graph Traversal Engine (Temporal‑Enhanced)

In crates/gbrain-native/src/graph/traversal.rs:

Use SurrealDB's native graph query language with the same constraints as GBrain:

    Max depth 10 (DoS protection, clamped from any higher input)

    Cycle prevention via visited set

    Direction filter (--direction in/out/both)

    Type filter (--type works_at/invested_in/...)

    Enhancement — Temporal validity filter: Only follow edges where valid_from <= query_time AND (valid_until IS NULL OR valid_until > query_time). Enables point‑in‑time knowledge graph queries.

If SurrealDB's graph query language cannot express certain recursive CTE patterns, implement a Rust‑native BFS/DFS traversal using SurrealDB's edge selection with the same constraints.
Phase 7 — Implement the Four Research Enhancements

7.1 CraniMem Gated Write Engine (crates/gbrain-native/src/gating/):

utility_scorer.rs — UtilityScorer struct:

    score(event) = relevance × novelty × goal_alignment

    Relevance: how related is this event to existing knowledge graph entities? (cosine similarity to nearest 5 neighbors)

    Novelty: is this information already present in the graph? (1.0 — max cosine similarity to existing facts)

    Goal alignment: does this relate to any active surfaced intent or operator‑defined priority?

    Threshold: 0.6 — below this, event stays in episodic buffer only

episodic_buffer.rs — EpisodicBuffer struct:

    FIFO queue, max 1000 entries

    Each entry: (event, utility_score, timestamp)

    On consolidation cycle (nightly): replay top 100 utility events into knowledge graph, prune bottom 200

    Queryable as "recent events" with decayed relevance

7.2 CogniFold Intent Surfacing (crates/gbrain-native/src/graph/self_organization.rs):

IntentSurfacer — monitors concept‑cluster density:

    Count linked pages per concept node (e.g., "node‑7 failures")

    When density exceeds threshold (15+ linked pages), auto‑generate surfaced intent: "INVESTIGATE: node‑7 shows persistent failure pattern across 15+ incidents"

    Surfaces intent as a notification in the Oracle Panel

    Auto‑decrements density for acknowledged/acted‑upon intents

7.3 SAGE Reader‑Writer Feedback Loop (crates/gbrain-native/src/consolidation/feedback_loop.rs):

FeedbackLoop — nightly consolidation task:

    Retrieve all searches performed in the last 24 hours

    For each search that used graph links, identify which links contributed to the final answer (were they opened/read?)

    Boost confidence of contributing links (confidence += 0.05)

    Decay confidence of links that were returned but not used (confidence *= 0.95)

    Links with confidence < 0.3 are flagged for human review

7.4 GAAMA Hierarchical Concept Extraction (crates/gbrain-native/src/extraction/concept_extractor.rs):

ConceptExtractor — nightly LLM‑based (runs during dream cycle, not per‑write):

    Step 1 — Verbatim preservation: Raw incident logs, diagnostic traces, conversation transcripts → stored as timeline entries (append‑only)

    Step 2 — Atomic fact extraction: LLM extracts atomic facts from new verbatim entries and links them to entity pages

    Step 3 — Concept synthesis: LLM identifies topic‑level concept nodes connecting fact clusters and generates reflective summaries ("node‑7 failures are correlated with kernel version X.Y and storage driver Z")

Phase 8 — Port the 74 MCP Tools + Enhancement Tools

In crates/gbrain-native/src/mcp/tools.rs:

Register all 74 GBrain MCP tools in INDRAJĀLA's crates/mcp-gateway. Key tool categories:
Category	Tools
Page CRUD	gbrain_page_create, gbrain_page_get, gbrain_page_update, gbrain_page_delete, gbrain_page_search
Search	gbrain_search, gbrain_hybrid_search, gbrain_keyword_search, gbrain_vector_search
Graph	gbrain_graph_query, gbrain_graph_traverse, gbrain_graph_stats, gbrain_graph_version_diff
Link	gbrain_link_add, gbrain_link_remove, gbrain_link_list, gbrain_extract_links
Timeline	gbrain_timeline_add, gbrain_timeline_get, gbrain_timeline_list
Fact	gbrain_fact_add, gbrain_fact_search, gbrain_fact_expire
Code	gbrain_code_def, gbrain_code_refs, gbrain_code_callers
Sync	gbrain_sync, gbrain_ingest, gbrain_watch
Jobs	gbrain_job_submit, gbrain_job_status, gbrain_job_list
Admin	gbrain_doctor, gbrain_storage_status, gbrain_export, gbrain_backfill

NEW enhancement tools:
Tool	Purpose
gbrain_utility_score	Compute CraniMem utility score for an event
gbrain_episodic_query	Query the bounded episodic buffer
gbrain_intents_list	List surfaced intents (CogniFold)
gbrain_intents_acknowledge	Acknowledge/act on a surfaced intent
gbrain_graph_version_diff	Diff between two graph versions (Mnem)
gbrain_graph_version_rollback	Rollback graph to a prior version
gbrain_concept_extract	Trigger GAAMA concept extraction
gbrain_feedback_report	Report on reader‑writer feedback cycle (SAGE)
Phase 9 — Port the 34 Skills as Agent Tools

In crates/gbrain-native/src/skills/skill_registry.rs:

GBrain ships 34 skills — Markdown files that define repeatable agent workflows. Port them as ToolPipeline instances using INDRAJĀLA's tool‑composer crate. Key skills include:

    skill_page_creator — creates a new brain page from a conversation

    skill_page_updater — updates an existing page with new information

    skill_meeting_processor — processes meeting transcripts into structured pages

    skill_entity_enricher — enriches person/company pages with web research

    skill_citation_fixer — fixes broken citations across pages

    skill_dream_cycle — overnight memory consolidation

    skill_link_extractor — backfills links across all pages

    skill_concept_extractor — (NEW) GAAMA hierarchical concept extraction

    skill_intent_surfacer — (NEW) CogniFold intent emergence detection

    skill_graph_health_check — (NEW) checks for orphan nodes, broken links, stale edges

Phase 10 — Port the Autonomous Cron Jobs

In crates/gbrain-native/src/jobs/cron.rs:

Schedule all 21+ cron jobs via turnkeeper:
Job	Schedule	Purpose
dream_cycle	Nightly 2 AM	Memory consolidation — review today's pages, enrich entities, fix citations, extract concepts
link_backfill	Weekly Sunday 3 AM	Re‑extract all links from all pages
entity_enrichment	Daily 6 AM	Enrich person/company/service pages with new information
citation_check	Daily 8 AM	Verify all citations are still valid
concept_extraction	Nightly 3 AM	(NEW) GAAMA hierarchical concept extraction
intent_surfacing	Every 30 min	(NEW) CogniFold intent emergence check
feedback_consolidation	Nightly 4 AM	(NEW) SAGE reader‑writer feedback loop
utility_pruning	Weekly Sunday 2 AM	(NEW) CraniMem episodic buffer pruning
graph_version_snapshot	Daily 1 AM	(NEW) Mnem content‑addressed version snapshot
Phase 11 — Port the Mnem Graph Versioning

In crates/gbrain-native/src/versioning/graph_version.rs:

Implement content‑addressed graph versioning inspired by Mnem:

    Each graph mutation produces a new version hash (SHA‑256 of the diff)

    Versions form a DAG (directed acyclic graph) — merges from different agents are supported

    diff(version_a, version_b) returns added/removed/modified nodes and edges

    merge(version_a, version_b) produces a conflict‑resolved merge using embedding similarity for entity resolution

    rollback(target_version) reverts the knowledge graph to a prior state, preserving the audit trail

    Versions stored in graph_versions table with parent hash(es), timestamp, and author

Phase 12 — Integration with INDRAJĀLA

Wire into the agent loop (crates/agents/src/react.rs):

    Register all GBrain‑native tools alongside existing tools

    The agent can now create brain pages from diagnostic sessions, link incidents to affected services, and query the knowledge graph for blast‑radius analysis

Wire into the Oracle Panel (ui/aether/src/components/oracle/OracleChat.tsx):

    New Oracle commands: "Remember this incident", "Who owns payment‑service?", "Show me all incidents related to node‑7"

    The knowledge graph enriches every Oracle response with structured context

Wire into the curiosity daemon (crates/curiosity/src/daemon.rs):

    The curiosity daemon writes research findings into GBrain pages

    Autonomous research compounds over time — the brain gets smarter every night

Wire into the healing pipeline (crates/healing/src/pipeline.rs):

    Each healing action creates a brain page with compiled_truth (what was fixed) and timeline (the step‑by‑step evidence)

    Graph links connect incidents → affected services → root causes → fixes → operators

Wire into the meta‑critic (crates/meta-critic/src/critic.rs):

    Meta‑critic reviews write improvement rules as brain pages

    Self‑improvement knowledge is permanently stored and queried

Phase 13 — Add to Startup Sequence

In the Assembly Prompt startup sequence, add after Phase D (AI Engine Init):
text

30.11. Initialize GBrainEngine — run schema migrations for all 13 tables
30.12. Load all 34 skills and register as agent tools
30.13. Start file system watcher for live Markdown sync
30.14. Start autonomous cron jobs via turnkeeper (dream cycle, link backfill, concept extraction, etc.)
30.15. Register all 74+ GBrain MCP tools + enhancement tools in the MCP gateway
30.16. Seed initial brain pages from existing platform documentation, incident history, and knowledge base
30.17. Run initial graph version snapshot

Phase 14 — Add to Configuration

In config/indrajala.toml:
toml

[gbrain]
enabled = true
brain_dir = "/var/lib/indrajala/brain"
db_backend = "surrealdb"
embedding_model = "local"
auto_extract_links = true
backlink_boost_enabled = true
dream_cycle_enabled = true
dream_cycle_schedule = "0 2 * * *"
max_graph_depth = 10

# CraniMem gated memory
[gbrain.gating]
utility_threshold = 0.6
episodic_buffer_size = 1000
prune_interval = "0 2 * * 0"

# CogniFold intent surfacing
[gbrain.intents]
cluster_density_threshold = 15
surface_check_interval_minutes = 30
auto_decay_days = 7

# SAGE feedback loop
[gbrain.feedback]
consolidation_schedule = "0 4 * * *"
link_confidence_boost = 0.05
link_confidence_decay = 0.95
min_confidence = 0.3

# GAAMA concept extraction
[gbrain.concepts]
extraction_schedule = "0 3 * * *"
max_concepts_per_cycle = 50

# Mnem versioning
[gbrain.versioning]
snapshot_schedule = "0 1 * * *"
max_versions = 1000

7. Verification Checklist

    cargo build --release compiles with gbrain-native crate

    Schema migrations create all 13 tables in SurrealDB on first run

    Link extraction correctly identifies works_at, founded, invested_in, advises, attended, deployed_on, depends_on from Markdown

    Link reconciliation respects provenance — manual links are never auto‑deleted

    Hybrid search returns results in all 6 query modes

    Backlink boost improves ranking: score *= 1.0 + 0.05 * ln(1 + backlink_count)

    Graph traversal with depth=2 returns correct multi‑hop results

    Graph traversal with depth=100 is clamped to 10

    Temporal validity filter: edges with valid_until < query_time are excluded

    CraniMem utility scorer gates writes — only high‑utility events enter the graph

    Episodic buffer correctly prunes low‑utility entries on consolidation

    CogniFold intent surfacing detects concept cluster exceeding threshold

    SAGE feedback loop adjusts link confidence based on retrieval outcomes

    GAAMA concept extraction produces hierarchical concept nodes nightly

    Mnem versioning produces content‑addressed snapshots and supports diff

    All 74+ GBrain MCP tools + enhancement tools registered and callable via MCP gateway

    Dream cycle runs overnight and enriches pages

    Page creation from agent diagnostic session works

    Timeline entries are append‑only — existing entries never modified

    Compiled truth is rewritten when new information arrives

    Compiled truth drift detection triggers reversion to raw timeline when drift detected

    Air‑gapped mode: keyword search + backlink boost work without embeddings

    cargo test -p gbrain-native passes all unit and integration tests

    Benchmark: P@5 ≥ 45%, R@5 ≥ 95% on a 200‑page infrastructure corpus

8. Reference — Which GBrain Source Files Map to Which Rust Modules
GBrain Source (TypeScript)	Rust Module to Create
src/core/link-extraction.ts	crates/gbrain-native/src/extraction/link_extractor.rs
src/core/reconciliation.ts	crates/gbrain-native/src/reconciliation/reconciler.rs
src/core/search/hybrid.ts	crates/gbrain-native/src/search/hybrid.rs
src/core/graph/traversal.ts	crates/gbrain-native/src/graph/traversal.rs
src/core/schema.ts / migrations	crates/gbrain-native/src/schema.rs
src/mcp/tools/*.ts	crates/gbrain-native/src/mcp/tools.rs
skills/*.md	crates/gbrain-native/src/skills/skill_registry.rs
src/core/jobs/cron.ts	crates/gbrain-native/src/jobs/cron.rs
src/core/page/lifecycle.ts	crates/gbrain-native/src/engine.rs
src/core/code/extractor.ts	crates/gbrain-native/src/code_graph/extractor.rs
9. Repository Clone Commands
bash

# === PRIMARY SOURCE ===
git clone https://github.com/garrytan/gbrain gbrain-repo/

# === RUST REFERENCE IMPLEMENTATIONS ===
git clone https://github.com/raphaelmansuy/edgequake neural-repo/edgequake
git clone https://github.com/rithulkamesh/veclite neural-repo/veclite
git clone https://github.com/Uranid/overgraph neural-repo/overgraph

# === OPTIONAL HIGH‑PERFORMANCE BACKENDS ===
# git clone https://github.com/Uranid/mnem neural-repo/mnem
# git clone https://github.com/nambok/mentedb neural-repo/mentedb

10. Summary — What This Gives INDRAJĀLA

After implementing crates/gbrain-native, INDRAJĀLA gains:

    A self‑wiring knowledge graph that extracts typed relationships from Markdown with zero LLM calls — reproducible, fast, and cost‑free, with infrastructure‑specific link types (deployed_on, depends_on, exposes)

    6‑mode hybrid search (naive vector, local graph, global graph, hybrid, graph‑only, naive hybrid) — works in air‑gapped mode without embeddings via graph‑only and keyword‑based modes

    Provenance‑aware reconciliation — manual links never auto‑deleted; each page is only responsible for its own edges

    Temporal graph traversal — point‑in‑time queries ("who owned this service last month?"), valid‑from/valid‑until windows, depth‑limited with cycle prevention

    CraniMem gated memory — utility‑scored write gating prevents noise from entering long‑term storage; bounded episodic buffer preserves recent events without polluting the graph

    CogniFold intent surfacing — concept clusters exceeding density threshold auto‑generate investigation prompts, making memory proactive not passive

    SAGE self‑evolving feedback — reader‑writer loop adjusts link confidence based on actual retrieval outcomes; the graph improves without human intervention

    GAAMA hierarchical concepts — nightly LLM extraction builds topic‑level concept nodes and reflective summaries, creating three‑level knowledge (episodes → entities → concepts)

    Mnem versioned graphs — content‑addressed snapshots, diffable, mergeable, rollback‑able. Every knowledge change is auditable

    "Faulty Memories" protection — compiled truth drift detection prevents LLM‑consolidated summaries from degrading over time; raw evidence is always preserved

    74+ MCP tools + 34 skills — any agent can read and write the brain through standardized MCP protocol

    21+ autonomous cron jobs — the dream cycle runs nightly: consolidating, enriching, extracting concepts, surfacing intents, pruning noise, versioning state

    Compiled truth + append‑only timeline — current understanding is fresh; evidence is never lost

    Zero external dependencies — no Bun, no PGLite, no TypeScript, no npm packages. Everything is Rust, embedded in INDRAJĀLA's single binary

    Permanent ownership — even if the upstream GBrain repository is deleted tomorrow, INDRAJĀLA retains the full self‑wiring knowledge graph capability — owned, maintained, and evolved as part of the product


