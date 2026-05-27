.PHONY: test fmt clippy property verify-kani python-compile coverage-rust coverage-python ui-typecheck ui-build mcp-conformance mcp-local-conformance chaos-plan dspy-prompts secret-scan release-local

test:
	cargo test --workspace --no-fail-fast

fmt:
	cargo fmt --check

clippy:
	cargo clippy --workspace --all-targets --no-deps -- -D warnings

property:
	PROPTEST_CASES=1000 cargo test -p indrajala-core --test proptest_ring_buffer -p indrajala-agents --test proptest_react -- --test-threads=1

verify-kani:
	cargo kani -p indrajala-core --harness proof_fifo_order_is_preserved

python-compile:
	python -m compileall -q braincore

coverage-rust:
	cargo llvm-cov --workspace --html --output-dir reports/rust-coverage

coverage-python:
	python -m pytest --cov=braincore --cov-report=html:reports/python-coverage --cov-fail-under=85 braincore/tests

ui-typecheck:
	npm --prefix ui run typecheck

ui-build:
	npm --prefix ui run build

mcp-conformance:
	npx mcpvals eval mcp-eval.config.ts

mcp-local-conformance:
	cargo test -p indrajala-conformance -p indrajala-mcp-gateway

chaos-plan:
	docker compose -f docker-compose.chaos.yml config

dspy-prompts:
	python braincore/dspy_pipeline.py

secret-scan:
	./scripts/secret_scan.sh

release-local: fmt clippy test property verify-kani python-compile coverage-python ui-typecheck ui-build mcp-local-conformance chaos-plan secret-scan
