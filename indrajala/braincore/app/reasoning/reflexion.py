"""
Reflexion — Self-Reflective Agent with Episodic Memory
=======================================================
Shinn et al. 2023 + 2024 updates, implemented natively.

Core insight: instead of fine-tuning on failures, the agent writes
natural-language self-critiques into an episodic memory and reads them
back in subsequent trials. This is "learning from mistakes" without gradient descent.

Components:
  1. Trajectory recorder       — logs (thought, action, observation) tuples
  2. Reflection generator      — LLM critiques failed trajectories
  3. ReflexionMemory           — stores reflections + successful episodes
  4. ReflexionAgent            — runs multi-trial ReAct with accumulated reflections
"""
from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.reflexion")

LLMCallable    = Callable[[str], Awaitable[str]]
ToolCallable   = Callable[[str, Dict[str, Any]], Awaitable[str]]


# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class ThoughtActionObs:
    thought:     str
    action:      str
    action_args: Dict[str, Any]
    observation: str
    step:        int
    timestamp:   float = field(default_factory=time.time)


@dataclass
class Trajectory:
    task:       str
    steps:      List[ThoughtActionObs] = field(default_factory=list)
    success:    bool                   = False
    reflection: Optional[str]          = None
    trial:      int                    = 0
    value:      float                  = 0.0


class ReflexionMemory:
    """
    Episodic memory for the Reflexion loop.
    Stores reflections (failure analyses) and successful episode summaries.
    Reflections are retrieved by task similarity (keyword overlap).
    """

    def __init__(self, max_reflections: int = 100, max_successes: int = 500) -> None:
        self._reflections: List[Dict[str, Any]] = []  # {task, reflection, timestamp}
        self._successes:   List[Dict[str, Any]] = []  # {task, summary, timestamp}
        self._max_ref  = max_reflections
        self._max_succ = max_successes

    def add_reflection(self, task: str, reflection: str) -> None:
        self._reflections.append({"task": task, "reflection": reflection, "ts": time.time()})
        if len(self._reflections) > self._max_ref:
            self._reflections.pop(0)

    def add_success(self, task: str, summary: str) -> None:
        self._successes.append({"task": task, "summary": summary, "ts": time.time()})
        if len(self._successes) > self._max_succ:
            self._successes.pop(0)

    def recall_reflections(self, task: str, top_k: int = 3) -> List[str]:
        """Return most relevant reflections for this task (keyword overlap)."""
        task_words = set(task.lower().split())
        scored = [
            (len(task_words & set(r["task"].lower().split())), r["reflection"])
            for r in self._reflections
        ]
        scored.sort(reverse=True)
        return [r for _, r in scored[:top_k] if r]

    def recall_successes(self, task: str, top_k: int = 2) -> List[str]:
        task_words = set(task.lower().split())
        scored = [
            (len(task_words & set(r["task"].lower().split())), r["summary"])
            for r in self._successes
        ]
        scored.sort(reverse=True)
        return [r for _, r in scored[:top_k] if r]

    def stats(self) -> Dict[str, int]:
        return {"reflections": len(self._reflections), "successes": len(self._successes)}


# ── ReflexionAgent ─────────────────────────────────────────────────────────────

class ReflexionAgent:
    """
    Multi-trial ReAct agent with Reflexion self-repair.

    llm:          async (prompt) → str
    tools:        dict of tool_name → async (tool_name, args) → str
    memory:       shared ReflexionMemory (injected for cross-session persistence)
    max_trials:   how many attempts before giving up
    max_steps:    max ReAct steps per trial
    success_fn:   optional (task, observation) → bool to check if done
    """

    def __init__(
        self,
        llm:         LLMCallable,
        tools:       Dict[str, ToolCallable],
        memory:      Optional[ReflexionMemory] = None,
        max_trials:  int = 3,
        max_steps:   int = 10,
        success_fn:  Optional[Callable[[str, str], bool]] = None,
    ) -> None:
        self._llm        = llm
        self._tools      = tools
        self._memory     = memory or ReflexionMemory()
        self._max_trials = max_trials
        self._max_steps  = max_steps
        self._success_fn = success_fn or self._default_success

    # ── Main entry ────────────────────────────────────────────────────────────

    async def run(self, task: str) -> Tuple[bool, Trajectory]:
        """
        Run the agent on task with up to max_trials attempts.
        Returns (success, best_trajectory).
        """
        all_trajectories: List[Trajectory] = []
        past_reflections  = self._memory.recall_reflections(task)
        past_successes    = self._memory.recall_successes(task)

        for trial in range(self._max_trials):
            traj = Trajectory(task=task, trial=trial)
            success = await self._react_trial(task, traj, past_reflections, past_successes)
            traj.success = success
            all_trajectories.append(traj)

            if success:
                summary = self._summarise_success(traj)
                self._memory.add_success(task, summary)
                logger.info("Reflexion: task succeeded on trial %d", trial + 1)
                return True, traj

            # Generate reflection on failure
            reflection = await self._generate_reflection(task, traj)
            traj.reflection = reflection
            self._memory.add_reflection(task, reflection)
            past_reflections = self._memory.recall_reflections(task)  # updated
            logger.info("Reflexion: trial %d failed → reflection generated", trial + 1)

        # Return the best-valued failed trajectory
        best = max(all_trajectories, key=lambda t: t.value)
        return False, best

    # ── One ReAct trial ───────────────────────────────────────────────────────

    async def _react_trial(
        self,
        task:             str,
        traj:             Trajectory,
        reflections:      List[str],
        past_successes:   List[str],
    ) -> bool:
        context_parts = [f"Task: {task}"]

        if past_successes:
            context_parts.append("\nPast successes (reuse these approaches):\n" +
                                 "\n".join(f"  • {s}" for s in past_successes))
        if reflections:
            context_parts.append("\nReflections from past failures (avoid these mistakes):\n" +
                                 "\n".join(f"  ✗ {r}" for r in reflections))

        context_parts.append("\nThink step by step, then choose a tool or answer.")
        system_context = "\n".join(context_parts)

        history: List[str] = []
        for step in range(self._max_steps):
            prompt = self._build_prompt(system_context, history, traj.steps)
            response = await self._llm_call(prompt)

            thought, action_name, action_args = self._parse_response(response)

            # Execute action
            if action_name == "finish":
                obs = action_args.get("answer", "")
                tao = ThoughtActionObs(thought=thought, action="finish",
                                      action_args=action_args, observation=obs, step=step)
                traj.steps.append(tao)
                traj.value = 1.0
                return self._success_fn(task, obs)

            elif action_name in self._tools:
                try:
                    obs = await asyncio.wait_for(
                        self._tools[action_name](action_name, action_args), timeout=15.0
                    )
                    obs = str(obs)[:1000]
                except asyncio.TimeoutError:
                    obs = f"Tool '{action_name}' timed out."
                except Exception as e:
                    obs = f"Tool error: {e}"
            else:
                obs = f"Unknown action '{action_name}'. Available: {list(self._tools.keys())}"

            tao = ThoughtActionObs(thought=thought, action=action_name,
                                   action_args=action_args, observation=obs, step=step)
            traj.steps.append(tao)
            history.append(f"Thought: {thought}\nAction: {action_name}({action_args})\nObservation: {obs}")

            if self._success_fn(task, obs):
                traj.value = 0.9
                return True

        traj.value = 0.2
        return False

    # ── Reflection ────────────────────────────────────────────────────────────

    async def _generate_reflection(self, task: str, traj: Trajectory) -> str:
        steps_text = "\n".join(
            f"  Step {s.step}: thought='{s.thought[:80]}' action={s.action} obs='{s.observation[:120]}'"
            for s in traj.steps[-5:]
        )
        prompt = (
            f"Task: {task}\n\nFailed trajectory (last {len(traj.steps)} steps):\n{steps_text}\n\n"
            "Write a concise 1–2 sentence reflection: what went wrong, and what to do differently next time."
        )
        return await self._llm_call(prompt)

    # ── Parsing ───────────────────────────────────────────────────────────────

    @staticmethod
    def _parse_response(text: str) -> Tuple[str, str, Dict[str, Any]]:
        """Extract thought + action + args from LLM response."""
        import re, json as _json
        thought    = ""
        action     = "think"
        action_args: Dict[str, Any] = {}

        # Extract Thought:
        tm = re.search(r"(?i)thought:\s*(.+?)(?=\naction:|\nTool:|\Z)", text, re.DOTALL)
        if tm:
            thought = tm.group(1).strip()

        # Extract Action: tool_name({...}) or Action: finish(answer=...)
        am = re.search(r"(?i)(?:action|tool):\s*(\w+)\s*\(?(.*?)\)?\s*$", text, re.MULTILINE)
        if am:
            action = am.group(1).strip().lower()
            args_str = am.group(2).strip()
            # Try JSON parse
            if args_str.startswith("{"):
                try:
                    action_args = _json.loads(args_str)
                except Exception:
                    pass
            elif "=" in args_str:
                for pair in re.findall(r"(\w+)=['\"]?([^,'\"]+)['\"]?", args_str):
                    action_args[pair[0]] = pair[1]
            elif args_str:
                action_args["query"] = args_str

        if not thought:
            thought = text[:200].strip()

        return thought, action, action_args

    @staticmethod
    def _build_prompt(context: str, history: List[str], steps: List[ThoughtActionObs]) -> str:
        hist = "\n\n".join(history[-6:])
        return (
            f"{context}\n\n"
            + (f"History:\n{hist}\n\n" if hist else "")
            + "Continue reasoning:\nThought:"
        )

    @staticmethod
    def _summarise_success(traj: Trajectory) -> str:
        actions = [s.action for s in traj.steps if s.action not in ("think", "finish")]
        return f"Task '{traj.task[:60]}' solved in {len(traj.steps)} steps via: {', '.join(actions[:5])}"

    @staticmethod
    def _default_success(task: str, obs: str) -> bool:
        positive_markers = ["success", "completed", "resolved", "fixed", "done", "healthy", "running"]
        return any(m in obs.lower() for m in positive_markers)

    async def _llm_call(self, prompt: str) -> str:
        try:
            return await self._llm(prompt)
        except Exception as e:
            logger.warning("Reflexion LLM call failed: %s", e)
            return "Thought: Cannot reason without LLM.\nAction: finish(answer='LLM unavailable')"
