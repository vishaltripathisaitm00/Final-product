"""
Affect Engine — Emotion-Aware AI (Russell Circumplex Model)
===========================================================
Based on: "Emotion-Aware Conversational Agents" research (2025)
         Russell (1980) Circumplex Model of Affect

Maps text to a 2D emotional space:
  Valence  (x): negative ←→ positive  (-1 to +1)
  Arousal  (y): calm ←→ excited       (-1 to +1)

Quadrant mapping:
  (+v, +a) = JOY, ENTHUSIASM, URGENCY
  (+v, -a) = CONTENTMENT, RELIEF, CALM
  (-v, +a) = ANGER, FRUSTRATION, ANXIETY
  (-v, -a) = SADNESS, BOREDOM, DEPRESSION

Capabilities:
  1. detect_affect(text) → AffectState (valence, arousal, emotion label)
  2. track_session(history) → emotional trajectory
  3. adapt_tone(response, target_affect) → tone-adapted response
  4. empathy_prompt(affect) → add empathetic prefix to system prompt
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

# ── Lexicon: (valence_score, arousal_score) for each word ────────────────────
# Adapted from NRC Affect Intensity Lexicon (public resource)

_LEXICON: Dict[str, Tuple[float, float]] = {
    # High positive valence, high arousal
    "amazing": (0.9, 0.8), "excellent": (0.8, 0.6), "urgent": (0.1, 0.9),
    "critical": (-0.3, 0.9), "excited": (0.8, 0.9), "fantastic": (0.9, 0.7),
    "great": (0.7, 0.5), "love": (0.9, 0.6), "perfect": (0.9, 0.4),
    "brilliant": (0.8, 0.6), "outstanding": (0.9, 0.7), "success": (0.8, 0.5),
    "win": (0.8, 0.7), "fix": (0.3, 0.3), "solved": (0.7, 0.3),

    # High positive valence, low arousal
    "calm": (0.5, -0.7), "stable": (0.4, -0.6), "good": (0.6, 0.0),
    "okay": (0.2, -0.2), "fine": (0.3, -0.3), "pleasant": (0.6, -0.3),
    "happy": (0.8, 0.3), "satisfied": (0.6, -0.2), "relief": (0.5, -0.5),

    # Negative valence, high arousal
    "error": (-0.5, 0.6), "fail": (-0.6, 0.5), "crash": (-0.7, 0.8),
    "broken": (-0.6, 0.6), "angry": (-0.7, 0.8), "frustrated": (-0.6, 0.7),
    "panic": (-0.5, 0.9), "disaster": (-0.8, 0.9), "emergency": (-0.3, 0.9),
    "urgent": (0.0, 0.9), "down": (-0.5, 0.5), "outage": (-0.7, 0.8),
    "attack": (-0.7, 0.8), "breach": (-0.7, 0.8), "exploit": (-0.6, 0.7),
    "vulnerability": (-0.5, 0.6), "incident": (-0.5, 0.7), "alert": (-0.2, 0.8),
    "warning": (-0.3, 0.7), "danger": (-0.6, 0.8), "issue": (-0.4, 0.4),

    # Negative valence, low arousal
    "sad": (-0.7, -0.5), "tired": (-0.3, -0.7), "slow": (-0.2, -0.5),
    "boring": (-0.4, -0.6), "depressed": (-0.8, -0.6), "hopeless": (-0.8, -0.5),
    "dead": (-0.7, -0.4), "fail": (-0.6, -0.2), "poor": (-0.5, -0.2),
    "bad": (-0.6, -0.1), "wrong": (-0.5, 0.2), "broken": (-0.6, 0.3),

    # Neutral
    "how": (0.0, 0.1), "what": (0.0, 0.1), "why": (0.0, 0.2),
    "where": (0.0, 0.1), "when": (0.0, 0.1), "help": (0.1, 0.3),
    "need": (0.0, 0.4), "want": (0.1, 0.3), "check": (0.0, 0.2),
    "status": (0.0, 0.1), "show": (0.0, 0.1), "list": (0.0, 0.0),
    "get": (0.0, 0.1), "please": (0.2, -0.1), "thanks": (0.5, 0.0),
    "thank": (0.5, 0.0), "okay": (0.2, -0.2), "understand": (0.1, -0.1),
}

# ── Emotion labels by quadrant ─────────────────────────────────────────────────

def _label(v: float, a: float) -> str:
    if v >= 0.3 and a >= 0.3:
        return "enthusiastic"
    if v >= 0.3 and a >= -0.2:
        return "positive"
    if v >= 0.3:
        return "calm_positive"
    if v >= -0.2 and a >= 0.4:
        return "tense"
    if v < -0.3 and a >= 0.4:
        return "frustrated"
    if v < -0.3 and a >= 0.0:
        return "concerned"
    if v < -0.3:
        return "negative"
    if a >= 0.5:
        return "activated"
    if a <= -0.4:
        return "relaxed"
    return "neutral"


# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class AffectState:
    valence:   float = 0.0    # -1 (negative) to +1 (positive)
    arousal:   float = 0.0    # -1 (calm) to +1 (excited)
    label:     str   = "neutral"
    intensity: float = 0.0    # ||(v,a)|| — how strong the emotion is
    timestamp: float = field(default_factory=time.time)


# ── Affect detection ──────────────────────────────────────────────────────────

def detect_affect(text: str) -> AffectState:
    """
    Detect affective state from text using lexicon + intensifier/negation rules.
    """
    tokens = re.findall(r"[a-z]+", text.lower())
    if not tokens:
        return AffectState()

    v_total = 0.0
    a_total = 0.0
    n_hits  = 0
    negated = False

    for i, tok in enumerate(tokens):
        # Negation window: "not good" flips sign
        if tok in ("not", "never", "no", "cannot", "cant", "don't", "doesn't", "wasn't"):
            negated = True
            continue
        # Intensifiers
        intensify = 1.0
        if i > 0 and tokens[i-1] in ("very", "extremely", "highly", "absolutely", "totally", "completely"):
            intensify = 1.5
        if i > 0 and tokens[i-1] in ("slightly", "somewhat", "a bit", "kind of"):
            intensify = 0.7

        if tok in _LEXICON:
            v, a = _LEXICON[tok]
            if negated:
                v = -v * 0.6   # negation inverts valence, partially
                negated = False
            v_total += v * intensify
            a_total += a * intensify
            n_hits  += 1

    if n_hits == 0:
        return AffectState()

    v = max(-1.0, min(1.0, v_total / n_hits))
    a = max(-1.0, min(1.0, a_total / n_hits))
    intensity = min(1.0, (v**2 + a**2) ** 0.5)

    return AffectState(
        valence=round(v, 3),
        arousal=round(a, 3),
        label=_label(v, a),
        intensity=round(intensity, 3),
    )


# ── Session tracker ────────────────────────────────────────────────────────────

@dataclass
class AffectTrajectory:
    states:       List[AffectState] = field(default_factory=list)
    trend_valence: float = 0.0   # +ve = improving, -ve = deteriorating
    trend_arousal: float = 0.0
    dominant:     str   = "neutral"


class AffectEngine:
    """
    Session-level emotion tracking + response tone adaptation.
    """

    def __init__(self) -> None:
        self._history: List[AffectState] = []

    # ── Public API ────────────────────────────────────────────────────────────

    def observe(self, text: str) -> AffectState:
        """Detect and track affect from a user message."""
        state = detect_affect(text)
        self._history.append(state)
        return state

    def trajectory(self) -> AffectTrajectory:
        if len(self._history) < 2:
            dom = self._history[0].label if self._history else "neutral"
            return AffectTrajectory(states=self._history, dominant=dom)
        recent = self._history[-5:]
        v_arr = [s.valence for s in recent]
        a_arr = [s.arousal for s in recent]
        # Linear trend
        n = len(recent)
        x = list(range(n))
        xm, ym_v, ym_a = sum(x)/n, sum(v_arr)/n, sum(a_arr)/n
        denom = sum((xi - xm)**2 for xi in x) or 1.0
        tv = sum((xi-xm)*(yi-ym_v) for xi, yi in zip(x, v_arr)) / denom
        ta = sum((xi-xm)*(yi-ym_a) for xi, yi in zip(x, a_arr)) / denom
        # Dominant label by frequency
        from collections import Counter
        dom = Counter(s.label for s in self._history).most_common(1)[0][0]
        return AffectTrajectory(
            states=recent,
            trend_valence=round(tv, 3),
            trend_arousal=round(ta, 3),
            dominant=dom,
        )

    def adapt_tone(self, response: str, affect: AffectState) -> str:
        """Prepend a short empathy acknowledgement if affect is negative/intense."""
        if affect.intensity < 0.2:
            return response  # neutral — no adaptation needed

        prefix = ""
        label  = affect.label

        if label in ("frustrated", "concerned", "negative"):
            prefix = "I understand this is challenging. "
        elif label == "tense":
            prefix = "Let me help you address this quickly. "
        elif label in ("enthusiastic", "positive"):
            prefix = "Great to see your enthusiasm! "
        elif label == "calm_positive":
            prefix = ""  # no prefix needed
        elif label == "relaxed":
            prefix = ""

        return (prefix + response).strip()

    def empathy_system_prompt(self, affect: AffectState) -> str:
        """Return system prompt addition based on detected user affect."""
        if affect.intensity < 0.15:
            return ""
        label = affect.label
        if label in ("frustrated", "negative", "concerned"):
            return (
                "\n[AFFECT CONTEXT: User appears frustrated or concerned. "
                "Be especially clear, patient, and reassuring. "
                "Acknowledge the difficulty before diving into the solution.]"
            )
        if label == "tense":
            return (
                "\n[AFFECT CONTEXT: Situation appears urgent/high-arousal. "
                "Be concise and action-oriented. Lead with the most important information.]"
            )
        if label in ("enthusiastic", "positive"):
            return (
                "\n[AFFECT CONTEXT: User is engaged and positive. "
                "Match their energy — be thorough and add depth they can explore.]"
            )
        return ""

    def reset(self) -> None:
        self._history.clear()

    def stats(self) -> Dict:
        if not self._history:
            return {"sessions": 0}
        traj = self.trajectory()
        return {
            "observations": len(self._history),
            "dominant": traj.dominant,
            "trend_valence": traj.trend_valence,
            "trend_arousal": traj.trend_arousal,
            "latest": {
                "valence": self._history[-1].valence,
                "arousal": self._history[-1].arousal,
                "label":   self._history[-1].label,
            } if self._history else {},
        }
