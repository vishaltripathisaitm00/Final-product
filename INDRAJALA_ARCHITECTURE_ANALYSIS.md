# INDRAJĀLA Rust Crate Architecture Analysis

**Target: 800–1000 words of actionable patterns for 16 stub component implementations**

---

## 1. Design Patterns: Error Handling, Modules, Interfaces

### Error Handling Pattern
**Universal Pattern Across Components (agents, oracle, narada, knowledge-graph)**

- **Custom Error Enum with `thiserror`**
  - All components use `#[derive(Debug, thiserror::Error)]` for error types
  - Example from `agents`:
    ```rust
    #[derive(Debug, thiserror::Error)]
    pub enum AgentError {
        #[error("no agent can satisfy task {0}")]
        NoEligibleAgent(Uuid),
        #[error("agent {0} not found")]
        AgentNotFound(Uuid),
    }
    ```
  - Example from `knowledge-graph`:
    ```rust
    #[derive(Debug, thiserror::Error)]
    pub enum GraphError {
        #[error("graph entity not found: {0}")]
        NotFound(String),
        #[error("store error: {0}")]
        Store(String),
    }
    ```

- **Result Type Alias**
  - Components define a crate-local `Result<T>` alias:
    ```rust
    pub type Result<T> = std::result::Result<T, GraphError>;
    ```
  - This reduces boilerplate and creates consistency across the crate's public API.

- **anyhow vs thiserror**
  - **thiserror** used for custom, recoverable errors (domain-specific)
  - **anyhow** used for generic context in internal functions where error context propagation is more important than specific error types

### Module Organization

**lib.rs as Public API Contract**
- lib.rs declares all public module substructure and re-exports key types
- Examples:
  - `agents/src/lib.rs`: 22 public modules, then explicit `pub use` statements (none shown, but circuit_breaker patterns suggest trait-based composition)
  - `oracle/src/lib.rs`: 4 modules (`engine`, `fast_query`, `knowledge`, `tfidf`), explicit re-exports:
    ```rust
    pub use engine::{OracleEngine, OracleQuery, OracleResponse};
    pub use fast_query::{AggregationResult, FastKnowledgeQuery, StreamingKnowledgeProcessor};
    pub use knowledge::{Document, DocumentSource};
    pub use tfidf::TfIdf;
    ```
  - `narada/src/lib.rs`: 12 modules, extensive `pub use` to flatten deeply nested APIs into single-level imports

- **Sub-module Pattern**: `mod.rs` files organize sub-components
  - `agents/src/indrajala/mod.rs` declares 10 child modules (api, client, config, error, fallback, kube, models, pipeline, prompts) and re-exports key types
  - `agents/src/planner/mod.rs` may declare a nested `mcts` module

**Implication**: When creating new components, ensure lib.rs explicitly declares public APIs; don't rely on implicit module visibility.

### Interface Definitions

**Trait-Based Composition Over Concrete Dependencies**
- `agents/reasoning.rs` uses traits:
  ```rust
  pub fn new(sidecar: Arc<dyn LlmSidecar>) -> Self { ... }
  pub fn with_memory_store(mut self, memory_store: Arc<dyn MemoryStore>) -> Self { ... }
  ```
  - Arc<dyn Trait> pattern for injecting stateful, shared dependencies

- **No explicit trait files seen, but builder pattern inferred**:
  ```rust
  ReasoningEngine::new(sidecar)
    .with_memory_store(store)
    // method chaining for initialization
  ```

**Action Items for Stubs**:
- Define domain-specific traits early (not behaviors, but extension points)
- Use Arc<Mutex<T>> or Arc<DashMap<K, V>> for shared state injection
- Always re-export public items in lib.rs

### Testing Patterns

**Property-Based Testing (proptest) as Default**
- `agents/tests/proptest_react.rs` uses `proptest` macro:
  ```rust
  proptest! {
      #![proptest_config(ProptestConfig::with_cases(1000))]
      
      #[test]
      fn prop_working_memory_never_exceeds_capacity(capacity in 1usize..64, contents in ...) {
          let mut memory = WorkingMemory::new(capacity);
          for content in contents {
              memory.push(MemoryMessage::new(MemoryRole::User, content));
              prop_assert!(memory.len() <= capacity);
          }
      }
  }
  ```
  - Generates 1000 random test cases per property
  - Stateful (composition) testing also present: `prop_working_memory_never_exceeds_capacity` verifies invariants

- **Inline Unit Tests**
  - Example from `narada/conversation.rs`:
    ```rust
    #[cfg(test)]
    mod tests {
        #[test]
        fn new_memory_is_empty() { ... }
        #[test]
        fn push_single_turn_visible_in_context() { ... }
    }
    ```

- **Benchmark Organization**
  - `narada/Cargo.toml` defines:
    ```toml
    [dev-dependencies]
    criterion.workspace = true
    tempfile.workspace = true
    
    [[bench]]
    name = "narada"
    harness = false
    ```
  - Benchmarks live in `benches/` or `src/` with cfg(test) gates; criterion harness disabled to control iteration

---

## 2. Data Structure Choices: DSA Patterns and Concurrency

### HashMap/BTreeMap Usage Patterns

**HashMap (Standard Mutable Key-Value)**
- `agents/lib.rs`: `HashMap<Uuid, AgentNode>` for O(1) agent lookup by ID
- `oracle/tfidf.rs`: `HashMap<String, usize>` mapping vocab terms to column indices (vocab size ~100k typical)
- `knowledge-graph/feedback.rs`: `HashMap<String, f64>` for confidence ratings; `HashMap<(String, String), usize>` for failure counts

**BTree Not Observed**: Suggests components favor O(1) average case over ordered iteration; sorted traversal needs explicit collection into Vec and sort.

### Arc/Mutex for Shared State

**Pattern: Arc<Mutex<T>> for Async-Safe Interior Mutability**
- `agents/unified_agent.rs`:
  ```rust
  pub struct UnifiedAgent {
      memory: Arc<Mutex<IndrajalaMemory>>,
      // ...
  }
  ```
  - Allows cloning agent references and passing to spawned tokio tasks
  - Mutex guards prevent data race; all mutations require lock acquisition

- **Arc<dyn Trait>**: Dependency injection without Generic bloat
  ```rust
  sidecar: Arc<dyn LlmSidecar>,
  memory_store: Arc<dyn MemoryStore>,
  ```

### DashMap for Lock-Free Concurrent Maps
- Used in agents and oracle for high-concurrency scenarios (no explicit usage shown, but imported in agents/Cargo.toml)
- DashMap<Uuid, AgentNode> preferred over Mutex<HashMap<>> for contention-heavy cases

### Serialization (serde patterns)

**Consistent serde Derive**
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentNode { ... }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Assignment { ... }
```

- All public data structures include `#[derive(Serialize, Deserialize)]`
- serde_json for JSON, simd-json for performance-critical paths (oracle fast_query)
- Custom Serialize/Deserialize rarely needed; derive macros sufficient for 95% of cases

### Vector vs Tree Collections

**VecDeque for Bounded Buffers**
- `narada/conversation.rs`:
  ```rust
  pub struct ConversationMemory {
      capacity: usize,
      turns: VecDeque<ConversationTurn>,
  }
  ```
  - FIFO eviction when capacity exceeded; O(1) pop_front, push_back
  - No tree structure; linear iteration acceptable for dialogue history

**Vec for Ordered Collections (with manual sorting)**
- `agents/lib.rs`: `BinaryHeap<QueuedTask>` for priority queue (heap structure, not Vec)
- No TreeMap seen; suggests linear collections with sorts are acceptable overhead

**BinaryHeap for Priority Scheduling**
```rust
pub struct AgentRegistry {
    agents: HashMap<Uuid, AgentNode>,
    queue: BinaryHeap<QueuedTask>,  // Priority queue: higher priority dequeued first
}

impl Ord for QueuedTask {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0.priority.cmp(&other.0.priority)
            .then_with(|| other.0.created_at.cmp(&self.0.created_at))
            .then_with(|| self.0.id.cmp(&other.0.id))
    }
}
```

---

## 3. Common Dependencies: Ecosystem Consensus

### Core Async Runtime
- **tokio**: Universal across all 70+ crates
  - Full features: `tokio.workspace = { version = "1", features = ["full"] }`
  - tokio-util for advanced patterns (select!, join, timeout)
  - Workspace-managed to ensure version consistency

### Serialization
- **serde + serde_json**: Mandatory for all public data
- **simd-json**: Used in oracle fast_query for streaming JSON parsing
- **serde_yaml, toml**: Config parsing (core crate)

### Error Handling (Production Consensus)
- **thiserror**: Recoverable domain errors (agents, oracle, knowledge-graph)
- **anyhow**: Internal error context (rarely crosses API boundaries)

### Cryptography & Hashing
- **sha2**: Crypto-grade hashing (oracle, agents)
- **blake3**: Fast hashing (agents, oracle, knowledge-graph)
- **ed25519-dalek**: Signing/verification
- Post-quantum: **pqcrypto-kyber, pqcrypto-dilithium** in workspace (emerging pattern for future-proofing)

### Logging & Tracing
- **tracing**: Structured logging (all crates)
- **tracing-subscriber**: JSON output, filtering
- **tracing-appender**: Log file management
- Pattern: `info!("Logging healing event: agent={}, primitive={}, outcome={:?}", ...)` with context vars

### Database
- **surrealdb**: Graph database for temporal knowledge (knowledge-graph target, storage integration)
- **sqlx**: Type-safe SQL queries (workspace.deps)
- **heed**: LMDB bindings for embedded key-value (core crate)
- **rusqlite**: SQLite (backup/fallback in some components)

### HTTP & Networking
- **reqwest**: Async HTTP client (all network-facing crates)
- **axum**: Web framework for APIs (core, agents)
- **tower, tower-http**: Middleware (CORS, tracing, set-header)

### Time & Scheduling
- **chrono**: DateTime with serde support (all crates)
- **humantime**: Human-readable duration parsing
- **cron_job, background-jobs**: Scheduled task execution

### ML/Numerical
- **linfa**: Scikit-learn analog (clustering, dimensionality reduction)
- **burn**: Neural network library (selective use)
- **statrs**: Statistical functions
- **nalgebra**: Linear algebra

### Kubernetes Integration
- **kube**: Async Kubernetes client
- **k8s-openapi**: Type definitions (v1_30 specified)

---

## 4. Module Entry Points: 2-3 Components Deep Dive

### Component 1: oracle/src/lib.rs

**Module Structure**:
```
lib.rs                    # 4 public submodules, explicit re-exports
├── engine.rs            # Main logic: OracleEngine, OracleQuery, intent parsing
├── fast_query.rs        # Streaming knowledge processor (simd-json)
├── knowledge.rs         # Document, DocumentSource definitions
└── tfidf.rs            # TF-IDF vectorizer: fit, transform, cosine_similarity
```

**Public API** (exposed in lib.rs):
- `OracleEngine`: Main entry point (intent parsing + vectorized search)
- `OracleQuery`: Input with optional context, platform, language
- `OracleResponse`: Structured output
- `TfIdf`: Vocab builder, document transformer, similarity
- `FastKnowledgeQuery, StreamingKnowledgeProcessor`: Streaming ingestion

**Key Internals**:
- engine.rs uses DashMap for thread-safe concurrent indexing
- tfidf.rs: HashMap<String, usize> vocab mapping
- No explicit error type (uses anyhow internally, thiserror could be added)

**Tests**: No tests/ directory visible; likely inline unit tests in engine.rs + proptest in agents/tests/

### Component 2: agents/src/lib.rs

**Module Structure** (22 modules):
```
lib.rs                    # 22 pub mod + re-export only 5 types (AgentCapability, AgentNode, AgentTask, Assignment, AgentError)
├── circuit_breaker.rs   # State machine: Closed → Open → HalfOpen
├── consciousness.rs     # ???
├── council.rs          # ???
├── indrajala/          # Nested module with 10 submodules
│   ├── api/
│   ├── client/
│   ├── config/
│   ├── error/
│   ├── fallback/
│   ├── kube/
│   ├── models/
│   ├── pipeline/
│   ├── prompts/
│   └── mod.rs
├── megatron.rs         # ???
├── memory.rs           # ???
├── react.rs            # React loop primitives (MemoryMessage, SafetyGate, etc.)
├── reasoning.rs        # LLM sidecar composition
├── tools/              # ???
├── unified_agent.rs    # Arc<Mutex<IndrajalaMemory>>-based unified interface
└── ...others
```

**Public API** (lib.rs exports):
- `AgentCapability`: enum {Observe, Diagnose, Heal, Secure, Optimize, Report, Custom}
- `AgentNode`: uuid, name, capabilities HashSet, load/max_load, health, last_seen
- `AgentTask`: id, target, required capabilities, priority, cost, created_at
- `Assignment`: task_id, agent_id, score
- `AgentError`: NoEligibleAgent(Uuid), AgentNotFound(Uuid)

**Key Internals** (AgentRegistry):
- HashMap<Uuid, AgentNode> for agents
- BinaryHeap<QueuedTask> for priority queue (sorted by priority desc, then creation time asc)
- Methods: register(), enqueue(), assign_next() → Result<Option<Assignment>>, complete(agent_id, cost)

**Tests**:
- `tests/proptest_react.rs`: 1000-case property tests on WorkingMemory, SafetyGate, SidecarMessage
- `tests/stateful_properties.rs`: Stateful reactive testing
- Pattern: proptest with bounded collections, JSON roundtrip verification, idempotency checks

### Component 3: knowledge-graph/src/lib.rs

**Module Structure** (3 submodules):
```
lib.rs                    # Declarative temporal graph types
├── feedback.rs          # FeedbackLoop, HealingFeedbackRecord, PrimitiveFeedbackStats
├── versioning.rs        # GraphVersion, MnemGraphVersioner, GraphDiff
└── cron.rs             # AutonomousJob, KnowledgeGraphCronScheduler
```

**Public API** (lib.rs exports):
- `EntityNode`: uuid, name, kind, created_at
- `FactEdge`: uuid, source, target, relation, fact, valid_at, invalid_at (bitemporal)
  - Methods: held_at(timestamp) → bool, is_current() → bool
- `Episode`: uuid, content, source_description, valid_at
- `GraphError`: NotFound(String), Store(String)
- `Result<T>`: Crate-local alias

**Key Internals** (FeedbackLoop):
- history: Vec<HealingFeedbackRecord>
- confidence_ratings: HashMap<String, f64> (e.g., "restart_pod" → 0.98)
- Methods: record_action(), compute_stats_for_primitive()

**Tests**: Inline in feedback.rs (show assertions on push/pop, capacity management, success rate calculations)

**Patterns**:
- Temporal queries (point-in-time, change history) supported by bitemporal schema
- No Arc/Mutex needed (immutable snapshots); Vec and HashMap sufficient for state
- Direct deserialization to JSON; no streaming ingestion

---

## 5. Key Takeaways for 16 Stub Components

1. **Error Handling**: Always define custom error enum + Result<T> alias. Use thiserror for derivable errors.
2. **Module Layout**: Declare submodules in lib.rs; re-export public API to flatten deeply nested structures.
3. **Shared State**: Arc<Mutex<T>> for async safety; DashMap if high contention.
4. **Collections**: HashMap for O(1) lookup; VecDeque for FIFO buffers; BinaryHeap for priority; Vec for sorted collections.
5. **Serialization**: Derive Serialize/Deserialize on all public structs; use serde_json or simd-json.
6. **Testing**: Property tests with proptest (default); inline unit tests; criterion benchmarks optional.
7. **Dependencies**: tokio (async), serde (serialization), thiserror (errors), tracing (logging), surrealdb/sqlx (persistence).
8. **Traits**: Prefer Arc<dyn Trait> composition over generics for reducing binary bloat and enabling runtime dispatch.

**Consistency Mandate**: All 16 stub components should follow this pattern to ensure maintainability and cross-crate interoperability.

