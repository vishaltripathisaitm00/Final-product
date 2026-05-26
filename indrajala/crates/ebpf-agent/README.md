# indrajala-ebpf-agent — STATUS: STUB / RESERVED

> ⚠ **This crate is a reserved namespace, not a working implementation.**

Current LOC: < 5. eBPF-based kernel-level observability is a 2026 AIOps
**table-stake** that this crate is intended to deliver — but the implementation
has not yet been written.

**Planned scope** (see `comprehensive-documentation.md` §19, Tier 2):
- Aya-rs-based programs for TC monitoring, syscall tracing, TCP retransmit, IO.
- Userspace agent that streams metrics into `crates/predict` and the UI heatmap.
- Cross-compilation guarded behind a `ebpf` cargo feature so the default build
  remains portable to non-Linux dev hosts.

Until that work lands, **do not depend on this crate**. Use the existing
metrics surface (`metrics`, OTel exporter) for kernel-adjacent signals.
