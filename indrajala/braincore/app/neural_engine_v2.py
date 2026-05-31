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
        Main entry point — fully autonomous reasoning with ALL modules engaged.
        Pipeline:
          0. MoE routing → decide which modules to invoke
          1. Affect detection → empathy-aware context
          2. Dreamer planning → anticipate best action sequence
          3. Titans LTM retrieval + multi-source memory recall
          4. SymAgent neurosymbolic search
          5. Self-RAG relevance filtering
          6. MoT / AGoT / LATS / Reflexion reasoning
          7. Self-Play debate refinement
          8. Swarm PSO optimization (optional)
          9. CritiCal + MetacognitiveGovernor validation
         10. Affect-adapted response + memory write
        """
        t0 = time.time()
        meta_log: List[str] = []

        # ── Step 0: MoE routing ──────────────────────────────────────────
        moe_decision = self.moe_router.route(query)
        active_modules = set(moe_decision.reasoning_modules)
        meta_log.append(f"[MoE] experts={moe_decision.experts} modules={list(active_modules)}")

        # ── Step 1: Affect detection ─────────────────────────────────────
        affect = self.affect_engine.observe(query) if self._cfg.enable_affect else None
        affect_label = affect.label if affect else "neutral"
        affect_sys   = self.affect_engine.empathy_system_prompt(affect) if affect else ""
        if affect and affect.intensity > 0.2:
            meta_log.append(f"[AFFECT] {affect_label} v={affect.valence:.2f} a={affect.arousal:.2f}")

        # ── Step 2: Dreamer world model planning ──────────────────────────
        dreamer_plan = ""
        if self._cfg.enable_dreamer:
            try:
                dreamer_plan = self.dreamer.plan(
                    horizon=self._cfg.dreamer_horizon,
                    n_rollouts=self._cfg.dreamer_rollouts,
                )
                meta_log.append(f"[DREAMER] best_action={dreamer_plan}")
            except Exception as _e:
                logger.debug("Dreamer planning failed: %s", _e)

        # ── Step 3: Memory retrieval (Titans + multi-source) ──────────────
        # Titans LTM — test-time neural memory
        titans_hits: List[Tuple[str, float]] = []
        if self._cfg.enable_titans:
            try:
                titans_hits = self.titans.retrieve(query, top_k=3)
                surprise    = self.titans.memorise(query)
                if titans_hits:
                    meta_log.append(f"[TITANS] {len(titans_hits)} LTM hits, surprise={surprise:.3f}")
            except Exception as _e:
                logger.debug("Titans failed: %s", _e)

        # Standard multi-source retrieval
        memory_hits, kg_facts = await self._retrieve_memory(query, meta_log)

        # ── Step 4: SymAgent neurosymbolic search ─────────────────────────
        sym_result = None
        if self._cfg.enable_symbolic_solver and "symbolic_solver" in active_modules:
            try:
                sym_result = await self.sym_agent.solve(query)
                if sym_result.answer:
                    kg_facts.append(f"[SYMBOLIC] {sym_result.derivation[:200]}")
                    meta_log.append(f"[SYM] conf={sym_result.confidence:.2f} new_triples={len(sym_result.new_triples)}")
            except Exception as _e:
                logger.debug("SymAgent failed: %s", _e)

        # ── Step 5: Self-RAG relevance filtering ──────────────────────────
        rag_passages = [
            {"id": h.get("source",""), "text": h.get("text",""), "source": h.get("source","")}
            for h in memory_hits
        ]
        if titans_hits:
            rag_passages.extend([
                {"id": f"titans_{i}", "text": txt, "source": "titans_ltm"}
                for i, (txt, _) in enumerate(titans_hits)
            ])
        self_rag_result = await self.self_rag.generate(query, rag_passages)
        if self_rag_result.corrective:
            meta_log.append("[SELFRAG] corrective fallback triggered")

        # ── Build enriched context ────────────────────────────────────────
        enriched = self._build_enriched_context(query, context + affect_sys, memory_hits, kg_facts)
        meta_log.append(f"[MEM] {len(memory_hits)} hits, {len(kg_facts)} KG facts, titans={len(titans_hits)}")

        # ── Step 6: Reasoning (MoE-guided module selection) ───────────────
        mode = self._cfg.reasoning_mode
        thought_graph:  Optional[ThoughtGraph] = None
        lats_result:    Optional[LATSResult]   = None
        reflexion_traj: Optional[Trajectory]   = None
        raw_answer      = ""

        if "matrix_of_thought" in active_modules and self._cfg.enable_matrix_of_thought:
            try:
                mot_result = await self.mot.reason(query, base_context=enriched[:600])
                raw_answer = mot_result.synthesis
                mode       = "matrix_of_thought"
                meta_log.append(f"[MoT] rows={len(mot_result.sub_questions)} latency={mot_result.latency_ms:.0f}ms")
            except Exception as _e:
                logger.debug("MoT failed: %s", _e)

        if not raw_answer and mode == "lats" and self._llm:
            lats = LATSPlanner(llm=self._llm, tools=self._tools,
                               budget=self._cfg.lats_budget)
            lats_result = await lats.search(enriched)
            raw_answer  = "\n".join(lats_result.best_action_sequence)
            meta_log.append(f"[LATS] {lats_result.iterations} iter, value={lats_result.best_value}")

        elif not raw_answer and mode == "reflexion" and self._llm:
            success, reflexion_traj = await self.reflexion.run(enriched)
            raw_answer = reflexion_traj.steps[-1].observation if reflexion_traj.steps else ""
            meta_log.append(f"[REFL] success={success}, trials={reflexion_traj.trial+1}")

        elif not raw_answer:
            raw_answer, thought_graph = await self.agot.reason(enriched)
            best = thought_graph.best_terminal() if thought_graph else None
            if best:
                raw_answer = best.content
            mode = "agot"
            if thought_graph:
                meta_log.append(f"[AGoT] {len(thought_graph.all_thoughts())} thoughts")

        # Fallback to Self-RAG answer if reasoning produced nothing
        if not raw_answer and self_rag_result.answer:
            raw_answer = self_rag_result.answer
            mode       = "self_rag"

        if not raw_answer:
            raw_answer = await self._llm_call(enriched)
            mode = "direct"

        if not raw_answer:
            raw_answer = "I was unable to generate a response for this query."

        # ── Step 7: Self-Play adversarial debate refinement ────────────────
        reflection_text = ""
        if self._cfg.enable_self_play and "self_play" in active_modules:
            try:
                debate_result = await self.self_play.debate(query, initial_answer=raw_answer)
                if debate_result.quality_delta > 0.05:
                    raw_answer      = debate_result.best_revision
                    reflection_text = debate_result.rounds[-1].critique if debate_result.rounds else ""
                    meta_log.append(f"[SELFPLAY] Δquality={debate_result.quality_delta:.3f}")
            except Exception as _e:
                logger.debug("SelfPlay failed: %s", _e)

        # ── Step 8: Swarm optimization (optional, expensive) ──────────────
        if self._cfg.enable_swarm:
            try:
                swarm_result = await self.swarm.optimize(query, seed_answers=[raw_answer])
                if swarm_result.best_fitness > 0.6:
                    raw_answer = swarm_result.best_answer
                    meta_log.append(f"[SWARM] fitness={swarm_result.best_fitness:.3f}")
            except Exception as _e:
                logger.debug("Swarm failed: %s", _e)

        # ── Step 9: CritiCal + Governor metacognition ─────────────────────
        confidence    = 0.7
        regenerated   = False
        constitution_flags: List[str] = []

        if self._cfg.enable_critic and self._llm:
            try:
                cr = await self.critic.evaluate(query, raw_answer)
                raw_answer  = cr.final_answer
                confidence  = cr.calibrated_conf
                regenerated = cr.regenerated
                meta_log.append(f"[CRITIC] conf={cr.calibrated_conf:.2f} regen={cr.regenerated}")
            except Exception as _e:
                logger.debug("Critic failed: %s", _e)

        if self._cfg.enable_governor and self._llm:
            try:
                gr = await self.governor.run(query, context=enriched[:500])
                if gr.constitution_flags:
                    raw_answer         = gr.final_answer
                    constitution_flags = gr.constitution_flags
                elif gr.confidence > confidence:
                    raw_answer = gr.final_answer
                    confidence = gr.confidence
                meta_log.extend([f"[GOV] {l}" for l in gr.meta_log[-3:]])
            except Exception as _e:
                logger.debug("Governor failed: %s", _e)

        # ── Step 10: Affect-adapted response ──────────────────────────────
        if affect and affect.intensity > 0.15:
            raw_answer = self.affect_engine.adapt_tone(raw_answer, affect)

        # Update Dreamer with reward signal
        if self._cfg.enable_dreamer:
            try:
                reward = DreamerWorldModel.quality_reward(raw_answer, query)
                self.dreamer.update(raw_answer, 0, reward)
            except Exception:
                pass

        # Step: Write successful answer to memory + Titans
        await self._write_memory(query, raw_answer, confidence)
        if self._cfg.enable_titans and confidence >= 0.6:
            try:
                self.titans.memorise(f"Q: {query}\nA: {raw_answer[:300]}")
            except Exception:
                pass

        # Collect sources
        sources = list({
            h.get("source", "") for h in memory_hits if h.get("source")
        })[:6]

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
            sources=sources,
            strategy=mode,
            reflection=reflection_text,
            moe_experts=moe_decision.experts,
            affect_label=affect_label,
            dreamer_plan=dreamer_plan,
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

        # Also memorise into Titans LTM (surprise-driven)
        try:
            surprise = self.titans.memorise(text[:600])
        except Exception:
            surprise = 0.0

        return {"hipporag_id": pid, "source": source, "titans_surprise": round(surprise, 4)}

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
            # Memory tier
            "hipporag":      self.hipporag.stats(),
            "raptor":        self.raptor.stats(),
            "memcube":       self.memcube.stats(),
            "tkg":           self.tkg.stats(),
            "cosine_bank":   self.cosine_bank.stats(),
            "titans_ltm":    self.titans.stats(),
            # Reasoning
            "reflexion_memory": self.reflexion_memory.stats(),
            "moe_router":    self.moe_router.stats(),
            # Metacognition
            "calibration":   self.critic.calibration_stats(),
            "affect":        self.affect_engine.stats(),
            # World model
            "dreamer":       self.dreamer.stats(),
            # Continual learning
            "ewc":           self.ewc.stats(),
            "progressive":   self.prog_net.stats(),
            # Config flags
            "modules_enabled": {
                "titans":         self._cfg.enable_titans,
                "moe_router":     self._cfg.enable_moe_router,
                "self_play":      self._cfg.enable_self_play,
                "matrix_of_thought": self._cfg.enable_matrix_of_thought,
                "symbolic_solver": self._cfg.enable_symbolic_solver,
                "swarm":          self._cfg.enable_swarm,
                "dreamer":        self._cfg.enable_dreamer,
                "affect":         self._cfg.enable_affect,
            },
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
