from __future__ import annotations

import asyncio
import json
from typing import Any

import pytest
from pydantic import BaseModel

from braincore.app import agent_engine as ae
from braincore.app import run_agentic_test


def run(coro):
    return asyncio.run(coro)


class CommandArgs(BaseModel):
    command: str


class QueryArgs(BaseModel):
    query: str


def test_tool_registry_normalizes_aliases_and_validates_arguments():
    registry = ae.ToolRegistry()

    @registry.register("platform_query", "kubectl query", CommandArgs)
    async def platform_query(command: str) -> str:
        return f"platform:{command}"

    @registry.register("web_search", "search", QueryArgs)
    def web_search(query: str) -> str:
        return f"search:{query}"

    definitions = registry.get_tool_definitions()
    assert definitions[0]["name"] == "platform_query"
    assert "properties" in definitions[0]["parameters"]

    kubectl = run(registry.execute("get", {"resource": "pods", "namespace": "prod"}))
    assert kubectl == "platform:kubectl get pods -n prod"

    direct = run(registry.execute("kubectl", {"command": "describe pod web"}))
    assert direct == "platform:kubectl describe pod web"

    search = run(registry.execute("google-search", {"query": "CrashLoopBackOff"}))
    assert search == "search:CrashLoopBackOff"

    invalid = run(registry.execute("web_search", {}))
    assert invalid.startswith("ToolArgumentError:")

    missing = run(registry.execute("missing_tool", {}))
    assert "not found in registry" in missing

    described = run(registry.execute("describe", {"query": "pod web", "namespace": "team"}))
    assert described == "platform:kubectl describe pod web -n team"

    inferred = run(registry.execute("get", {"resource": "pods", "name": "api"}))
    assert inferred == "platform:kubectl get pods api"

    kubectl_logs = run(registry.execute("kubectl", {"command": "logs pod/web"}))
    assert kubectl_logs == "platform:kubectl logs pod/web"

    @registry.register("boom", "raises", QueryArgs)
    def boom(query: str) -> str:
        raise RuntimeError(f"boom {query}")

    failed = run(registry.execute("boom", {"query": "now"}))
    assert "Error executing tool 'boom': boom now" == failed


def test_safety_auditor_blocks_sandbox_escape_and_platform_injection():
    sandbox = ae.SafetySandboxAuditor.audit_tool_call("sandbox_execute", {"code": "import os\nos.system('rm -rf /')"})
    assert sandbox.hitl_required is True
    assert sandbox.safe is False
    assert sandbox.risk_score >= 0.95

    injected = ae.SafetySandboxAuditor.audit_tool_call("platform_query", {"command": "kubectl get pods; cat /etc/passwd"})
    assert injected.hitl_required is True
    assert injected.safe is False
    assert any("Command separator" in warning for warning in injected.warnings)

    critical = ae.SafetySandboxAuditor.audit_tool_call(
        "platform_query",
        {"command": "kubectl delete pod dns -n kube-system"},
        allow_live=True,
    )
    assert critical.hitl_required is True
    assert critical.risk_score == 1.0

    mutation = ae.SafetySandboxAuditor.audit_tool_call("platform_query", {"command": "kubectl scale deploy web -n team"})
    assert mutation.hitl_required is True
    assert mutation.safe is True

    approved_mutation = ae.SafetySandboxAuditor.audit_tool_call(
        "platform_query",
        {"command": "kubectl scale deploy web -n team"},
        allow_live=True,
    )
    assert approved_mutation.hitl_required is False

    read_only = ae.SafetySandboxAuditor.audit_tool_call("platform_query", {"command": "kubectl get pods -n team"})
    assert read_only.hitl_required is False
    assert read_only.risk_score == 0.0


def test_memory_squeezing_and_tool_ledger_preserve_intent_dense_state():
    short = "normal output"
    assert ae.SmartMemoryManager.squeeze_volatile_output(short) == short

    long_lines = ["boot line"] * 40
    long_lines.insert(5, "Fatal: database unavailable")
    long_lines.insert(10, "Warning: probe failed")
    squeezed = ae.SmartMemoryManager.squeeze_volatile_output("\n".join(long_lines), max_chars=64)
    assert "[squeezed volatile output:" in squeezed
    assert "CRITICAL SIGNAL SCAN" in squeezed
    assert "Fatal: database unavailable" in squeezed
    assert "TAIL TRACE" in squeezed

    history = [
        {"type": "tool_call", "content": {"tool": "platform_query", "arguments": {"command": "kubectl get pods"}}},
        {"type": "tool_result", "content": {"tool": "platform_query", "result": "pod/web Running"}},
        {"type": "tool_call", "content": {"tool": "web_search", "arguments": {"query": "CrashLoopBackOff" * 20}}},
        {"type": "tool_result", "content": {"tool": "web_search", "result": "Error: unreachable"}},
    ]
    ledger = ae.SmartMemoryManager.build_tool_ledger(history)
    assert "Tool Execution History" in ledger
    assert "Step 1: tool=platform_query" in ledger
    assert "Success" in ledger
    assert "Step 2: tool=web_search" in ledger
    assert "Failed/Warning" in ledger
    assert "..." in ledger

    repeated = [
        {"type": "tool_call", "content": {"tool": "platform_query", "arguments": {"command": "kubectl get pods"}}},
        {"type": "tool_result", "content": {"tool": "platform_query", "result": "pod/web Running"}},
        {"type": "tool_call", "content": {"tool": "platform_query", "arguments": {"command": "kubectl get events"}}},
        {"type": "tool_result", "content": {"tool": "platform_query", "result": "Error: event API unavailable"}},
    ]
    repeated_ledger = ae.SmartMemoryManager.build_tool_ledger(repeated).splitlines()
    assert repeated_ledger[1].endswith("-> Success")
    assert repeated_ledger[2].endswith("-> Failed/Warning")


def test_proxy_doc_fetcher_offline_and_remote_branches(monkeypatch):
    fetcher = ae.ProxyDocFetcher(custom_proxy="http://proxy.test:8080")
    assert fetcher.proxy == "http://proxy.test:8080"
    assert "CrashLoopBackOff" in fetcher.get_offline_remedy("CrashLoopBackOff")
    assert "OOMKilled" in fetcher.get_offline_remedy("137")
    assert "ImagePullBackOff" in fetcher.get_offline_remedy("ErrImagePull")
    assert "OFFLINE REFERENCE GUIDE" in fetcher.get_offline_remedy("node pressure")

    class FakeResponse:
        def __init__(self, status_code: int, payload: dict[str, Any] | None = None) -> None:
            self.status_code = status_code
            self.payload = payload or {}

        def json(self) -> dict[str, Any]:
            return self.payload

    class FakeClient:
        def __init__(self, response: FakeResponse) -> None:
            self.response = response

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def get(self, url: str, timeout: int):
            return self.response

    ae.ProxyDocFetcher._kcs_unavailable = False
    monkeypatch.setattr(
        ae.ProxyDocFetcher,
        "_get_client",
        lambda self: FakeClient(
            FakeResponse(
                200,
                {"docs": [{"title": "CrashLoop guide", "kcsId": "123", "summary": "restart loop"}]},
            )
        ),
    )
    assert "KCS 123" in run(fetcher.fetch_redhat_kcs("crashloop"))

    monkeypatch.setattr(ae.ProxyDocFetcher, "_get_client", lambda self: FakeClient(FakeResponse(503)))
    ae.ProxyDocFetcher._kcs_unavailable = False
    degraded = run(fetcher.fetch_redhat_kcs("oomkilled"))
    assert "OFFLINE OPENSHIFT" in degraded
    assert ae.ProxyDocFetcher._kcs_unavailable is True

    ae.ProxyDocFetcher._k8s_unavailable = False
    monkeypatch.setattr(ae.ProxyDocFetcher, "_get_client", lambda self: FakeClient(FakeResponse(200)))
    assert "Successfully fetched Kubernetes Doc" in run(fetcher.fetch_k8s_docs("pods"))


def test_workflow_graph_runs_plan_tool_critic_and_synthesis():
    registry = ae.ToolRegistry()

    @registry.register("web_search", "search docs", QueryArgs)
    async def web_search(query: str) -> str:
        return f"runbook result for {query}"

    prompts: list[str] = []

    async def llm(prompt: str) -> str:
        prompts.append(prompt)
        if "Output EXACTLY a JSON object with keys" in prompt:
            return json.dumps({"steps": ["check docs"], "thoughts": "minimal plan"})
        if "Decide the next action for THIS step" in prompt and "tool_result" in prompt:
            return json.dumps({"thoughts": "evidence collected", "step_complete": True, "tool_name": "none", "arguments": {}})
        if "Decide the next action for THIS step" in prompt:
            return json.dumps({"thoughts": "need docs", "step_complete": False, "tool_name": "web_search", "arguments": {"query": "pods"}})
        if "Evaluate whether the step goal was met" in prompt:
            return json.dumps({"thoughts": "done", "success": True, "quality_score": 92, "remediation_required": False})
        if "Write a production-grade executive summary" in prompt:
            return "# Final Report\n\nAll checks passed."
        return "{}"

    events: list[tuple[str, Any]] = []

    def log_event(event_type: str, content: Any) -> None:
        events.append((event_type, content))

    async def hitl(_question: str) -> str:
        return "no"

    state = run(ae.WorkflowGraph(llm, registry).run(ae.WorkflowState(objective="fix pod"), log_event, hitl))
    assert state.final_report == "# Final Report\n\nAll checks passed."
    assert state.success is True
    event_types = [event[0] for event in events]
    assert event_types[:6] == ["status", "plan", "status", "thought", "tool_call", "tool_result"]
    assert "reflection" in event_types
    assert event_types[-1] == "status"
    assert any("PRIMARY USER INTENT (LOCKED): fix pod" in prompt for prompt in prompts)


def test_workflow_graph_hitl_rejection_and_remediation_budget():
    registry = ae.ToolRegistry()

    @registry.register("platform_query", "kubectl query", CommandArgs)
    def platform_query(command: str) -> str:
        return f"should not execute {command}"

    async def llm(prompt: str) -> str:
        if "Output EXACTLY a JSON object with keys" in prompt:
            return json.dumps({"steps": ["mutate pod"], "thoughts": "needs approval"})
        if "Decide the next action for THIS step" in prompt:
            return json.dumps({"thoughts": "mutate", "step_complete": False, "tool_name": "platform_query", "arguments": {"command": "kubectl delete pod web -n kube-system"}})
        if "Evaluate whether the step goal was met" in prompt:
            return json.dumps({"thoughts": "retry", "success": False, "quality_score": 40, "remediation_required": True})
        if "remediation_steps" in prompt:
            return json.dumps({"remediation_steps": ["collect logs", "describe pod"]})
        return "# Report"

    events: list[tuple[str, Any]] = []

    def log_event(event_type: str, content: Any) -> None:
        events.append((event_type, content))

    async def hitl(_question: str) -> str:
        return "deny"

    state = run(ae.WorkflowGraph(llm, registry).run(ae.WorkflowState(objective="mutate safely"), log_event, hitl))
    assert len(state.steps) == 1
    assert any(event[0] == "ask_user" for event in events)
    assert not any(event[0] == "tool_call" and event[1]["tool"] == "platform_query" for event in events)
    assert any(
        item["type"] == "tool_result"
        and item["content"]["tool"] == "platform_query"
        and "Cancelled" in item["content"]["result"]
        for item in state.history
    )


def test_workflow_graph_injects_bounded_self_correction_for_real_failures():
    registry = ae.ToolRegistry()

    prompts: list[str] = []

    async def llm(prompt: str) -> str:
        prompts.append(prompt)
        if "Output EXACTLY a JSON object with keys" in prompt:
            return json.dumps({"steps": ["broken diagnostic"], "thoughts": "test plan"})
        if "Decide the next action for THIS step" in prompt:
            return json.dumps({"thoughts": "no tool needed", "step_complete": True, "tool_name": "none", "arguments": {}})
        if "Evaluate whether the step goal was met" in prompt and "Step Goal: broken diagnostic" in prompt:
            return json.dumps({"thoughts": "insufficient evidence", "success": False, "quality_score": 20, "remediation_required": True})
        if "Evaluate whether the step goal was met" in prompt:
            return json.dumps({"thoughts": "corrected", "success": True, "quality_score": 88, "remediation_required": False})
        if "remediation_steps" in prompt:
            return json.dumps({"remediation_steps": ["collect logs", "describe pod", "get events"]})
        if "Write a production-grade executive summary" in prompt:
            return "# Report"
        return "{}"

    events: list[tuple[str, Any]] = []
    state = run(
        ae.WorkflowGraph(llm, registry).run(
            ae.WorkflowState(objective="repair failed diagnostic"),
            lambda event_type, content: events.append((event_type, content)),
            lambda _question: "deny",
        )
    )

    corrections = [step for step in state.steps if step.startswith("[Self-Correction]")]
    assert corrections == [
        "[Self-Correction] collect logs",
        "[Self-Correction] describe pod",
        "[Self-Correction] get events",
    ]
    assert any("Remediation required" in str(content) for event_type, content in events if event_type == "status")
    assert any("remediation_steps" in prompt for prompt in prompts)


def test_workflow_graph_gathers_memory_and_specialist_priors():
    async def recall(objective: str) -> str:
        return f"prior fix for {objective}"

    async def llm(prompt: str, system_prompt: str | None = None) -> str:
        if system_prompt == "You are a master synthesis coordinator.":
            return "# Consensus\n\nUse the prior fix."
        return "specialist contribution"

    events: list[tuple[str, Any]] = []
    graph = ae.WorkflowGraph(
        llm,
        ae.ToolRegistry(),
        memory_recall=recall,
        enable_team=True,
    )
    priors = run(
        graph._gather_priors(
            ae.WorkflowState(objective="restart web"),
            lambda event_type, content: events.append((event_type, content)),
        )
    )

    assert "RELEVANT PAST RESOLUTIONS" in priors
    assert "prior fix for restart web" in priors
    assert "SPECIALIST PANEL CONSENSUS" in priors
    assert "Use the prior fix" in priors
    assert any("Memory" in str(content) for event_type, content in events if event_type == "status")
    assert any("Panel" in str(content) for event_type, content in events if event_type == "status")


def test_multi_agent_team_and_clone_import_failure():
    agents = [
        ae.AgentMember(name="planner", role="planner", system_prompt="plan"),
        ae.AgentMember(name="critic", role="critic", system_prompt="critic"),
    ]

    async def llm(prompt: str, system_prompt: str) -> str:
        if "master synthesis" in system_prompt:
            return "# Team Report"
        return f"{system_prompt}: {prompt[:20]}"

    result = run(ae.MultiAgentTeam(agents, llm).chat("inspect pods", max_turns=1))
    assert result["final_answer"] == "# Team Report"
    assert [item["sender"] for item in result["discussion"]] == ["planner", "critic"]

    with pytest.raises(FileNotFoundError):
        ae.import_from_clones("definitely-missing-repo", "missing_module")


def test_run_agentic_smoke_script_success_path(monkeypatch, capsys):
    class FakeResponse:
        def __init__(self, payload=None, status_code: int = 200, lines=None) -> None:
            self.payload = payload or {}
            self.status_code = status_code
            self.text = json.dumps(self.payload)
            self.lines = lines or []

        def raise_for_status(self) -> None:
            if self.status_code >= 400:
                raise RuntimeError("bad response")

        def json(self):
            return self.payload

        def iter_lines(self, decode_unicode: bool = False):
            return iter(self.lines)

    post_calls: list[tuple[str, dict[str, Any] | None]] = []

    def fake_post(url: str, json=None, timeout: int = 0):
        post_calls.append((url, json))
        if url.endswith("/api/v1/agent/start"):
            return FakeResponse({"session_id": "s-1"})
        return FakeResponse({"ok": True})

    def fake_get(url: str, stream: bool = False, timeout: int = 0):
        if stream:
            lines = [
                "",
                'data: {"type":"plan","content":{"steps":["s1"],"thoughts":"t"}}',
                'data: {"type":"status","content":"running"}',
                'data: {"type":"thought","content":"thinking"}',
                'data: {"type":"tool_call","content":{"tool":"web_search","arguments":{"query":"x"}}}',
                'data: {"type":"tool_result","content":{"tool":"web_search","result":"' + ("x" * 310) + '"}}',
                'data: {"type":"reflection","content":{"success":true}}',
                'data: {"type":"ask_user","content":{"question":"Proceed?"}}',
                'data: {"type":"done","content":"finished"}',
            ]
            return FakeResponse(lines=lines)
        return FakeResponse({"final_report": "# Final"})

    monkeypatch.setattr(run_agentic_test.requests, "post", fake_post)
    monkeypatch.setattr(run_agentic_test.requests, "get", fake_get)
    monkeypatch.setattr(run_agentic_test.time, "sleep", lambda _seconds: None)

    run_agentic_test.main()

    output = capsys.readouterr().out
    assert "Agent session started" in output
    assert "Safety Sandbox Gate triggered" in output
    assert "FINAL EXECUTIVE AGENT REPORT" in output
    assert any(call[0].endswith("/api/v1/agent/respond/s-1") for call in post_calls)


def test_run_agentic_smoke_script_start_failure(monkeypatch, capsys):
    def fake_post(url: str, json=None, timeout: int = 0):
        raise RuntimeError("offline")

    monkeypatch.setattr(run_agentic_test.requests, "post", fake_post)
    with pytest.raises(SystemExit) as exc:
        run_agentic_test.main()

    assert exc.value.code == 1
    assert "Failed to start agent" in capsys.readouterr().out
