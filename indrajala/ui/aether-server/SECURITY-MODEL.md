# INDRAJALA · Agent Tool Security Model

This document describes the security guarantees that every agentic tool must satisfy and how new tools should be wired in without weakening them.

## 1. Threat model

| Threat | Mitigation |
|---|---|
| SSRF — agent fetches `http://169.254.169.254/…` and exfiltrates cloud-metadata | Egress allowlist + private/loopback CIDR deny-list in `securityPolicy.ts` |
| Secret leakage — API keys / tokens land in tool results, audit log, or model prompt | `redactSecrets()` strips env-var values + token patterns from every tool output |
| Context explosion — one bad scrape blows the model's working memory | `clampToolOutput()` (24 KB / 400 lines hard cap) + `squeeze_volatile_output` in `crates/agents/src/react.rs` |
| Credential forwarding — operator's session token leaks to a third-party host | `safeFetch()` strips `Authorization`, `Cookie`, `X-Api-Key` headers from outbound calls |
| Untrusted code execution — agent runs arbitrary HTML/JS/Python on the server | No server-side code execution. HTML stripped of `<script>`/`<style>`/`<iframe>`/`<svg>`. Future Python sandbox runs in browser via Pyodide. |
| Mutation without approval | `blockUnauthorizedMutation()` + `permission_mode` gate (plan / auto / full_access) |
| Tool repetition / forgetting prior steps | Tool Execution Ledger (AGENTS.md §3 Guideline 2) — system message tracks every step |
| Verbose stderr/stdout poisoning context | `squeeze_volatile_output()` keeps signal lines + last 30, elides the rest |
| Prompt injection from a fetched page | HTML is converted to plain text before reaching the model. The model treats fetched text as data, not instruction (system prompt rule §ACCURACY CONTRACT). |

## 2. Egress policy

Defined in `src/securityPolicy.ts`.

### Default allowlist (compiled-in)

- Search providers: `api.search.brave.com`, `api.tavily.com`, `duckduckgo.com`
- Docs hosts: `kubernetes.io`, `docs.openshift.com`, `docs.podman.io`, `developer.hashicorp.com`, `developer.mozilla.org`
- GitHub: `github.com`, `api.github.com`, `raw.githubusercontent.com`

### Extending at deploy time

```bash
export INDRAJALA_EGRESS_ALLOW="my-internal-wiki.example.com,docs.mycompany.local"
```

Comma-separated host suffixes are added to the allowlist. **Never set this to `*`.**

### Deny-list (always enforced, cannot be overridden by env)

- `169.254.169.254` (AWS / GCP / Azure metadata)
- `metadata.google.internal`
- `metadata.azure.com`
- `100.100.100.200` (Alibaba metadata)
- Anything matching `10.*`, `192.168.*`, `172.16-31.*`, `127.*`, `0.*`, `169.254.*`, `fc00::/7`, `fe80::/10`, `::1`

The `vetEgressUrl()` function checks `https?` protocol, deny-list, private CIDR patterns, then allowlist suffix match. Returns `null` for allowed, a string reason otherwise.

## 3. Secret protection

`redactSecrets()` runs on every tool output before it reaches the model or the audit log.

It redacts:
1. **Exact env-var values** for: `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `SAMBANOVA_API_KEY`, `INDRAJALA_BACKEND_TOKEN`, `INDRAJALA_LOCAL_LLM_KEY`, `MONGODB_URI`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`
2. **Pattern-based tokens**: OpenAI/Anthropic `sk-…`, GitHub `ghp_/gho_/ghu_/ghs_/ghr_…`, AWS `AKIA…`, MongoDB connection strings with embedded creds, `Authorization: Bearer …` headers

Each match becomes `[REDACTED:env]` or `[REDACTED:token]`. **The function never mutates the input — always operates on a copy.**

## 4. Adding a new network tool — checklist

To stay future-proof, every new agentic tool that hits the network MUST:

- [ ] Call `safeFetch(url, opts)` — never raw `fetch()` directly
- [ ] Pass the user-controllable URL/host through `vetEgressUrl()` if doing anything before the fetch
- [ ] Wrap the result body with `clampToolOutput()` before returning to the agent
- [ ] Emit an `auditTool({ actor, tool, outcome, url, reason })` entry for both success and denial
- [ ] Declare the tool in `TOOL_SCHEMAS` with a precise `parameters` schema (zod-like or JSON-schema)
- [ ] Add the tool to the relevant agent's `allowed_tools` in `agents.ts` (typically `docs` + `general`)
- [ ] If the tool can write state, also register it in `MUTATING_TOOL_NAMES` so the approval gate fires
- [ ] Write a brief description that tells the model *when* to call it (this is what drives the LLM's routing)

## 5. Permission-mode gating

All mutating tools (`kubectl_apply`, `kubectl_delete`, `kubectl_scale`, `kubectl_exec`, `ssh_exec`) flow through `blockUnauthorizedMutation()`.

| Mode | Behaviour |
|---|---|
| `plan` | Force-coerce `dry_run: true` on every mutation. Refuse non-dry-run with an error. |
| `auto` (default) | Real mutations require an approval keyword in the operator's last message (`yes / go ahead / approve / apply / do it / proceed / …`). |
| `full_access` | Approval-keyword check bypassed. The SNE §0 constitutional invariants still apply server-side. |

## 6. Audit ledger

`auditTool()` keeps the last 500 tool invocations in memory (`AUDIT_LOG`). Retrieve via `getAuditLog()`.

Each entry: `{ ts, actor, tool, outcome: "ok" | "denied" | "error", url?, reason? }`.

This is **independent** from the LLM-side Tool Execution Ledger (which lives in the React agent's working memory). The security audit log captures the SecurityPolicy view; the agent ledger captures the model's view. Both exist on purpose.

## 7. Env-var hygiene

- `src/env.ts` is the only file that reads `process.env.*` for configuration. Other modules import the typed `env` object.
- Secret-bearing env vars are listed in `ENV_SECRET_KEYS` in `securityPolicy.ts`. Adding a new secret means adding it to that list so `redactSecrets()` will scrub it.
- `safeFetch()` strips `Authorization` / `Cookie` / `X-Api-Key` headers before any outbound request. Operator session tokens stay inside the BFF.

## 8. Why we did NOT vendor third-party agent frameworks

Pulling LangGraph / CrewAI / AutoGen / etc. into the repo would:

- Mix Python, Rust, Go runtimes → broader attack surface
- Inherit thousands of transitive deps with their own CVE histories
- Create license collision (mixed MIT/Apache/AGPL)
- Make security review impossible at our cadence
- Duplicate ~70 % of capability that already lives in `crates/agents/src/react.rs` + `ui/aether-server/src/orchestrator.ts`

Instead we identify the **specific capability gaps** vs. those frameworks and add them as small, vetted, in-tree modules. `web_search` and `web_fetch` are the first two; further additions (Pyodide code-exec, plan-graph viz, job scheduler) follow the same checklist.

## 9. Future capabilities pipeline (planned, not yet shipped)

| Capability | Inspiration | Status |
|---|---|---|
| Plan-graph visualisation | LangGraph | UI-only, no new attack surface |
| Pyodide code-exec | Claude Artifacts spec | Browser-sandboxed, server never executes |
| Job scheduler | CrewAI / AutoGen | SQLite-backed cron, fires existing ReAct loop |
| Browser automation (Playwright) | Suna / Meka | Optional, feature-flagged, network-isolated container |
| Vision / screenshot understanding | Anthropic-style multimodal | Pending model support — providers vary |

Every future addition lands through this checklist. No shortcuts.
