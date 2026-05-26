// ui/aether-server/src/sneExtensions.ts — SNE v4.0 §10 reserved hooks
//
// These identifiers are reserved by the Sovereign Neural Engine spec so
// future capability injections have a stable name to plug into. They are
// intentionally non-functional today — overloading any of them with an
// unrelated meaning is forbidden by the spec.
//
// When you implement one, add a real module here and re-export it; the
// rest of the BFF can then `import { EXT_X } from "./sneExtensions.js"`
// without rippling change across call sites.

export type SneExtensionHook =
  | "EXT_WASM_SANDBOX"
  | "EXT_EBPF_TELEMETRY"
  | "EXT_QUANTUM_SAFE_TLS"
  | "EXT_MULTICLUSTER_MESH"
  | "EXT_AI_COST_BID"
  | "EXT_COMPLIANCE_FRAMEWORK"
  | "EXT_CHAOS_ENGINEERING"
  | "EXT_CARBON_AWARE"
  | "EXT_LLMOPS";

export interface SneExtensionDescriptor {
  hook: SneExtensionHook;
  reserved_for: string;
  available: boolean;
}

export const SNE_EXTENSIONS: readonly SneExtensionDescriptor[] = [
  { hook: "EXT_WASM_SANDBOX",       reserved_for: "WebAssembly-based execution sandbox (replaces shell sandbox).",              available: false },
  { hook: "EXT_EBPF_TELEMETRY",     reserved_for: "eBPF-based kernel-level observability injection.",                            available: false },
  { hook: "EXT_QUANTUM_SAFE_TLS",   reserved_for: "Post-quantum cryptography certificate profiles.",                             available: false },
  { hook: "EXT_MULTICLUSTER_MESH",  reserved_for: "Federation across multiple clusters via Submariner / Skupper.",               available: false },
  { hook: "EXT_AI_COST_BID",        reserved_for: "Spot / preemptible instance bidding agent for cost optimization.",            available: false },
  { hook: "EXT_COMPLIANCE_FRAMEWORK", reserved_for: "SOC2 / ISO27001 / PCI-DSS automated evidence collection.",                  available: false },
  { hook: "EXT_CHAOS_ENGINEERING",  reserved_for: "Scheduled chaos experiments (Chaos Mesh / LitmusChaos).",                     available: false },
  { hook: "EXT_CARBON_AWARE",       reserved_for: "Carbon-aware scheduling (shift workloads to low-carbon regions).",            available: false },
  { hook: "EXT_LLMOPS",             reserved_for: "Versioning and A/B testing of the SNE's own sub-prompts.",                    available: false },
] as const;
