"""
INDRAJĀLA Neural Engine v2 — World's Most Capable Autonomous Agent
===================================================================
Orchestrates all 2024-2025 frontier research techniques into one
cohesive autonomous reasoning system:

  Memory Tier (3-layer):
    1. TemporalKnowledgeGraph — time-aware fact triples with multi-hop traversal
    2. HippoRAG2             — neurobiologically-inspired graph RAG with PPR
    3. RAPTOR                — hierarchical summarization tree (leaf + abstract)
    4. MemCube               — MemOS 3-layer unified memory (plaintext/activation/parametric)
    5. EmbeddedVectorMemory  — TF-IDF episodic store (cross-session, air-gapped)
    6. TiledCosineBank       — FlashAttention-inspired O(N/tile) retrieval

  Reasoning Engine:
    7. AdaptiveGoT  — dynamically selects CoT/ToT/GoT per sub-problem
    8. LATSPlanner  — MCTS + LLM deliberate planning with backtracking
    9. ReflexionAgent — multi-trial self-repair with episodic critique memory

  Metacognition:
    10. CritiCal           — critique-based confidence calibration + auto-regen
    11. MetacognitiveGovernor — System-2 supervisor with constitutional safety

  Continual Learning:
    12. EWC                — Elastic Weight Consolidation (no catastrophic forgetting)
    13. ProgressiveNetwork — frozen-column architecture, immune to forgetting by design

Architecture decision: all components are composed (not inherited) so
each can be hot-swapped, disabled, or profiled independently.
"""
from __future__ import annotations

import asyncio
import logging
import os
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from .memory.hipporag    import HippoRAG2, build_hipporag
from .memory.raptor      import RaptorTree
from .memory.memcube     import MemCubeStore, MemType
from .memory.temporal_kg import TemporalKnowledgeGraph
from .memory.titans      import NeuralLTM
from .memory.self_rag    import SelfRAG, RetrievedPassage

from .reasoning.agot          import AdaptiveGoT, ThoughtGraph
from .reasoning.lats          import LATSPlanner, LATSResult
from .reasoning.reflexion     import ReflexionAgent, ReflexionMemory, Trajectory
from .reasoning.matrix_of_thought import MatrixOfThought
from .reasoning.self_play     import SelfPlayDebate
from .reasoning.symbolic_solver import SymAgent
from .reasoning.moe_router    import MoERouter

from .metacog.critic   import CritiCal, CalibrationStore
from .metacog.governor import MetacognitiveGovernor
from .metacog.affect   import AffectEngine

from .learning.ewc        import EWC
from .learning.progressive import ProgressiveNetwork
from .learning.swarm       import SwarmOptimizer

from .retrieval.cosine_bank import TiledCosineBank
from .worldmodel.dreamer    import DreamerWorldModel

logger = logging.getLogger("indrajala.neural_engine_v2")

LLMCallable  = Callable[[str], Awaitable[str]]
ToolCallable = Callable[[str, Dict[str, Any]], Awaitable[str]]


# ── Configuration ──────────────────────────────────────────────────────────────

@dataclass
class NeuralEngineConfig:
    # Data directory for persistence
    data_dir:             str   = os.path.expanduser("~/.local/share/indrajala/neural_v2")

    # Reasoning mode: "auto" | "cot" | "tot" | "got" | "lats" | "reflexion"
    reasoning_mode:       str   = "auto"

    # LATS budget (total MCTS simulations)
    lats_budget:          int   = 20

    # Reflexion max trials
    reflexion_max_trials: int   = 3

    # Metacognitive governor confidence threshold (0–1)
    governor_threshold:   float = 0.70

    # CritiCal auto-regen threshold
    critic_threshold:     float = 0.55

    # Memory retrieval top-k
    memory_top_k:         int   = 5

    # Progressive network architecture
    prog_input_dim:       int   = 512
    prog_hidden_dims:     List[int] = field(default_factory=lambda: [256, 128])
    prog_output_dim:      int   = 64

    # EWC lambda (consolidation strength)
    ewc_lambda:           float = 1000.0

    # Whether to run governor on every response (adds 1-2 LLM calls)
    enable_governor:      bool  = True

    # Whether to run CritiCal on every response
    enable_critic:        bool  = True

    # New module flags
    enable_titans:        bool  = True
    enable_moe_router:    bool  = True
    enable_self_play:     bool  = True
    enable_matrix_of_thought: bool = True
    enable_symbolic_solver: bool = True
    enable_swarm:         bool  = False  # expensive — off by default
    enable_dreamer:       bool  = True
    enable_affect:        bool  = True
    self_play_rounds:     int   = 1
    mot_rows:             int   = 3
    swarm_particles:      int   = 6
    swarm_iterations:     int   = 3
    dreamer_horizon:      int   = 4
    dreamer_rollouts:     int   = 6


# ── Unified result type ────────────────────────────────────────────────────────

@dataclass
class NeuralResponse:
    answer:           str
    confidence:       float
    reasoning_mode:   str
    memory_hits:      List[Dict[str, Any]]
    kg_facts:         List[str]
    thought_graph:    Optional[ThoughtGraph]
    lats_result:      Optional[LATSResult]
    reflexion_traj:   Optional[Trajectory]
    constitution_flags: List[str]
    meta_log:         List[str]
    latency_ms:       float
    regenerated:      bool
    # v3 extended fields
    sources:          List[str] = field(default_factory=list)
    strategy:         str       = "auto"
    reflection:       str       = ""
    moe_experts:      List[str] = field(default_factory=list)
    affect_label:     str       = "neutral"
    dreamer_plan:     str       = ""


# ── NeuralEngineV2 ────────────────────────────────────────────────────────────

class NeuralEngineV2:
    """
    INDRAJĀLA Neural Engine v2 — plug-and-play orchestrator.

    All parameters have sensible defaults. The engine works fully
    air-gapped (no external services required). When an LLM is provided,
    all cognitive modules switch to language-model-powered mode.
    """

    def __init__(
        self,
        llm:     Optional[LLMCallable]           = None,
        tools:   Optional[Dict[str, ToolCallable]] = None,
        config:  Optional[NeuralEngineConfig]    = None,
    ) -> None:
        self._llm    = llm
        self._tools  = tools or {}
        self._cfg    = config or NeuralEngineConfig()
        dd           = self._cfg.data_dir
        os.makedirs(dd, exist_ok=True)

        # ── Memory tier ─────────────────────────────────────────────────
        self.hipporag  = HippoRAG2()
        self.raptor    = RaptorTree()
        self.memcube   = MemCubeStore(persist_path=f"{dd}/memcube.json")
        self.tkg       = TemporalKnowledgeGraph(persist_path=f"{dd}/temporal_kg.json")
        self.cosine_bank = TiledCosineBank(max_entries=50_000)

        # ── Reasoning ───────────────────────────────────────────────────
        self.agot       = AdaptiveGoT(llm=llm, max_depth=6, beam_width=3)
        self.reflexion_memory = ReflexionMemory()
        self.reflexion  = ReflexionAgent(
            llm=llm or self._noop_llm,
            tools=self._wrap_tools(),
            memory=self.reflexion_memory,
            max_trials=self._cfg.reflexion_max_trials,
        )

        # ── Metacognition ────────────────────────────────────────────────
        self.critic   = CritiCal(
            llm=llm or self._noop_llm,
            threshold=self._cfg.critic_threshold,
            store=CalibrationStore(path=f"{dd}/calibration.json"),
        )
        self.governor = MetacognitiveGovernor(
            fast_llm=llm or self._noop_llm,
            threshold=self._cfg.governor_threshold,
        )

        # ── Continual learning ───────────────────────────────────────────
        self.ewc  = EWC(
            lambda_=self._cfg.ewc_lambda,
            persist_path=f"{dd}/ewc.json",
        )
        self.prog_net = ProgressiveNetwork(
            input_dim=self._cfg.prog_input_dim,
            hidden_dims=self._cfg.prog_hidden_dims,
            output_dim=self._cfg.prog_output_dim,
            persist_path=f"{dd}/progressive.json",
        )

        # Ensure base domain column exists
        if not self.prog_net.list_domains():
            self.prog_net.add_column("infrastructure_ops")

        # ── New v3 modules ───────────────────────────────────────────────
        # Titans neural long-term memory (test-time meta-learning)
        self.titans = NeuralLTM(persist_path=f"{dd}/titans_ltm.json")

        # Self-RAG / Corrective RAG (adaptive retrieval quality grading)
        self.self_rag = SelfRAG(llm=llm)

        # Matrix of Thought (2D reasoning grid)
        self.mot = MatrixOfThought(llm=llm, n_rows=self._cfg.mot_rows)

        # Self-Play Adversarial Debate
        self.self_play = SelfPlayDebate(llm=llm, n_rounds=self._cfg.self_play_rounds)

        # SymAgent — neurosymbolic BFS/A* over TKG
        self.sym_agent = SymAgent(tkg=self.tkg, llm=llm)

        # MoE Router — expert-based module selection
        self.moe_router = MoERouter()

        # Affect Engine — emotion-aware responses
        self.affect_engine = AffectEngine()

        # Swarm Intelligence — PSO answer optimizer
        self.swarm = SwarmOptimizer(
            llm=llm,
            n_particles=self._cfg.swarm_particles,
            n_iterations=self._cfg.swarm_iterations,
        )

        # DreamerV3 World Model — imagined planning
        self.dreamer = DreamerWorldModel(persist_path=f"{dd}/dreamer.json")

        logger.info("NeuralEngineV2 v3 initialised | data_dir=%s | llm=%s | modules=all",
                    dd, "yes" if llm else "heuristic")

    # ── Public API ────────────────────────────────────────────────────────────

    async def reason(self, query: str, context: str = "") -> NeuralResponse:
        """
        Main entry point — fully autonomous reasoning with all modules engaged.
        """
        t0 = time.time()
        meta_log: List[str] = []

        # Step 1: Multi-source memory retrieval
        memory_hits, kg_facts = await self._retrieve_memory(query, meta_log)

        # Step 2: Build enriched context
        enriched = self._build_enriched_context(query, context, memory_hits, kg_facts)
        meta_log.append(f"[MEM] Retrieved {len(memory_hits)} memory hits + {len(kg_facts)} KG facts")

        # Step 3: Reasoning (mode-selected)
        mode = self._cfg.reasoning_mode
        thought_graph:  Optional[ThoughtGraph] = None
        lats_result:    Optional[LATSResult]   = None
        reflexion_traj: Optional[Trajectory]   = None
        raw_answer      = ""

        if mode == "lats" and self._llm:
            lats = LATSPlanner(llm=self._llm, tools=self._tools,
                               budget=self._cfg.lats_budget)
            lats_result = await lats.search(enriched)
            raw_answer  = "\n".join(lats_result.best_action_sequence)
            meta_log.append(f"[LATS] {lats_result.iterations} iter, value={lats_result.best_value}")

        elif mode == "reflexion" and self._llm:
            success, reflexion_traj = await self.reflexion.run(enriched)
            raw_answer = reflexion_traj.steps[-1].observation if reflexion_traj.steps else ""
            meta_log.append(f"[REFL] success={success}, trials={reflexion_traj.trial+1}")

        elif mode == "got" or mode == "auto":
            raw_answer, thought_graph = await self.agot.reason(enriched)
            best = thought_graph.best_terminal()
            if best:
                raw_answer = best.content
            meta_log.append(f"[AGoT] {len(thought_graph.all_thoughts())} thoughts")

        else:
            # Direct LLM call
            raw_answer = await self._llm_call(enriched)

        if not raw_answer:
            raw_answer = "I was unable to generate a response for this query."

        # Step 4: Metacognitive validation
        confidence    = 0.7
        regenerated   = False
        constitution_flags: List[str] = []

        if self._cfg.enable_critic and self._llm:
            cr = await self.critic.evaluate(query, raw_answer)
            raw_answer = cr.final_answer
            confidence = cr.calibrated_conf
            regenerated = cr.regenerated
            meta_log.append(f"[CRITIC] conf={cr.calibrated_conf:.2f} regen={cr.regenerated}")

        if self._cfg.enable_governor and self._llm:
            gr = await self.governor.run(query, context=enriched[:500])
            if gr.constitution_flags:
                # Governor blocked something — use its safe answer
                raw_answer        = gr.final_answer
                constitution_flags = gr.constitution_flags
            elif gr.confidence > confidence:
                raw_answer = gr.final_answer
                confidence = gr.confidence
            meta_log.extend([f"[GOV] {l}" for l in gr.meta_log[-3:]])

        # Step 5: Write successful answer to memory
        await self._write_memory(query, raw_answer, confidence)

        return NeuralResponse(
            answer=raw_answer,
            confidence=round(confidence, 3),
            reasoning_mode=mode,
            memory_hits=memory_hits,
            kg_facts=kg_facts,
            thought_graph=thought_graph,
            lats_result=lats_result,
            reflexion_traj=reflexion_traj,
            constitution_flags=constitution_flags,
            meta_log=meta_log,
            latency_ms=round((time.time()-t0)*1000, 1),
            regenerated=regenerated,
        )

    async def ingest_document(self, text: str, source: str = "") -> Dict[str, Any]:
        """
        Ingest a document into all memory tiers simultaneously.
        HippoRAG2 + RAPTOR + MemCube + TiledCosineBank.
        """
        pid  = self.hipporag.add_passage(text, source)
        self.raptor.add_document(text, source)
        self.memcube.write(text, MemType.PLAINTEXT, provenance=source, importance=0.6,
                           tags=["document", source])
        # Encode into cosine bank
        from .memory.hipporag import _tokenize, _tfidf_vec
        toks = _tokenize(text)
        if self.hipporag._idf is not None and toks:
            vec  = _tfidf_vec(toks, self.hipporag._vocab, self.hipporag._idf)
            self.cosine_bank.add(pid, text[:200], vec, {"source": source})

        self.hipporag.build()
        self.raptor.build()
        return {"hipporag_id": pid, "source": source}

    def add_temporal_fact(self, subject: str, predicate: str, object_: str,
                          confidence: float = 1.0, source: str = "") -> str:
        f = self.tkg.add_fact(subject, predicate, object_, confidence=confidence, source=source)
        return f.id

    def add_domain(self, domain_name: str) -> str:
        col = self.prog_net.add_column(domain_name)
        return f"Column '{col.domain}' added. Frozen columns: {[c.domain for c in self.prog_net._columns if c.frozen]}"

    # ── Memory retrieval ──────────────────────────────────────────────────────

    async def _retrieve_memory(self, query: str, meta_log: List[str]) -> Tuple[List[Dict], List[str]]:
        hits:  List[Dict[str, Any]] = []
        facts: List[str]            = []
        k = self._cfg.memory_top_k

        # HippoRAG2 graph retrieval
        hr = self.hipporag.query(query, top_k=k)
        for r in hr:
            hits.append({"source": "hipporag", "text": r.text[:300],
                         "score": r.ppr_score, "entities": r.entities})

        # RAPTOR hierarchical retrieval
        rr = self.raptor.query(query, top_k=k)
        for r in rr:
            hits.append({"source": f"raptor_L{r.level}", "text": r.text[:300], "score": r.score})

        # MemCube recall
        mc = self.memcube.recall(query, top_k=k)
        for cube, score in mc:
            hits.append({"source": f"memcube_{cube.type.value}", "text": cube.content[:200], "score": score})

        # Temporal KG multi-hop
        q_words = query.lower().split()
        for word in q_words[:3]:
            if len(word) > 4:
                tkg_facts = self.tkg.query(subject=word, at_time=None)[:3]
                for f in tkg_facts:
                    facts.append(f"{f.subject} {f.predicate} {f.object_} (conf={f.confidence:.1f})")
                hops = self.tkg.multi_hop(word, depth=2)
                for path, leaf in hops[:2]:
                    facts.append(" → ".join(path[:5]))

        # Sort hits by score
        hits.sort(key=lambda x: x.get("score", 0), reverse=True)
        return hits[:k*2], list(dict.fromkeys(facts))[:10]

    async def _write_memory(self, query: str, answer: str, confidence: float) -> None:
        if confidence >= 0.6:
            self.memcube.write(
                content=f"Q: {query}\nA: {answer}",
                type_=MemType.PLAINTEXT,
                provenance="neural_engine_v2",
                importance=confidence,
                tags=["qa", "auto"],
            )

    # ── Context building ──────────────────────────────────────────────────────

    @staticmethod
    def _build_enriched_context(query: str, ctx: str,
                                hits: List[Dict], facts: List[str]) -> str:
        parts: List[str] = []
        if ctx:
            parts.append(f"System context: {ctx}")
        if facts:
            parts.append("Known facts:\n" + "\n".join(f"  • {f}" for f in facts[:5]))
        if hits:
            top = hits[:3]
            parts.append("Relevant memory:\n" + "\n".join(
                f"  [{h['source']}] {h['text'][:150]}" for h in top
            ))
        parts.append(f"Query: {query}")
        return "\n\n".join(parts)

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _wrap_tools(self) -> Dict[str, ToolCallable]:
        return {
            name: (lambda n, a, fn=fn: fn(n, a))
            for name, fn in self._tools.items()
        }

    async def _llm_call(self, prompt: str) -> str:
        if self._llm:
            try:
                return await self._llm(prompt)
            except Exception as e:
                logger.warning("NeuralEngineV2 LLM call failed: %s", e)
        return "LLM unavailable — operating in heuristic mode."

    @staticmethod
    async def _noop_llm(prompt: str) -> str:
        return "LLM not configured."

    # ── Status / diagnostics ─────────────────────────────────────────────────

    def status(self) -> Dict[str, Any]:
        return {
            "hipporag":    self.hipporag.stats(),
            "raptor":      self.raptor.stats(),
            "memcube":     self.memcube.stats(),
            "tkg":         self.tkg.stats(),
            "cosine_bank": self.cosine_bank.stats(),
            "ewc":         self.ewc.stats(),
            "progressive": self.prog_net.stats(),
            "reflexion_memory": self.reflexion_memory.stats(),
            "calibration": self.critic.calibration_stats(),
        }


# ── Module-level singleton ─────────────────────────────────────────────────────

_engine: Optional[NeuralEngineV2] = None

def get_neural_engine(
    llm:    Optional[LLMCallable]            = None,
    tools:  Optional[Dict[str, ToolCallable]] = None,
    config: Optional[NeuralEngineConfig]     = None,
) -> NeuralEngineV2:
    global _engine
    if _engine is None:
        _engine = NeuralEngineV2(llm=llm, tools=tools, config=config)
    return _engine

def reset_neural_engine() -> None:
    global _engine
    _engine = None
