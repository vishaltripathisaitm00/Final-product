#!/usr/bin/env bash
set -euo pipefail

CRATES=(
    "neural-engine"
    "signal-ingestion"
    "correlation-engine"
    "story-generator"
    "kanban-adapter"
    "agent-core"
    "agent-swarm-engine"
    "workflow-orchestrator"
    "sandbox-manager"
    "tool-gateway"
    "policy-engine"
    "approval-engine"
    "remediation-engine"
    "rollback-engine"
    "verification-engine"
    "knowledge-engine"
    "graph-engine"
    "model-router"
    "learning-engine"
    "redaction-engine"
)

mkdir -p crates

for c in "${CRATES[@]}"; do
    echo "Creating crate: $c"
    mkdir -p "crates/$c/src"
    
    # Write Cargo.toml
    cat << EOF > "crates/$c/Cargo.toml"
[package]
name = "$c"
version = "0.1.0"
edition = "2021"

[dependencies]
tokio = { workspace = true }
serde = { workspace = true }
serde_json = { workspace = true }
tracing = { workspace = true }
anyhow = { workspace = true }
thiserror = { workspace = true }
chrono = { workspace = true }
EOF

    # Write src/lib.rs
    cat << EOF > "crates/$c/src/lib.rs"
//! Crate $c for Indrajāla V2
use tracing::info;

pub fn init() {
    info!("Initializing $c module...");
}
EOF
done

echo "=== All skeleton crates initialized in v2_workspace ==="
