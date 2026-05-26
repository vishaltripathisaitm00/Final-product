from __future__ import annotations

import asyncio
import hashlib
import json
import os
import sys

import pytest

from braincore.app import finetune, lora_job, ollama_import, predictor, updater


def run(coro):
    return asyncio.run(coro)


def test_finetune_helpers_are_deterministic_without_torch(tmp_path, monkeypatch):
    monkeypatch.setattr(finetune, "TORCH_AVAILABLE", False)
    assert finetune._clean_metric_row("bad") is None
    assert finetune._clean_metric_row([2, -1, "0.5", None, 1]) is None
    assert finetune._clean_metric_row([2, -1, "0.5", 0.25, 1]) == [1.5, 0.0, 0.5, 0.25, 1.0]
    assert finetune._heuristic_anomaly_target([]) == 0.0
    assert finetune._heuristic_anomaly_target([[0.1, 0.2, 0.0, 0.0, 0.0], [0.9, 0.7, 0.2, 0.1, 1.0]]) > 0.5
    samples, targets, count = finetune._build_dataset([{"metrics": [[0.1] * 5]}], max_seq_len=2)
    assert (samples, targets, count) == ([], [], 0)

    result = run(
        finetune.run_lstm_finetune(
            predictor_model=object(),
            prediction_log=str(tmp_path / "missing.jsonl"),
            checkpoint_path=str(tmp_path / "predictor.pt"),
        )
    )
    assert result["result"] == "torch_unavailable"
    assert result["running"] is False


def test_finetune_dataset_and_insufficient_data_with_fake_torch(tmp_path, monkeypatch):
    class FakeTensor:
        def __init__(self, value):
            self.value = value

        def unsqueeze(self, dim):
            self.unsqueeze_dim = dim
            return self

    class FakeTorch:
        float32 = "float32"

        @staticmethod
        def empty(*shape):
            return FakeTensor(("empty", shape))

        @staticmethod
        def tensor(value, dtype=None):
            return FakeTensor(value)

    monkeypatch.setattr(finetune, "TORCH_AVAILABLE", True)
    monkeypatch.setattr(finetune, "torch", FakeTorch)

    entries = [
        {"metrics": [[0.1, 0.2, 0.3, 0.4, 0.5]], "target_anomaly_score": "0.8"},
        {"metrics": [[2, 2, 2, 2, 2]], "target_anomaly_score": "bad"},
        {"metrics": [[0.3, 0.3, 0.3, 0.3, 0.3]], "target_anomaly_score": None},
        {"metrics": [[None, None, None, None, None]]},
        {"metrics": "invalid"},
    ]
    samples, targets, usable = finetune._build_dataset(entries, max_seq_len=3)
    assert usable == 3
    assert isinstance(samples, FakeTensor)
    assert isinstance(targets, FakeTensor)

    missing = run(
        finetune.run_lstm_finetune(
            predictor_model=object(),
            prediction_log=str(tmp_path / "missing.jsonl"),
            checkpoint_path=str(tmp_path / "predictor.pt"),
        )
    )
    assert missing["result"] == "no_data"

    log = tmp_path / "predictions.jsonl"
    log.write_text(json.dumps(entries[0]) + "\nnot-json\n", encoding="utf-8")
    insufficient = run(
        finetune.run_lstm_finetune(
            predictor_model=object(),
            prediction_log=str(log),
            checkpoint_path=str(tmp_path / "predictor.pt"),
            min_entries=2,
        )
    )
    assert insufficient["result"] == "insufficient_data"
    assert insufficient["usable_entries"] == 1


def test_ollama_manifest_blob_import_and_copy_guards(tmp_path, monkeypatch):
    models_path = tmp_path / "ollama"
    output_dir = tmp_path / "models"
    manifest_file = models_path / "manifests" / "registry.ollama.ai" / "library" / "gemma2" / "2b"
    blob_file = models_path / "blobs" / "sha256-abc"
    manifest_file.parent.mkdir(parents=True)
    blob_file.parent.mkdir(parents=True)
    blob_file.write_bytes(b"GGUF-model")
    manifest_file.write_text(json.dumps({"layers": [{"digest": "sha256:abc"}]}), encoding="utf-8")

    assert ollama_import.env_bool("MISSING_FLAG", True) is True
    assert ollama_import.safe_model_name("org/model:tag!") == "org-model-tag"
    assert ollama_import.manifest_parts("org/model:tag") == ("org", "model", "tag")
    assert ollama_import.blob_path(str(models_path), "sha256:abc").endswith("sha256-abc")
    with pytest.raises(ValueError):
        ollama_import.blob_path(str(models_path), "bad")
    assert ollama_import.choose_model_blob(str(models_path), {"layers": [{"digest": "sha256:abc"}]}) == str(blob_file)
    assert ollama_import.copy_blob(str(blob_file), str(output_dir), "gemma2:2b").endswith(".gguf")

    bad_blob = tmp_path / "bad.bin"
    bad_blob.write_bytes(b"nope")
    with pytest.raises(ValueError):
        ollama_import.copy_blob(str(bad_blob), str(output_dir), "bad")

    monkeypatch.setattr(ollama_import, "blob_from_ollama_api", lambda config: asyncio.sleep(0, result=None))
    monkeypatch.setattr(ollama_import, "pull_ollama_model", lambda config: asyncio.sleep(0, result=False))
    config = ollama_import.OllamaImportConfig(
        enabled=True,
        model="gemma2:2b",
        models_path=str(models_path),
        output_dir=str(output_dir),
        ollama_host="http://ollama.invalid",
        auto_pull=False,
        pull_timeout_seconds=1.0,
    )
    imported = run(ollama_import.import_ollama_model(config))
    assert imported["status"] in {"already_present", "imported"}
    assert os.path.exists(imported["path"])

    skipped = run(ollama_import.import_ollama_model(ollama_import.OllamaImportConfig(False, "x", "", "", "", False, 1.0)))
    assert skipped["status"] == "skipped"


def test_ollama_api_pull_and_import_branches(tmp_path, monkeypatch):
    source = tmp_path / "source.gguf"
    source.write_bytes(b"GGUF-from-api")

    class FakeResponse:
        def __init__(self, payload=None, fail=False):
            self.payload = payload or {}
            self.fail = fail

        def raise_for_status(self):
            if self.fail:
                raise RuntimeError("http failure")

        def json(self):
            return self.payload

    class FakeClient:
        response = FakeResponse({"modelfile": f'FROM "{source}"'})

        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, json=None):
            return self.response

    monkeypatch.setattr(ollama_import.httpx, "AsyncClient", FakeClient)
    config = ollama_import.OllamaImportConfig(True, "gemma2:2b", str(tmp_path / "models"), str(tmp_path / "out"), "http://ollama", True, 1.0)
    assert run(ollama_import.blob_from_ollama_api(config)) == str(source)
    assert run(ollama_import.pull_ollama_model(config)) is True

    FakeClient.response = FakeResponse(fail=True)
    assert run(ollama_import.blob_from_ollama_api(config)) is None
    assert run(ollama_import.pull_ollama_model(config)) is False

    async def source_from_api(_config):
        return str(source)

    monkeypatch.setattr(ollama_import, "blob_from_ollama_api", source_from_api)
    imported = run(ollama_import.import_ollama_model(config))
    assert imported["status"] == "imported"
    assert imported["source"] == "api_modelfile"

    manifest_root = tmp_path / "manifest-models"
    manifest_file = manifest_root / "manifests" / "registry.ollama.ai" / "library" / "unit" / "latest"
    blob_file = manifest_root / "blobs" / "sha256-def"
    manifest_file.parent.mkdir(parents=True)
    blob_file.parent.mkdir(parents=True)
    blob_file.write_bytes(b"GGUF-manifest")
    manifest_file.write_text(json.dumps({"layers": [{"digest": "sha256:def"}]}), encoding="utf-8")

    async def no_source(_config):
        return None

    async def no_pull(_config):
        return False

    monkeypatch.setattr(ollama_import, "blob_from_ollama_api", no_source)
    monkeypatch.setattr(ollama_import, "pull_ollama_model", no_pull)
    manifest_config = ollama_import.OllamaImportConfig(True, "unit:latest", str(manifest_root), str(tmp_path / "manifest-out"), "http://ollama", False, 1.0)
    manifest_import = run(ollama_import.import_ollama_model(manifest_config))
    assert manifest_import["source"] == "manifest_blob"

    async def imported_model(_config):
        return {"path": "/models/ready.gguf"}

    monkeypatch.setattr(ollama_import, "default_config", lambda: config)
    monkeypatch.setattr(ollama_import, "import_ollama_model", imported_model)
    assert run(ollama_import.import_ollama_model_if_enabled()) == "/models/ready.gguf"


def test_model_update_stream_success_and_checksum_failure(tmp_path, monkeypatch):
    payload = b"GGUF-new-model"
    sha = hashlib.sha256(payload).hexdigest()

    class FakeResponse:
        def __init__(self, json_data=None, chunks=None):
            self._json = json_data or {}
            self._chunks = chunks or []

        def raise_for_status(self):
            return None

        def json(self):
            return self._json

        async def aiter_bytes(self):
            for chunk in self._chunks:
                yield chunk

    class FakeStream:
        def __init__(self, response):
            self.response = response

        async def __aenter__(self):
            return self.response

        async def __aexit__(self, exc_type, exc, tb):
            return False

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def get(self, url, **kwargs):
            return FakeResponse({"url": "https://models.test/model.gguf", "sha256": sha, "filename": "model.gguf"})

        def stream(self, method, url, **kwargs):
            return FakeStream(FakeResponse(chunks=[payload]))

    monkeypatch.setattr(updater.httpx, "AsyncClient", FakeClient)
    current = tmp_path / "current.gguf"
    current.write_bytes(b"GGUF-old")
    result = run(updater.check_model_update("https://manifest.test", str(tmp_path), str(current), "token"))
    assert result["status"] == "updated"
    assert current.read_bytes() == payload

    class BadHashClient(FakeClient):
        async def get(self, url, **kwargs):
            return FakeResponse({"url": "https://models.test/model.gguf", "sha256": "00", "filename": "bad.gguf"})

    monkeypatch.setattr(updater.httpx, "AsyncClient", BadHashClient)
    failed = run(updater.check_model_update("https://manifest.test", str(tmp_path), str(current)))
    assert failed["status"] == "error"
    assert failed["reason"] == "sha256 mismatch"


def test_lora_job_writes_manifest(tmp_path, monkeypatch, capsys):
    output = tmp_path / "lora"
    monkeypatch.setattr(
        sys,
        "argv",
        ["lora_job.py", "--model", "local-model", "--dataset", "data.jsonl", "--output", str(output), "--epochs", "2", "--rank", "8"],
    )
    lora_job.main()
    manifest = json.loads((output / "lora-job-manifest.json").read_text(encoding="utf-8"))
    assert manifest["model"] == "local-model"
    assert manifest["epochs"] == 2
    assert json.loads(capsys.readouterr().out)["rank"] == 8


def test_predictor_fallback_model_and_thresholds():
    model = predictor.ClusterPredictor()
    assert model.to("cpu").eval().train() is model
    assert model.load_state_dict({}) is None
    assert model.state_dict() == {}
    assert model.parameters() == []
    assert model.forward("sentinel") == "sentinel"
    assert predictor.assess_risk(0.1) == ("normal", None)
    assert predictor.assess_risk(0.5) == ("warning", 60)
    assert predictor.assess_risk(0.7) == ("critical", 15)
    assert predictor.assess_risk(0.95) == ("critical", 5)
    assert predictor.contributing_factors([]) == []
    assert predictor.contributing_factors([[0.9, 0.9, 0.8, 0.8, 0.7]]) == [
        "CPU usage",
        "Memory pressure",
        "Network RX spike",
        "Network TX spike",
        "Pod restart rate",
    ]
