# VecLite Architecture

VecLite is built using a modular workspace structure in Rust. This design ensures separation of concerns, enables targeted performance optimizations, and allows for extensive cross-language support via a robust Foreign Function Interface (FFI).

## Workspace Structure

The VecLite codebase is divided into several primary crates:

### 1. `veclite-core`
The `veclite-core` crate is the heart of the engine. It defines the core abstractions, trait interfaces, and domain models used throughout the system.
- **Traits**: Defines interfaces for index implementations, storage backends, and distance metrics (e.g., Cosine, L2, Dot Product).
- **Data Models**: Structs for representing Vectors, Document IDs, and Metadata payloads.
- **Orchestration**: Glues together the storage layer and the index layer to provide a cohesive `VecLite` database instance.

### 2. `veclite-storage`
The `veclite-storage` crate handles the persistence and layout of data on disk. Since VecLite is heavily inspired by SQLite, this component focuses on providing a durable, single-file database format.
- **Memory-Mapped Files**: Heavy usage of memory-mapping (`mmap`) to provide high-speed, zero-copy reads of vectors.
- **Write-Ahead Logging (WAL)**: Ensures crash resilience and atomic operations when inserting or deleting data.
- **Metadata Management**: Optimized key-value layout for storing document metadata and enabling fast secondary filtering.

### 3. `veclite-index`
The `veclite-index` crate houses the vector search algorithms. While it supports exact search (flat indexing), its flagship feature is the HNSW implementation.
- **HNSW Graph**: A highly concurrent, hierarchical graph index tailored for Approximate Nearest Neighbor (ANN) search.
- **SIMD Accelerations**: Hardware-accelerated distance calculations using modern CPU instruction sets (AVX-512, NEON) to minimize latency during graph traversal.
- **Heuristic Algorithms**: Fine-tuned neighbor selection heuristics to maintain high recall while reducing graph edge bloat.

### 4. `veclite-ffi`
The `veclite-ffi` crate is crucial for VecLite's ecosystem. It exposes a C-compatible Application Binary Interface (ABI) over the `veclite-core` functionality.
- **Zero-Cost Abstractions**: Exposes Rust functions as `extern "C"` functions, minimizing overhead when called from other languages.
- **Memory Management**: Safe boundary handling, ensuring memory allocated in Rust is explicitly freed by the client languages via provided teardown functions.
- **Bindings Foundation**: Serves as the bedrock for the Python, Go, C++, and Zig client libraries, ensuring they all share the exact same battle-tested underlying engine.

## Data Flow

1. **Write Path**: Data enters via the FFI or Server layer, passes through `veclite-core`, is durably recorded in `veclite-storage` (WAL and pages), and asynchronously triggers graph updates in `veclite-index`.
2. **Read Path**: Queries flow through `veclite-core` into `veclite-index`, traversing the HNSW graph using SIMD-accelerated distance metrics. Results are fetched from `veclite-storage` if metadata or actual vectors are requested, before being serialized and returned to the client.