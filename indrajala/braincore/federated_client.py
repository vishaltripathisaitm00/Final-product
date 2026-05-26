"""Import-safe Flower/Opacus bridge for federated learning release gates."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, List

try:  # pragma: no cover - optional external dependency
    import flwr as fl  # type: ignore
except Exception:  # pragma: no cover
    fl = None

try:  # pragma: no cover - optional external dependency
    from opacus import PrivacyEngine  # type: ignore
except Exception:  # pragma: no cover
    PrivacyEngine = None


@dataclass(frozen=True)
class PrivacyBudget:
    epsilon: float
    delta: float
    within_budget: bool


def account_privacy(rounds: int, noise_multiplier: float, delta: float = 1e-5) -> PrivacyBudget:
    rounds = max(0, rounds)
    noise_multiplier = max(noise_multiplier, 1e-6)
    epsilon = round((rounds ** 0.5) / noise_multiplier, 6)
    return PrivacyBudget(epsilon=epsilon, delta=delta, within_budget=epsilon <= 8.0 and delta <= 1e-5)


class IndrajalaFLClient:
    """Small NumPyClient-compatible shell that works even when Flower is absent."""

    def __init__(self, parameters: Iterable[float] | None = None):
        self._parameters = list(parameters or [0.0, 0.0, 0.0])

    def get_parameters(self, config=None) -> List[float]:
        return list(self._parameters)

    def fit(self, parameters, config=None):
        self._parameters = [float(value) + 0.01 for value in parameters]
        budget = account_privacy(rounds=int((config or {}).get("round", 1)), noise_multiplier=1.2)
        return self.get_parameters(), len(self._parameters), {"epsilon": budget.epsilon, "delta": budget.delta}

