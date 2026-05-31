# INDRAJĀLA Agent — Roadmap to Market-Leading

Honest engineering plan for making the autonomous agent competitive.
Written 2026-05-20.

## The strategy in one line

The `/home/vistripa/github-llm` repos are a **reference library, not a
dependency**. We port their best patterns natively, in-tree and reviewed.
We do **not** bulk-import 1.1 GB of mixed Python/Rust/TS frameworks —
that would add thousands of transitive CVEs, license collisions
(Apache/MIT/AGPL), and make the product slower and more fragile, not
better. `agent_engine.py` already reimplements pydantic-ai, LangGraph,
IronClaw, AutoGen and Cascade patterns natively. That is the right call.

## What decides whether the product beats the market

| Lever | Owner | Status |
|---|---|---|
| **Reliability** — doesn't hang, doesn't crash, runs terminate | Eng | ✅ DONE this session |
| **Capability** — real ReAct loop, typed tools, memory, panel | Eng | ✅ DONE this session |
| **Learning** — agent improves across runs | Eng | ✅ DONE (episodic write-back) |
| **Intelligence** — the model behind the agent | **Operator** | ⚠️ needs 1 API key |
| **Tool breadth** — how many real actions the agent can take | Eng | ✅ DONE |
| **UX** — Oracle live trail, login | Eng | ✅ DONE this session |

## ✅ Shipped this session

### Reliability (the product was unusable before)
1. `local_llama_chat` wrapped in `asyncio.to_thread` — llama.cpp inference
   no longer freezes the whole event loop.
2. `MAX_PLAN_STEPS` / `MAX_TOTAL_STEPS` / `MAX_STEP_ITERS` caps — runs are
   guaranteed to terminate (the Cascade critic could grow plans forever).
3. `subprocess.run` off-loaded; `FileNotFoundError` handled.
4. Red Hat KCS / K8s docs circuit breaker — no more 404 WARNING spam.
5. TTS init failure downgraded ERROR → WARNING.
6. `allow_live` threaded so authorized runs skip needless HITL.
7. SSE generator rewritten cursor-based — no more duplicate events.

### Capability (patterns ported from the github-llm repos)
1. **Real in-step ReAct loop** (langgraph / pydantic-ai) — Operator
   iterates tools within a step until the goal is met.
2. **Typed tool-arg validation** (pydantic-ai) — malformed LLM tool calls
   are rejected with a model-readable error to retry, not crashed.
3. **Cross-run episodic memory** (mente) — planner recalls past
   resolutions; successful runs are written back to the vector store.
4. **Specialist panel** (AutoGen) — infra/security/cost debate seeds the
   planner for complex objectives.

### Intelligence routing
- `best_agent_provider()` — the agent now routes to the strongest cloud
  model that has an API key, instead of always defaulting to the 2 B
  local model.

## ⚠️ The #1 action only the operator can take

The local model is `gemma-2-2b` — 2 billion parameters, on CPU. **No
agent framework can make a 2 B model beat a competitor running GPT-4-class
models.** The model is the ceiling.

Set **one** of these in the environment / `.env` and restart:

```
CEREBRAS_API_KEY=...     # gpt-oss-120b   — recommended, very fast
SAMBANOVA_API_KEY=...    # Llama-3.3-70B
OPENAI_API_KEY=...       # gpt-4.1-mini
GROQ_API_KEY=...         # llama-3.1-8b   — fastest, smallest
```

`best_agent_provider()` picks it up automatically — no code change. This
single step is the largest capability jump available.

## ✅ Tool breadth — DONE

The agent went from 4 tools to 8. Four read-only / generate-only tools
added (no HITL needed), verified used by the agent in a live run:

- `cluster_health` — node DiskPressure/MemoryPressure + non-healthy pods
- `describe_events` — recent Warning events for a namespace
- `analyze_logs` — pod logs, `previous=true` for post-crash capture
- `generate_manifest` — SNE-compliant Deployment/Service/Pod/ConfigMap YAML

Plus normalization aliases so common model name variants
(`cluster_health_check`, `get_events`, `make_manifest`, …) resolve correctly.

## ✅ Completed engineering increments

1. **Streaming token output** — synthesis report streams live tokens into the Oracle
   trail via `session.new_event_queue` (local LLM: real token stream via thread+queue;
   cloud fallback: chunked replay at 15ms intervals). Frontend `type:"token"` events
   show the report being written in real time. Done 2026-05-31.
2. **Parallel tool execution** — `exec_prompt` now allows `parallel_tools:[...]` array.
   When the model emits 2+ independent read-only tools, they run concurrently via
   `asyncio.gather(_run_tool(...) for each)`. Combined result fed to reflection. Done 2026-05-31.
3. **Self-eval scoring** — reflection prompt now elicits `quality_score: 0-100`.
   Scores < 55 automatically schedule a corrective retry. Score logged in
   `session.quality_scores` for session-level reporting. Done 2026-05-31.
4. **Browser tool** (browser-use pattern) — feature-flagged, sandboxed
   container. (Deliberately deferred — large, own focused effort.)

Every item lands natively, in-tree, reviewed — same discipline as above.
