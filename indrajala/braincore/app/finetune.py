"""Fine-tuning orchestration for BrainCore's local LSTM predictor checkpoint."""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

try:
    import torch
    import torch.nn.functional as F
    TORCH_AVAILABLE = True
except Exception:
    torch = None  # type: ignore[assignment]
    F = None  # type: ignore[assignment]
    TORCH_AVAILABLE = False


def _clean_metric_row(row: Any) -> Optional[List[float]]:
    if not isinstance(row, list) or len(row) != 5:
        return None
    try:
        values = [float(value) for value in row]
    except (TypeError, ValueError):
        return None
    return [max(0.0, min(1.5, value)) for value in values]


def _heuristic_anomaly_target(metrics: List[List[float]]) -> float:
    if not metrics:
        return 0.0
    last = metrics[-1]
    maximums = [max(row[index] for row in metrics) for index in range(5)]
    cpu, memory, net_rx, net_tx, restarts = last
    max_cpu, max_memory, max_net_rx, max_net_tx, max_restarts = maximums
    volatility = 0.0
    if len(metrics) > 1:
        volatility = max(abs(last[index] - metrics[-2][index]) for index in range(5))
    weighted = (
        0.24 * max(cpu, max_cpu)
        + 0.24 * max(memory, max_memory)
        + 0.14 * max(net_rx, max_net_rx)
        + 0.14 * max(net_tx, max_net_tx)
        + 0.18 * max(restarts, max_restarts)
        + 0.06 * min(1.0, volatility * 2.0)
    )
    return max(0.0, min(1.0, weighted))


def _build_dataset(
    entries: List[Dict[str, Any]],
    max_seq_len: int,
) -> Tuple[Any, Any, int]:
    if not TORCH_AVAILABLE:
        return [], [], 0
    samples: List[List[List[float]]] = []
    targets: List[float] = []

    for entry in entries:
        raw_metrics = entry.get("metrics")
        if not isinstance(raw_metrics, list):
            continue
        metrics = []
        for row in raw_metrics:
            clean = _clean_metric_row(row)
            if clean is not None:
                metrics.append(clean)
        if not metrics:
            continue

        metrics = metrics[-max_seq_len:]
        if len(metrics) < max_seq_len:
            metrics = [[0.0] * 5 for _ in range(max_seq_len - len(metrics))] + metrics

        target = entry.get("target_anomaly_score")
        if target is None:
            target = _heuristic_anomaly_target(metrics)
        try:
            target_value = max(0.0, min(1.0, float(target)))
        except (TypeError, ValueError):
            target_value = _heuristic_anomaly_target(metrics)

        samples.append(metrics)
        targets.append(target_value)

    if not samples:
        return torch.empty(0, max_seq_len, 5), torch.empty(0, 1), 0
    return (
        torch.tensor(samples, dtype=torch.float32),
        torch.tensor(targets, dtype=torch.float32).unsqueeze(1),
        len(samples),
    )


async def run_lstm_finetune(
    predictor_model: Any,
    prediction_log: str,
    checkpoint_path: str,
    min_entries: int = 100,
    epochs: int = 8,
    batch_size: int = 32,
    learning_rate: float = 1e-3,
    max_seq_len: int = 60,
    device_name: str = "cpu",
) -> Dict[str, Any]:
    if not TORCH_AVAILABLE:
        return {
            "running": False,
            "last_run": datetime.now(timezone.utc).isoformat(),
            "result": "torch_unavailable",
        }
    if not os.path.exists(prediction_log):
        return {
            "running": False,
            "last_run": datetime.now(timezone.utc).isoformat(),
            "result": "no_data",
        }

    entries: List[Dict[str, Any]] = []
    with open(prediction_log, "r", encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(entry, dict):
                entries.append(entry)

    samples, targets, usable_entries = _build_dataset(entries[-5000:], max_seq_len)

    if usable_entries < min_entries:
        return {
            "running": False,
            "last_run": datetime.now(timezone.utc).isoformat(),
            "result": "insufficient_data",
            "entries_used": len(entries),
            "usable_entries": usable_entries,
        }

    device = torch.device("cuda" if device_name == "cuda" and torch.cuda.is_available() else "cpu")
    samples = samples.to(device)
    targets = targets.to(device)
    predictor_model.to(device)
    predictor_model.train()
    optimizer = torch.optim.AdamW(predictor_model.parameters(), lr=learning_rate, weight_decay=1e-4)

    final_loss = 0.0
    for _ in range(max(1, epochs)):
        permutation = torch.randperm(samples.size(0), device=device)
        for start in range(0, samples.size(0), batch_size):
            batch_index = permutation[start : start + batch_size]
            prediction = predictor_model(samples[batch_index])
            loss = F.mse_loss(prediction, targets[batch_index])
            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(predictor_model.parameters(), 1.0)
            optimizer.step()
            final_loss = float(loss.detach().cpu().item())

    predictor_model.eval()
    os.makedirs(os.path.dirname(checkpoint_path), exist_ok=True)
    cpu_state = {key: value.detach().cpu() for key, value in predictor_model.state_dict().items()}
    torch.save(cpu_state, checkpoint_path)
    return {
        "running": False,
        "last_run": datetime.now(timezone.utc).isoformat(),
        "result": "success",
        "entries_used": len(entries),
        "usable_entries": usable_entries,
        "epochs": epochs,
        "batch_size": batch_size,
        "device": str(device),
        "loss": round(final_loss, 6),
    }
