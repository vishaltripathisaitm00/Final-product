"""LSTM predictor used by BrainCore for cluster anomaly scoring."""

from __future__ import annotations

from typing import Any, List, Optional, Tuple

try:
    import torch
    import torch.nn as nn
    TORCH_AVAILABLE = True
except Exception:
    torch = None  # type: ignore[assignment]
    TORCH_AVAILABLE = False

    class _FallbackModule:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def to(self, *args: Any, **kwargs: Any) -> "_FallbackModule":
            return self

        def eval(self) -> "_FallbackModule":
            return self

        def train(self) -> "_FallbackModule":
            return self

        def load_state_dict(self, *args: Any, **kwargs: Any) -> None:
            return None

        def state_dict(self) -> dict:
            return {}

        def parameters(self) -> list:
            return []

    class _FallbackNN:
        Module = _FallbackModule

        class LSTM(_FallbackModule):
            pass

        class Linear(_FallbackModule):
            pass

        class Sigmoid(_FallbackModule):
            pass

    nn = _FallbackNN()  # type: ignore[assignment]


class ClusterPredictor(nn.Module):
    """
    LSTM-based cluster anomaly predictor.
    Input: sequence of 5 metrics (cpu, memory, net rx, net tx, pod restarts).
    Output: anomaly score from 0.0 normal to 1.0 critical.
    """

    def __init__(
        self,
        input_size: int = 5,
        hidden_size: int = 64,
        num_layers: int = 2,
        output_size: int = 1,
    ) -> None:
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=0.2,
        )
        self.attention = nn.Linear(hidden_size, 1)
        self.fc = nn.Linear(hidden_size, output_size)
        self.sigmoid = nn.Sigmoid()

    def forward(self, x: "torch.Tensor") -> "torch.Tensor":
        if not TORCH_AVAILABLE:
            return x
        lstm_out, _ = self.lstm(x)
        attn_weights = torch.softmax(self.attention(lstm_out), dim=1)
        context = (attn_weights * lstm_out).sum(dim=1)
        return self.sigmoid(self.fc(context))


def assess_risk(score: float) -> Tuple[str, Optional[int]]:
    if score < 0.35:
        return "normal", None
    if score < 0.65:
        return "warning", 60
    if score < 0.85:
        return "critical", 15
    return "critical", 5


def contributing_factors(metrics: List[List[float]]) -> List[str]:
    if not metrics:
        return []
    last = metrics[-1]
    labels = [
        "CPU usage",
        "Memory pressure",
        "Network RX spike",
        "Network TX spike",
        "Pod restart rate",
    ]
    thresholds = [0.80, 0.85, 0.75, 0.75, 0.60]
    return [
        labels[i]
        for i, (value, threshold) in enumerate(zip(last, thresholds))
        if value > threshold
    ]
