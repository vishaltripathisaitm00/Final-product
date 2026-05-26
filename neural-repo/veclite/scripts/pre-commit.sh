#!/bin/sh
cargo fmt --all -- --check || exit 1
cargo clippy --workspace -- -D warnings || exit 1
cargo test --workspace || exit 1
