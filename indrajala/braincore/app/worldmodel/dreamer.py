"""
DreamerV3 — Recurrent State-Space World Model
==============================================
Hafner et al. 2023 — "Mastering Diverse Domains through World Models"

The world model learns a compact latent representation of the environment
and can imagine future states WITHOUT interacting with the real environment.

RSSM Architecture:
  Deterministic state: h_t = GRU(h_{t-1}, z_{t-1}, a_{t-1})
  Stochastic state:    z_t ~ Cat(softmax(MLP(h_t)))    [prior: from dynamics]
                       z_t ~ Cat(softmax(MLP(h_t, o_t))) [posterior: from observation]
  Observation:         o_t ~ Decoder(h_t, z_t)
  Reward:              r_t ~ RewardHead(h_t, z_t)

For INDRAJĀLA's neural engine, "observations" = text embeddings (TF-IDF),
"actions" = tool calls or reasoning steps, "reward" = answer quality score.

Imagined planning (key capability):
  Given current state (h, z), imagine K future steps using the dynamics model
  and actor policy. Pick the action sequence with highest predicted reward.

This gives the neural engine forward-planning without executing real actions.
"""
from __future__ import annotations

import json
import logging
import math
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.dreamer")

# ── Hyper-parameters (DreamerV3 defaults, scaled for CPU) ─────────────────────

OBS_DIM  = 64    # TF-IDF observation dimension
ACT_DIM  = 16    # number of possible discrete actions
H_DIM    = 128   # GRU hidden / deterministic state size
Z_CATS   = 16    # number of categorical classes (stochastic state)
Z_SLOTS  = 4     # number of independent categoricals (DreamerV3 uses 32×32, we use 4×16)
Z_DIM    = Z_CATS * Z_SLOTS  # total stochastic state dim
LATENT   = H_DIM + Z_DIM    # full latent = concat(h, z_flat)


# ── NumPy mini-modules ────────────────────────────────────────────────────────

def _relu(x: np.ndarray) -> np.ndarray:
    return np.maximum(0, x)

def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - x.max())
    return e / (e.sum() + 1e-8)

def _gumbel_softmax(logits: np.ndarray, tau: float = 1.0) -> np.ndarray:
    """Straight-through Gumbel-Softmax for differentiable discrete sampling."""
    gumbel = -np.log(-np.log(np.random.uniform(1e-20, 1.0, logits.shape) + 1e-20))
    return _softmax((logits + gumbel) / tau)

def _xavier(in_d: int, out_d: int, rng: np.random.Generator) -> np.ndarray:
    b = math.sqrt(6.0 / (in_d + out_d))
    return rng.uniform(-b, b, (out_d, in_d)).astype(np.float32)


class _MLP:
    """2-layer MLP."""
    def __init__(self, in_d: int, hidden: int, out_d: int, rng: np.random.Generator) -> None:
        self.W1 = _xavier(in_d, hidden, rng)
        self.b1 = np.zeros(hidden, dtype=np.float32)
        self.W2 = _xavier(hidden, out_d, rng)
        self.b2 = np.zeros(out_d, dtype=np.float32)

    def forward(self, x: np.ndarray) -> np.ndarray:
        return self.W2 @ _relu(self.W1 @ x + self.b1) + self.b2

    def to_dict(self) -> Dict:
        return {k: getattr(self, k).tolist() for k in ("W1","b1","W2","b2")}

    @classmethod
    def from_dict(cls, d: Dict, rng: np.random.Generator) -> "_MLP":
        obj = object.__new__(cls)
        for k in ("W1","b1","W2","b2"):
            setattr(obj, k, np.array(d[k], dtype=np.float32))
        return obj


class _GRU:
    """Single GRU cell — deterministic state dynamics."""
    def __init__(self, in_d: int, h_d: int, rng: np.random.Generator) -> None:
        self.h_d = h_d
        # Gates: reset, update, new
        total_in = in_d + h_d
        self.Wr = _xavier(total_in, h_d, rng)
        self.Wu = _xavier(total_in, h_d, rng)
        self.Wn = _xavier(total_in, h_d, rng)
        self.br = np.zeros(h_d, dtype=np.float32)
        self.bu = np.zeros(h_d, dtype=np.float32)
        self.bn = np.zeros(h_d, dtype=np.float32)

    def forward(self, x: np.ndarray, h: np.ndarray) -> np.ndarray:
        xh = np.concatenate([x, h])
        r  = 1 / (1 + np.exp(-(self.Wr @ xh + self.br)))   # reset gate
        u  = 1 / (1 + np.exp(-(self.Wu @ xh + self.bu)))   # update gate
        n  = np.tanh(self.Wn @ np.concatenate([x, r * h]) + self.bn)  # candidate
        return (1 - u) * h + u * n

    def to_dict(self) -> Dict:
        return {k: getattr(self, k).tolist() for k in ("Wr","Wu","Wn","br","bu","bn","h_d")}

    @classmethod
    def from_dict(cls, d: Dict, rng: np.random.Generator) -> "_GRU":
        obj = object.__new__(cls)
        obj.h_d = d["h_d"]
        for k in ("Wr","Wu","Wn","br","bu","bn"):
            setattr(obj, k, np.array(d[k], dtype=np.float32))
        return obj


# ── RSSM ──────────────────────────────────────────────────────────────────────

@dataclass
class RSSMState:
    h: np.ndarray    # deterministic  (H_DIM,)
    z: np.ndarray    # stochastic flat (Z_DIM,)

    @property
    def latent(self) -> np.ndarray:
        return np.concatenate([self.h, self.z])


class RSSM:
    """
    Recurrent State-Space Model.
    Implements the transition dynamics:
      h_t = GRU(h_{t-1}, [z_{t-1}, a_{t-1}])
      z_t ~ prior_head(h_t)            [dynamics model]
      z_t ~ posterior_head(h_t, o_t)   [representation model]
    """

    def __init__(self, rng: np.random.Generator) -> None:
        # GRU input: [z_prev_flat, a_onehot]  → h
        self.gru = _GRU(Z_DIM + ACT_DIM, H_DIM, rng)
        # Prior: h → z_logits   (dynamics model — no observation)
        self.prior_head = _MLP(H_DIM, 128, Z_CATS * Z_SLOTS, rng)
        # Posterior: [h, obs] → z_logits  (representation model — uses observation)
        self.post_head  = _MLP(H_DIM + OBS_DIM, 256, Z_CATS * Z_SLOTS, rng)
        # Decoder: latent → obs reconstruction
        self.decoder    = _MLP(LATENT, 128, OBS_DIM, rng)
        # Reward head: latent → scalar reward
        self.rew_head   = _MLP(LATENT, 64, 1, rng)

    def init_state(self) -> RSSMState:
        return RSSMState(
            h=np.zeros(H_DIM,  dtype=np.float32),
            z=np.zeros(Z_DIM,  dtype=np.float32),
        )

    def imagine_step(
        self, state: RSSMState, action_idx: int
    ) -> Tuple[RSSMState, float]:
        """
        Single imagination step using PRIOR (no real observation).
        Returns (next_state, predicted_reward).
        """
        a_onehot = np.zeros(ACT_DIM, dtype=np.float32)
        a_onehot[action_idx % ACT_DIM] = 1.0

        h_next = self.gru.forward(np.concatenate([state.z, a_onehot]), state.h)

        # Prior: sample z from dynamics
        logits = self.prior_head.forward(h_next).reshape(Z_SLOTS, Z_CATS)
        z_flat = np.concatenate([_gumbel_softmax(logits[s]) for s in range(Z_SLOTS)])

        next_state = RSSMState(h=h_next, z=z_flat)
        reward     = float(self.rew_head.forward(next_state.latent)[0])
        return next_state, reward

    def observe(
        self, state: RSSMState, action_idx: int, obs: np.ndarray
    ) -> RSSMState:
        """
        Update state using POSTERIOR (real observation received).
        Called during 'waking' (non-imagination) mode.
        """
        a_onehot = np.zeros(ACT_DIM, dtype=np.float32)
        a_onehot[action_idx % ACT_DIM] = 1.0

        h_next = self.gru.forward(np.concatenate([state.z, a_onehot]), state.h)

        # Posterior: condition on observation
        logits = self.post_head.forward(np.concatenate([h_next, obs])).reshape(Z_SLOTS, Z_CATS)
        z_flat = np.concatenate([_gumbel_softmax(logits[s]) for s in range(Z_SLOTS)])

        return RSSMState(h=h_next, z=z_flat)

    def reconstruct(self, state: RSSMState) -> np.ndarray:
        return self.decoder.forward(state.latent)

    def predict_reward(self, state: RSSMState) -> float:
        return float(self.rew_head.forward(state.latent)[0])

    def to_dict(self) -> Dict:
        return {
            "gru":        self.gru.to_dict(),
            "prior_head": self.prior_head.to_dict(),
            "post_head":  self.post_head.to_dict(),
            "decoder":    self.decoder.to_dict(),
            "rew_head":   self.rew_head.to_dict(),
        }

    @classmethod
    def from_dict(cls, d: Dict, rng: np.random.Generator) -> "RSSM":
        obj = object.__new__(cls)
        obj.gru        = _GRU.from_dict(d["gru"], rng)
        obj.prior_head = _MLP.from_dict(d["prior_head"], rng)
        obj.post_head  = _MLP.from_dict(d["post_head"], rng)
        obj.decoder    = _MLP.from_dict(d["decoder"], rng)
        obj.rew_head   = _MLP.from_dict(d["rew_head"], rng)
        return obj


# ── Actor (policy) ────────────────────────────────────────────────────────────

class Actor:
    """Policy: latent state → action distribution."""
    def __init__(self, rng: np.random.Generator) -> None:
        self.net = _MLP(LATENT, 128, ACT_DIM, rng)

    def act(self, state: RSSMState) -> int:
        logits = self.net.forward(state.latent)
        probs  = _softmax(logits)
        return int(np.argmax(probs))

    def sample(self, state: RSSMState) -> int:
        logits = self.net.forward(state.latent)
        probs  = _softmax(logits)
        return int(np.random.choice(ACT_DIM, p=probs))

    def to_dict(self) -> Dict:
        return {"net": self.net.to_dict()}

    @classmethod
    def from_dict(cls, d: Dict, rng: np.random.Generator) -> "Actor":
        obj = object.__new__(cls)
        obj.net = _MLP.from_dict(d["net"], rng)
        return obj


# ── DreamerV3 World Model (full system) ───────────────────────────────────────

# Action vocabulary for the neural engine
ACTION_VOCAB = [
    "retrieve_memory", "web_search", "symbolic_reason", "matrix_of_thought",
    "lats_plan", "reflexion", "critic_evaluate", "swarm_optimize",
    "titans_memorise", "self_play", "direct_answer", "ask_clarification",
    "ingest_document", "add_fact", "no_op", "end",
]

@dataclass
class ImaginedRollout:
    actions:        List[str]
    states:         List[RSSMState]
    rewards:        List[float]
    total_reward:   float


class DreamerWorldModel:
    """
    Full DreamerV3-style world model for INDRAJĀLA neural engine.

    Planning via imagination:
      Given the current state, roll out K steps with the actor policy,
      accumulating predicted rewards. Return the best first action.
    """

    def __init__(
        self,
        persist_path: Optional[str] = None,
        seed: int = 42,
    ) -> None:
        self._rng  = np.random.default_rng(seed)
        self._rssm = RSSM(self._rng)
        self._actor = Actor(self._rng)
        self._state: RSSMState = self._rssm.init_state()
        self._path = Path(persist_path) if persist_path else None
        self._episode_rewards: List[float] = []
        self._load()

    # ── Core observation interface ─────────────────────────────────────────────

    def encode_obs(self, text: str) -> np.ndarray:
        """Encode text observation into OBS_DIM feature vector."""
        import re
        tokens = re.findall(r"[a-z]{3,}", text.lower())
        vec    = np.zeros(OBS_DIM, dtype=np.float32)
        for i, tok in enumerate(tokens[:OBS_DIM]):
            vec[hash(tok) % OBS_DIM] += 1.0
        norm = np.linalg.norm(vec) or 1.0
        return vec / norm

    def update(self, obs_text: str, action_idx: int, reward: float) -> None:
        """Update world model state with real observation."""
        obs = self.encode_obs(obs_text)
        self._state = self._rssm.observe(self._state, action_idx, obs)
        self._episode_rewards.append(reward)

    # ── Imagined planning ──────────────────────────────────────────────────────

    def plan(self, horizon: int = 5, n_rollouts: int = 8) -> str:
        """
        Imagine N rollouts of length H from current state.
        Return the name of the best first action.
        """
        best_reward = -float("inf")
        best_action_idx = 0

        for _ in range(n_rollouts):
            state    = RSSMState(h=self._state.h.copy(), z=self._state.z.copy())
            total_r  = 0.0
            gamma    = 0.99
            first_a  = self._actor.sample(state)

            a = first_a
            for step in range(horizon):
                state, r = self._rssm.imagine_step(state, a)
                total_r  += (gamma ** step) * r
                a         = self._actor.sample(state)

            if total_r > best_reward:
                best_reward    = total_r
                best_action_idx = first_a

        return ACTION_VOCAB[best_action_idx % len(ACTION_VOCAB)]

    def imagine_rollout(self, action_sequence: List[int]) -> ImaginedRollout:
        """Explicitly roll out a fixed action sequence. Returns full trajectory."""
        state   = RSSMState(h=self._state.h.copy(), z=self._state.z.copy())
        states  = [state]
        rewards: List[float] = []

        for a in action_sequence:
            state, r = self._rssm.imagine_step(state, a)
            states.append(state)
            rewards.append(r)

        return ImaginedRollout(
            actions=[ACTION_VOCAB[a % len(ACTION_VOCAB)] for a in action_sequence],
            states=states[1:],
            rewards=rewards,
            total_reward=sum(rewards),
        )

    # ── Reward signal from answer quality ─────────────────────────────────────

    @staticmethod
    def quality_reward(answer: str, query: str) -> float:
        """Convert answer quality to a reward signal [-1, +1]."""
        if not answer.strip():
            return -1.0
        import re
        q_words = set(re.findall(r"[a-z]{4,}", query.lower()))
        a_words = set(re.findall(r"[a-z]{4,}", answer.lower()))
        coverage = len(q_words & a_words) / max(len(q_words), 1)
        has_num  = bool(re.search(r"\d", answer))
        length_ok = 50 <= len(answer) <= 800
        return 2.0 * (0.5 * coverage + 0.3 * length_ok + 0.2 * has_num) - 1.0

    # ── Serialisation ──────────────────────────────────────────────────────────

    def save(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "rssm":  self._rssm.to_dict(),
                "actor": self._actor.to_dict(),
                "state_h": self._state.h.tolist(),
                "state_z": self._state.z.tolist(),
                "episode_rewards": self._episode_rewards[-200:],
            }
            self._path.write_text(json.dumps(data))
        except Exception as exc:
            logger.warning("DreamerV3 save failed: %s", exc)

    def _load(self) -> None:
        if not self._path or not self._path.exists():
            return
        try:
            data = json.loads(self._path.read_text())
            self._rssm  = RSSM.from_dict(data["rssm"], self._rng)
            self._actor = Actor.from_dict(data["actor"], self._rng)
            self._state = RSSMState(
                h=np.array(data["state_h"], dtype=np.float32),
                z=np.array(data["state_z"], dtype=np.float32),
            )
            self._episode_rewards = data.get("episode_rewards", [])
            logger.info("DreamerV3 world model loaded")
        except Exception as exc:
            logger.warning("DreamerV3 load failed: %s", exc)

    def stats(self) -> Dict[str, Any]:
        recent = self._episode_rewards[-20:] if self._episode_rewards else []
        return {
            "latent_dim": LATENT,
            "action_vocab": len(ACTION_VOCAB),
            "obs_dim": OBS_DIM,
            "avg_recent_reward": round(sum(recent) / max(len(recent), 1), 3),
            "total_episodes": len(self._episode_rewards),
        }
