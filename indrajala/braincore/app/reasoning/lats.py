"""
LATS — Language Agent Tree Search (MCTS + LLM)
===============================================
arxiv 2310.04406 — implemented natively in INDRAJĀLA BrainCore.

Combines Monte Carlo Tree Search with an LLM acting as both:
  1. Action generator  (proposes candidate next steps)
  2. Value function    (evaluates trajectory quality 0.0–1.0)
  3. Reflection engine (explains failures → stored in episodic memory)

UCT formula used for node selection:
  UCT(s, a) = Q(s,a)/N(s,a)  +  c * sqrt(ln N(s) / N(s,a))

Advantages over greedy ReAct:
  • Backtracks when a path looks poor — avoids wasted tool calls
  • Explores multiple strategies in parallel (budget-controlled)
  • LLM-evaluated trajectories bias search toward high-quality plans
"""
from __future__ import annotations

import asyncio
import logging
import math
import re
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.lats")

LLMCallable = Callable[[str], Awaitable[str]]


@dataclass
class MCTSNode:
    id:          str
    state:       str                # current reasoning state / partial plan
    action:      str                # the action that led here
    depth:       int
    parent_id:   Optional[str]      = None
    children:    List[str]          = field(default_factory=list)
    visits:      int                = 0
    value_sum:   float              = 0.0
    terminal:    bool               = False
    reflection:  Optional[str]      = None  # Reflexion-style self-critique

    @property
    def q_value(self) -> float:
        return self.value_sum / max(self.visits, 1)

    def uct(self, parent_visits: int, c: float = 1.41) -> float:
        if self.visits == 0:
            return float("inf")
        return self.q_value + c * math.sqrt(math.log(max(parent_visits, 1)) / self.visits)


@dataclass
class LATSResult:
    best_action_sequence: List[str]
    best_value:           float
    total_nodes_explored: int
    iterations:           int
    reflections:          List[str]
    elapsed_ms:           float


class LATSPlanner:
    """
    Language Agent Tree Search.

    llm:          async callable (prompt) → str
    tools:        optional dict of tool_name → async callable
    budget:       total MCTS simulations / expansions
    max_depth:    max plan depth
    beam_k:       candidate actions generated per expansion
    c:            UCT exploration constant (higher = more exploration)
    """

    def __init__(
        self,
        llm:        LLMCallable,
        tools:      Optional[Dict[str, Callable]] = None,
        budget:     int   = 30,
        max_depth:  int   = 8,
        beam_k:     int   = 3,
        c:          float = 1.41,
    ) -> None:
        self._llm       = llm
        self._tools     = tools or {}
        self._budget    = budget
        self._max_depth = max_depth
        self._beam_k    = beam_k
        self._c         = c

        self._nodes:     Dict[str, MCTSNode] = {}
        self._reflections: List[str]         = []
        self._counter    = 0

    def _new_node(self, state: str, action: str = "", depth: int = 0,
                  parent_id: Optional[str] = None, terminal: bool = False) -> MCTSNode:
        nid  = f"n{self._counter}_{int(time.time()*1000)%10000}"
        self._counter += 1
        node = MCTSNode(id=nid, state=state, action=action, depth=depth,
                        parent_id=parent_id, terminal=terminal)
        self._nodes[nid] = node
        return node

    # ── Selection (UCT) ───────────────────────────────────────────────────────

    def _select(self, node: MCTSNode) -> MCTSNode:
        while node.children and not node.terminal:
            best     = None
            best_uct = float("-inf")
            for cid in node.children:
                child = self._nodes[cid]
                uct   = child.uct(node.visits, self._c)
                if uct > best_uct:
                    best_uct = uct
                    best     = child
            if best is None or best.visits == 0:
                return best or node
            node = best
        return node

    # ── Expansion ─────────────────────────────────────────────────────────────

    async def _expand(self, node: MCTSNode, goal: str) -> List[MCTSNode]:
        if node.depth >= self._max_depth:
            return []

        path = self._path_states(node)
        prompt = (
            f"Goal: {goal}\n\n"
            f"Plan so far:\n{chr(10).join(f'  Step {i+1}: {s}' for i,s in enumerate(path))}\n\n"
            f"Generate {self._beam_k} distinct next actions (numbered list). "
            "Each action should be a concrete, executable step."
        )
        raw      = await self._llm_call(prompt)
        actions  = self._parse_numbered(raw, self._beam_k)

        children = []
        for action in actions:
            # Execute action if a tool matches
            result = await self._try_execute(action)
            new_state = f"{node.state}\n→ {action}\nResult: {result}" if result else f"{node.state}\n→ {action}"
            is_done   = self._looks_terminal(action, result or "")
            child     = self._new_node(state=new_state, action=action,
                                       depth=node.depth + 1, parent_id=node.id,
                                       terminal=is_done)
            node.children.append(child.id)
            children.append(child)
        return children

    # ── Simulation (LLM value estimation) ─────────────────────────────────────

    async def _simulate(self, node: MCTSNode, goal: str) -> float:
        if node.terminal:
            return await self._evaluate(node, goal)
        # Rollout: unroll greedily up to 3 more steps and evaluate
        state = node.state
        for _ in range(3):
            prompt = f"Goal: {goal}\nCurrent state:\n{state}\nNext best action in one sentence:"
            next_action = await self._llm_call(prompt)
            state = f"{state}\n→ {next_action}"
            if self._looks_terminal(next_action, ""):
                break
        return await self._evaluate_text(goal, state)

    async def _evaluate(self, node: MCTSNode, goal: str) -> float:
        return await self._evaluate_text(goal, node.state)

    async def _evaluate_text(self, goal: str, trajectory: str) -> float:
        prompt = (
            f"Goal: {goal}\n\nTrajectory:\n{trajectory}\n\n"
            "On a scale 0.0–1.0, how well does this trajectory achieve the goal? "
            "Reply with a single decimal number."
        )
        raw = await self._llm_call(prompt)
        try:
            return max(0.0, min(1.0, float(re.search(r"[\d.]+", raw).group())))  # type: ignore[union-attr]
        except Exception:
            return 0.4

    # ── Backpropagation ───────────────────────────────────────────────────────

    def _backprop(self, node: MCTSNode, value: float) -> None:
        cur: Optional[MCTSNode] = node
        while cur is not None:
            cur.visits     += 1
            cur.value_sum  += value
            cur = self._nodes.get(cur.parent_id or "") if cur.parent_id else None  # type: ignore[arg-type]

    # ── Reflexion (failure analysis) ──────────────────────────────────────────

    async def _reflect(self, node: MCTSNode, goal: str, value: float) -> None:
        if value >= 0.6:
            return  # No reflection needed for good trajectories
        prompt = (
            f"Goal: {goal}\n\nFailed trajectory:\n{node.state}\n\n"
            "Explain in 1–2 sentences what went wrong and how to avoid it next time."
        )
        reflection = await self._llm_call(prompt)
        node.reflection = reflection
        self._reflections.append(reflection)
        logger.debug("Reflexion recorded: %s", reflection[:100])

    # ── Main search ───────────────────────────────────────────────────────────

    async def search(self, goal: str) -> LATSResult:
        """Run LATS search for the given goal. Returns best action sequence."""
        t0   = time.time()
        root = self._new_node(state=f"Initial state for: {goal}")

        for iteration in range(self._budget):
            # Selection
            node = self._select(root)

            # Expansion
            children = await self._expand(node, goal)

            # Simulation + backprop for each child
            for child in children:
                value = await self._simulate(child, goal)
                self._backprop(child, value)
                await self._reflect(child, goal, value)

        # Extract best path
        best_path  = self._best_path(root)
        best_value = best_path[-1].q_value if best_path else 0.0
        actions    = [n.action for n in best_path if n.action]

        return LATSResult(
            best_action_sequence=actions,
            best_value=round(best_value, 4),
            total_nodes_explored=len(self._nodes),
            iterations=self._budget,
            reflections=self._reflections[-5:],  # most recent reflections
            elapsed_ms=round((time.time() - t0) * 1000, 1),
        )

    def _best_path(self, root: MCTSNode) -> List[MCTSNode]:
        path: List[MCTSNode] = [root]
        node = root
        while node.children:
            best = max((self._nodes[cid] for cid in node.children), key=lambda n: n.q_value)
            path.append(best)
            if best.terminal or not best.children:
                break
            node = best
        return path

    def _path_states(self, node: MCTSNode) -> List[str]:
        path: List[str] = []
        cur: Optional[MCTSNode] = node
        while cur:
            if cur.action:
                path.insert(0, cur.action)
            cur = self._nodes.get(cur.parent_id or "") if cur.parent_id else None  # type: ignore[arg-type]
        return path

    # ── Utility ───────────────────────────────────────────────────────────────

    async def _try_execute(self, action: str) -> Optional[str]:
        for tname, tfn in self._tools.items():
            if tname.lower() in action.lower():
                try:
                    res = await asyncio.wait_for(tfn(action), timeout=10.0)
                    return str(res)[:500]
                except Exception as e:
                    return f"Tool error: {e}"
        return None

    @staticmethod
    def _looks_terminal(action: str, result: str) -> bool:
        markers = ["done", "complete", "finished", "resolved", "answer:", "result:", "conclusion"]
        text    = (action + " " + result).lower()
        return any(m in text for m in markers)

    async def _llm_call(self, prompt: str) -> str:
        try:
            return await self._llm(prompt)
        except Exception as e:
            logger.warning("LATS LLM call failed: %s", e)
            return ""

    @staticmethod
    def _parse_numbered(text: str, n: int) -> List[str]:
        items = re.findall(r"\d+[.)]\s*(.+?)(?=\n\d+[.)]|$)", text, re.DOTALL)
        items = [i.strip() for i in items if i.strip()]
        return items[:n] if items else [text.strip()[:200]]

    def stats(self) -> Dict[str, Any]:
        return {
            "total_nodes": len(self._nodes),
            "reflections": len(self._reflections),
        }
