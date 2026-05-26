"""
INDRAJĀLA Next-Gen Agent Engine.
Integrates premium architectural features from Pydantic AI, LangGraph, IronClaw, and AGENTS.md.
"""

from __future__ import annotations
import asyncio
import inspect
import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Callable, Type
from pydantic import BaseModel, Field, ValidationError

logger = logging.getLogger("indrajala.agent_engine")

# ==========================================
# 1. Pydantic-AI style Type-Safe Tool System
# ==========================================

class ToolDef(BaseModel):
    model_config = {"arbitrary_types_allowed": True}
    name: str
    description: str
    parameters_schema: Dict[str, Any]
    func: Callable
    # The pydantic model class describing this tool's arguments. Kept so
    # execute() can validate LLM-supplied arguments before invocation.
    params_model: Any = None

class ToolRegistry:
    def __init__(self):
        self.tools: Dict[str, ToolDef] = {}

    def register(self, name: str, description: str, params_model: Type[BaseModel]):
        def decorator(func: Callable):
            self.tools[name] = ToolDef(
                name=name,
                description=description,
                parameters_schema=params_model.model_json_schema(),
                func=func,
                params_model=params_model,
            )
            return func
        return decorator

    def get_tool_definitions(self) -> List[Dict[str, Any]]:
        return [
            {
                "name": t.name,
                "description": t.description,
                "parameters": t.parameters_schema
            }
            for t in self.tools.values()
        ]

    async def execute(self, name: str, arguments: Dict[str, Any]) -> str:
        # Smart normalization for local LLM hallucinations and tool formatting variations
        norm_name = name.lower().strip().replace("-", "_")
        if norm_name in {"kubectl", "platform_query", "top", "describe", "get", "delete", "create", "run", "apply"}:
            name = "platform_query"
            verb = norm_name if norm_name not in {"kubectl", "platform_query"} else ""
            cmd = ""
            if "command" in arguments:
                cmd = str(arguments["command"]).strip()
            elif "query" in arguments:
                cmd = str(arguments["query"]).strip()

            if verb:
                if cmd:
                    if not cmd.startswith("kubectl"):
                        if not cmd.startswith(verb):
                            cmd = f"kubectl {verb} {cmd}"
                        else:
                            cmd = f"kubectl {cmd}"
                    else:
                        if f" {verb} " not in cmd:
                            cmd = cmd.replace("kubectl", f"kubectl {verb}")
                else:
                    resource = arguments.get("resource") or arguments.get("type") or "pods"
                    res_name = arguments.get("name") or arguments.get("resource_name") or ""
                    cmd = f"kubectl {verb} {resource} {res_name}".strip()
            else:
                if cmd:
                    parts = cmd.split()
                    if len(parts) == 1:
                        v = parts[0]
                        resource = arguments.get("resource") or arguments.get("type") or "pods"
                        res_name = arguments.get("name") or arguments.get("resource_name") or ""
                        cmd = f"kubectl {v} {resource} {res_name}".strip()
                    else:
                        if not cmd.startswith("kubectl"):
                            cmd = f"kubectl {cmd}"
                else:
                    resource = arguments.get("resource") or arguments.get("type") or "pods"
                    res_name = arguments.get("name") or arguments.get("resource_name") or ""
                    cmd = f"kubectl get {resource} {res_name}".strip()

            ns = arguments.get("namespace")
            if ns and "-n" not in cmd and "--namespace" not in cmd:
                ns = str(ns).strip()
                if ns:
                    cmd = f"{cmd} -n {ns}"
            arguments = {"command": cmd}
        elif norm_name in {"search", "search_web", "google_search", "enterprise_kb_lookup", "kb_lookup", "kcs_lookup"}:
            name = "web_search"
        elif norm_name in {"fetch", "get_url"}:
            name = "fetch_url"
        elif norm_name in {"cluster_health_check", "health_check", "check_health", "clusterhealth", "cluster_status", "health"}:
            name = "cluster_health"
        elif norm_name in {"describe_event", "get_events", "list_events", "cluster_events"}:
            name = "describe_events"
        elif norm_name in {"create_manifest", "gen_manifest", "make_manifest", "manifest", "generate_yaml"}:
            name = "generate_manifest"

        if name not in self.tools:
            return f"Error: Tool '{name}' not found in registry. Available tools: {list(self.tools.keys())}"
        tool = self.tools[name]

        # Typed argument validation (pydantic-ai pattern). A malformed LLM
        # tool call is caught here and returned as a structured, model-
        # readable error so the agent can retry — instead of crashing
        # opaquely inside the tool body.
        if tool.params_model is not None:
            try:
                validated = tool.params_model(**(arguments or {}))
                arguments = validated.model_dump()
            except ValidationError as ve:
                problems = "; ".join(
                    f"{'.'.join(str(p) for p in e.get('loc', []))}: {e.get('msg', e.get('type', 'invalid'))}"
                    for e in ve.errors()
                ) or "unknown"
                props = tool.parameters_schema.get("properties", {})
                return (
                    f"ToolArgumentError: arguments for '{name}' failed schema validation [{problems}]. "
                    f"Expected arguments: {json.dumps(props)}. "
                    f"Retry '{name}' with a corrected JSON arguments object."
                )
            except TypeError as te:
                return (
                    f"ToolArgumentError: arguments for '{name}' must be a JSON object ({te}). "
                    f"Retry with arguments shaped like: {json.dumps(tool.parameters_schema.get('properties', {}))}."
                )

        try:
            if inspect.iscoroutinefunction(tool.func):
                return await tool.func(**arguments)
            else:
                return tool.func(**arguments)
        except Exception as e:
            logger.error("Failed to execute tool %s: %s", name, e)
            return f"Error executing tool '{name}': {str(e)}"

# ============================================
# 2. IronClaw style Security & Sandbox Auditor
# ============================================
class SafetyAuditResult(BaseModel):
    safe: bool
    risk_score: float  # 0.0 (perfectly safe) to 1.0 (extremely risky/destructive)
    warnings: List[str]
    hitl_required: bool
    reason: Optional[str] = None

class SafetySandboxAuditor:
    """
    IronClaw style airtight security sandbox check.
    Interprets and audits tool commands, codes, or queries before execution.
    Prevents command injection, RBAC privilege escalation, and critical namespace modifications.
    """
    
    @staticmethod
    def audit_tool_call(tool_name: str, arguments: Dict[str, Any], allow_live: bool = False) -> SafetyAuditResult:
        warnings = []
        risk_score = 0.0
        hitl_required = False
        
        # 1. Audit Sandbox Python Execution
        if tool_name == "sandbox_execute":
            code = str(arguments.get("code", ""))
            
            # Static analysis checks for sandbox isolation breaches
            dangerous_patterns = [
                (r"import\s+(os|sys|subprocess|shutil|socket|pty|ctypes|urllib|requests|httpx)", "Direct OS/Process/Network imports are strictly prohibited"),
                (r"(eval|exec)\(", "Dynamic compilation primitives detected"),
                (r"rm\s+-rf", "Destructive deletion command signature detected"),
                (r"open\(|with\s+open", "Raw filesystem modification attempt"),
                (r"\.\./", "Directory traversal attempt (..) detected"),
                (r"chmod|chown", "Filesystem permission modification attempt"),
            ]
            for pattern, reason in dangerous_patterns:
                if re.search(pattern, code):
                    warnings.append(reason)
                    risk_score = max(risk_score, 0.95)
                    hitl_required = True
                    
        # 2. Audit Platform Kubernetes Query
        elif tool_name == "platform_query":
            command = str(arguments.get("command", "")).strip()
            command_lower = command.lower()
            
            # Prevent Command Injection attacks (logical operators and chaining)
            injection_patterns = [
                (r";", "Command separator (;) detected"),
                (r"&&", "Logical AND command chaining (&&) detected"),
                (r"\|\|", "Logical OR command chaining (||) detected"),
                (r"\|", "Pipe command redirect (|) detected"),
                (r"\$\(.*\)|\`.*\`", "Subshell command execution detected"),
            ]
            for pattern, reason in injection_patterns:
                if re.search(pattern, command):
                    warnings.append(f"Security Policy Blocked: {reason}")
                    risk_score = max(risk_score, 1.0)
                    hitl_required = True
            
            # Audit Kubernetes Namespace Target & Verbs
            # Mutating action verbs
            mutating_verbs = ["delete", "create", "apply", "patch", "replace", "scale", "expose", "edit", "run"]
            is_mutating = any(verb in command_lower.split() for verb in mutating_verbs)
            
            # Critical System Namespaces
            critical_namespaces = ["kube-system", "kube-public", "kube-node-lease", "openshift-", "default"]
            targets_critical_ns = any(f"-n {ns}" in command_lower or f"--namespace={ns}" in command_lower or f"--namespace {ns}" in command_lower for ns in critical_namespaces)
            
            if is_mutating:
                if targets_critical_ns:
                    warnings.append("Critical: Mutating actions targeting core system namespaces are strictly restricted")
                    risk_score = max(risk_score, 1.0)
                    hitl_required = True
                else:
                    warnings.append("Warning: Mutating platform state change command detected")
                    risk_score = max(risk_score, 0.6)
                    # Moderate-risk mutation on a non-critical namespace. If
                    # the operator already authorized live execution we don't
                    # re-prompt; otherwise the HITL gate stands.
                    hitl_required = hitl_required or not allow_live
            
            # Enforce read-only permission whitelist on non-approved platform queries
            read_only_verbs = ["get", "describe", "logs", "list", "top", "explain"]
            has_read_only = any(verb in command_lower.split() for verb in read_only_verbs)
            if not has_read_only and not is_mutating:
                warnings.append("Command does not conform to permitted RBAC operations")
                risk_score = max(risk_score, 0.4)
                hitl_required = True

        # 3. Overall enforcement
        if risk_score >= 0.5 and not allow_live:
            hitl_required = True
            warnings.append("Environment Safety Compliance: Live modifications require manual operator approval")

        return SafetyAuditResult(
            safe=risk_score < 0.95,
            risk_score=risk_score,
            warnings=warnings,
            hitl_required=hitl_required,
            reason="Operator approval required due to strict blast radius and sandboxed compliance gates." if hitl_required else None
        )

# ================================================
# 3. AGENTS.md High-Retention Memory & Truncator
# ================================================

class SmartMemoryManager:
    """
    Enforces the exact context-retention guidelines in AGENTS.md:
    1. Immutable Intent Lock (Tier 1)
    2. Compact Deterministic Tool Ledger (Tier 2)
    3. Smart In-Memory Truncation (Tier 3)
    """
    
    @staticmethod
    def squeeze_volatile_output(text: str, max_chars: int = 2048) -> str:
        """
        AGENTS.md Guideline 3: Smart Volatile Truncation.
        If logs exceed threshold, keeps error/warning signals and the last 30 lines.
        """
        if not text or len(text) <= max_chars:
            return text
            
        lines = text.splitlines()
        
        # Keep lines containing signal keywords
        signals = []
        signal_keywords = ["error", "exception", "fatal", "warning", "fail", "panic", "critical"]
        for idx, line in enumerate(lines):
            if any(kw in line.lower() for kw in signal_keywords):
                signals.append(f"[Line {idx+1}] {line.strip()}")
                if len(signals) >= 15:  # Cap signals to keep ledger readable
                    break
                    
        # Keep the last 30 lines (tail)
        tail = [l.strip() for l in lines[-30:]]
        
        squeezed_parts = [
            f"[squeezed volatile output: {len(text)} chars originally]"
        ]
        if signals:
            squeezed_parts.append("CRITICAL SIGNAL SCAN:")
            squeezed_parts.extend(signals)
        squeezed_parts.append(f"TAIL TRACE (Last {len(tail)} lines):")
        squeezed_parts.extend(tail)
        
        return "\n".join(squeezed_parts)

    @staticmethod
    def build_tool_ledger(events: List[Dict[str, Any]]) -> str:
        """
        AGENTS.md Guideline 2: Deterministic Action Ledger.
        Builds a compact YAML-like trace of all tool runs so the agent never enters infinite loops.
        """
        entries: List[Dict[str, Any]] = []
        pending_by_tool: Dict[str, List[int]] = {}

        for ev in events:
            if ev["type"] == "tool_call":
                call = ev["content"]
                tool_name = call.get("tool")
                args = call.get("arguments") or {}
                entries.append({
                    "tool": tool_name,
                    "arguments": args,
                    "result": "Awaiting execution",
                })
                pending_by_tool.setdefault(str(tool_name), []).append(len(entries) - 1)
            elif ev["type"] == "tool_result":
                result = ev["content"]
                tool_name = str(result.get("tool"))
                pending = pending_by_tool.get(tool_name) or []
                if not pending:
                    continue
                entry_idx = pending.pop(0)
                res_val = str(result.get("result") or "")
                res_lower = res_val.lower()
                entries[entry_idx]["result"] = (
                    "Failed/Warning"
                    if any(marker in res_lower for marker in ("error", "failed", "warning", "exception", "fatal"))
                    else "Success"
                )

        if not entries:
            return ""

        ledger = ["Tool Execution History:"]
        for step, entry in enumerate(entries, start=1):
            args_str = json.dumps(entry["arguments"], sort_keys=True)
            args_compact = args_str if len(args_str) <= 120 else f"{args_str[:120]}..."
            ledger.append(
                f"  - Step {step}: tool={entry['tool']} args={args_compact} -> {entry['result']}"
            )
        return "\n".join(ledger)

# =========================================================
# 3.5. Proxy-Aware Documentation & KB Fetcher (Air-Gap Safe)
# =========================================================

class ProxyDocFetcher:
    """
    An enterprise-ready KB & documentation client that reads network proxy configs
    (HTTP_PROXY, HTTPS_PROXY, NO_PROXY) to safely fetch official Red Hat OpenShift,
    Kubernetes, and other platform manuals/KCs in strictly disconnected/isolated environments.
    """
    # Process-level circuit breakers. Once a remote KB endpoint proves
    # unreachable (404 / DNS / proxy block) we stop hammering it for the
    # rest of the process and serve the built-in offline handbook instead.
    # This kills the repeated WARNING spam and per-anomaly network latency.
    _kcs_unavailable: bool = False
    _k8s_unavailable: bool = False

    def __init__(self, custom_proxy: Optional[str] = None):
        import os
        self.proxy = custom_proxy or os.getenv("HTTPS_PROXY") or os.getenv("HTTP_PROXY") or os.getenv("http_proxy") or os.getenv("https_proxy")
        
    def _get_client(self) -> httpx.AsyncClient:
        import httpx
        if self.proxy:
            logger.info("Initializing httpx.AsyncClient with proxy: %s", self.proxy)
            return httpx.AsyncClient(proxies={"http://": self.proxy, "https://": self.proxy}, verify=False)
        else:
            logger.info("Initializing httpx.AsyncClient without proxy (direct connection)")
            return httpx.AsyncClient()

    async def fetch_redhat_kcs(self, query: str) -> str:
        """
        Fetches official Red Hat OpenShift Knowledge Centered Support (KCS) articles
        via the configured enterprise proxy.
        """
        import urllib.parse
        # Circuit breaker — endpoint already proven unreachable this run.
        if ProxyDocFetcher._kcs_unavailable:
            return self.get_offline_remedy(query)
        client = self._get_client()
        # Search query format for portal
        search_url = f"https://access.redhat.com/hydra/rest/search/sources/portal-kcs/content?q={urllib.parse.quote(query)}"
        try:
            async with client as c:
                resp = await c.get(search_url, timeout=10)
                if resp.status_code == 200:
                    data = resp.json()
                    docs = data.get("docs", [])
                    if not docs:
                        return f"No official Red Hat KCS documents found for query: '{query}'."

                    results = [f"Found {len(docs)} Red Hat OpenShift KCS Articles for: '{query}'"]
                    for idx, doc in enumerate(docs[:3]):
                        title = doc.get("title", "No Title")
                        kcs_id = doc.get("kcsId", "Unknown ID")
                        summary = doc.get("summary", "No Summary")
                        results.append(f"KCS {kcs_id}: {title}\nSummary: {summary}\nURL: https://access.redhat.com/solutions/{kcs_id}\n")
                    return "\n".join(results)
                else:
                    # Endpoint not reachable in this environment (air-gapped,
                    # auth-walled, or moved). Trip the breaker and serve the
                    # offline handbook for the rest of the session.
                    ProxyDocFetcher._kcs_unavailable = True
                    logger.info(
                        "Red Hat KCS portal unavailable (HTTP %s) — switching to the built-in offline remedy handbook for this session.",
                        resp.status_code,
                    )
                    return self.get_offline_remedy(query)
        except Exception as e:
            ProxyDocFetcher._kcs_unavailable = True
            logger.info("Red Hat KCS portal unreachable (%s) — using the built-in offline remedy handbook for this session.", e)
            return self.get_offline_remedy(query)

    async def fetch_k8s_docs(self, query: str) -> str:
        """
        Queries official Kubernetes documentation pages via the configured enterprise proxy.
        """
        import urllib.parse
        if ProxyDocFetcher._k8s_unavailable:
            return self.get_offline_remedy(query)
        client = self._get_client()
        search_url = f"https://kubernetes.io/search/?q={urllib.parse.quote(query)}"
        try:
            async with client as c:
                resp = await c.get(search_url, timeout=10)
                if resp.status_code == 200:
                    return f"Successfully fetched Kubernetes Doc search results for: '{query}'. Refer to https://kubernetes.io/search/?q={query}"
                else:
                    ProxyDocFetcher._k8s_unavailable = True
                    logger.info(
                        "Kubernetes docs unavailable (HTTP %s) — switching to the built-in offline remedy handbook for this session.",
                        resp.status_code,
                    )
                    return self.get_offline_remedy(query)
        except Exception as e:
            ProxyDocFetcher._k8s_unavailable = True
            logger.info("Kubernetes docs unreachable (%s) — using the built-in offline remedy handbook for this session.", e)
            return self.get_offline_remedy(query)

    def get_offline_remedy(self, query: str) -> str:
        """
        Strict fallback: Returns built-in premium troubleshooting manuals
        when the external proxy is unreachable or fully blocked.
        """
        q = query.lower()
        if "crashloopbackoff" in q:
            return (
                "--- OFFLINE OPENSHIFT / K8S REMEDY MANUAL: CrashLoopBackOff ---\n"
                "Description: Pod starts, fails, and restarts repeatedly.\n"
                "Diagnostics Steps:\n"
                "  1. Run 'kubectl logs <pod-name> --previous' to capture prior exit signals and stdout.\n"
                "  2. Run 'kubectl describe pod <pod-name>' to inspect status events, exit codes, and readiness probes.\n"
                "Common Fixes:\n"
                "  - Exit Code 137: Out of Memory (OOM). Increase resource memory limits.\n"
                "  - Exit Code 1: Application config or missing secrets/configmaps. Mount required configs.\n"
                "  - Liveness probe failure: Verify that endpoint is responsive or extend initialDelaySeconds.\n"
            )
        elif "oomkilled" in q or "137" in q:
            return (
                "--- OFFLINE OPENSHIFT / K8S REMEDY MANUAL: OOMKilled (Exit Code 137) ---\n"
                "Description: Container exceeded its RAM limit and was terminated by the OS Out-Of-Memory Killer.\n"
                "Remediation:\n"
                "  - Edit Pod/Deployment specs to allocate higher limits: resources.limits.memory.\n"
                "  - Optimize the application runtime (e.g., set JVM flags like -XX:MaxRAMPercentage if using Java)."
            )
        elif "imagepullbackoff" in q or "errimagepull" in q:
            return (
                "--- OFFLINE OPENSHIFT / K8S REMEDY MANUAL: ImagePullBackOff / ErrImagePull ---\n"
                "Description: Container image cannot be retrieved from the registry.\n"
                "Remediation:\n"
                "  - In disconnected environments (e.g. SBI clusters), verify that the image path points to the local internal corporate registry (e.g., Quay/Harbor) rather than Docker Hub.\n"
                "  - Ensure cluster image pull secrets (imagePullSecrets) are correctly defined and populated."
            )
        return (
            f"--- OFFLINE REFERENCE GUIDE ---\n"
            f"Topic: {query}\n"
            f"Recommendations:\n"
            f"  - Audit pods via: kubectl get pods -n <namespace>\n"
            f"  - Inspect failing logs and describe events to pinpoint config or resource limits mismatch."
        )

# ==========================================
# 4. LangGraph style Stateful Workflow Graph
# ==========================================

# Termination guards — bound the agent so a small CPU-hosted model cannot
# spin forever. MAX_PLAN_STEPS caps the planner's opening plan; the Cascade
# critic stops injecting self-correction steps once the plan reaches
# MAX_TOTAL_STEPS, after which the run proceeds straight to synthesis.
# MAX_STEP_ITERS bounds the in-step ReAct loop (tool calls per single step).
MAX_PLAN_STEPS = 10
MAX_TOTAL_STEPS = 16
MAX_STEP_ITERS = 3

class WorkflowState(BaseModel):
    objective: str
    steps: List[str] = []
    current_step_idx: int = 0
    history: List[Dict[str, Any]] = []
    plan_thoughts: str = ""
    success: bool = False
    final_report: Optional[str] = None
    # Per-step self-evaluation scores (0-100) from the Critic node.
    quality_scores: List[int] = []

class WorkflowGraph:
    """
    A LangGraph-style workflow coordinator with Planner, Operator, Critic, and Synthesizer nodes.
    """
    def __init__(self, agent_llm_callable: Callable, tool_registry: ToolRegistry,
                 allow_live: bool = False, memory_recall: Optional[Callable] = None,
                 enable_team: bool = False):
        self.llm_call = agent_llm_callable
        self.registry = tool_registry
        # When the operator explicitly authorized live execution we skip the
        # HITL prompt for moderate-risk mutations (critical-namespace and
        # injection attempts still gate unconditionally).
        self.allow_live = allow_live
        # Optional callable(objective) -> str returning relevant past
        # resolutions from the episodic memory store. May be sync or async.
        self.memory_recall = memory_recall
        # When True, a specialist panel (infra / security / cost) debates
        # the objective before planning and seeds the planner.
        self.enable_team = enable_team

    @staticmethod
    async def _maybe_await(value: Any) -> Any:
        """Await a value if it is awaitable; otherwise return it as-is."""
        if inspect.isawaitable(value):
            return await value
        return value

    async def _gather_priors(self, state: WorkflowState, log_callback: Callable) -> str:
        """
        Collect pre-planning context: episodic memory of past resolutions
        (mente pattern) plus, optionally, a specialist-panel debate
        (autogen MultiAgentTeam pattern). Both are best-effort — a failure
        here never blocks the run.
        """
        parts: List[str] = []

        # Cross-run episodic memory recall.
        if self.memory_recall is not None:
            try:
                recalled = await self._maybe_await(self.memory_recall(state.objective))
                if recalled and str(recalled).strip():
                    parts.append("RELEVANT PAST RESOLUTIONS (episodic memory):\n" + str(recalled).strip())
                    log_callback("status", "Node [Memory]: Recalled prior episodic resolutions for this objective.")
            except Exception as e:
                logger.warning("Episodic memory recall skipped: %s", e)

        # Specialist-panel pre-debate.
        if self.enable_team:
            try:
                specialists = [
                    AgentMember(name="InfraSpecialist", role="Kubernetes/infrastructure",
                                system_prompt="You are a Kubernetes and platform infrastructure expert. Focus on workloads, scaling, networking, and deployment correctness."),
                    AgentMember(name="SecuritySpecialist", role="security & compliance",
                                system_prompt="You are a security expert. Focus on RBAC, secrets, blast radius, and safe execution boundaries."),
                    AgentMember(name="CostSpecialist", role="cost & efficiency",
                                system_prompt="You are a cost-optimization expert. Focus on right-sizing, idle waste, and resource efficiency."),
                ]
                log_callback("status", "Node [Panel]: Specialist panel (infra / security / cost) debating the objective...")
                team = MultiAgentTeam(specialists, self.llm_call)
                result = await team.chat(state.objective, max_turns=1)
                consensus = str(result.get("final_answer") or "").strip()
                if consensus:
                    parts.append("SPECIALIST PANEL CONSENSUS:\n" + consensus)
            except Exception as e:
                logger.warning("Specialist panel debate skipped: %s", e)

        return "\n\n".join(parts)
        
    async def run(self, state: WorkflowState, log_callback: Callable[[str, Any], None], hitl_wait_callback: Callable[[str], Any]) -> WorkflowState:
        # Priors: episodic memory recall + optional specialist-panel debate.
        prior_context = await self._gather_priors(state, log_callback)
        # Node 1: Planner
        state = await self.planner_node(state, log_callback, prior_context)
        
        # Step Loop through planned tasks
        while state.current_step_idx < len(state.steps):
            step = state.steps[state.current_step_idx]
            log_callback("status", f"Initiating Node [Operator]: Step {state.current_step_idx + 1}/{len(state.steps)}")
            
            # Node 2: Operator (decides action, runs safety audit, executes tool)
            state = await self.operator_node(state, step, log_callback, hitl_wait_callback)
            
            # Node 3: Critic (reflects and decides if retry or proceed)
            state = await self.critic_node(state, step, log_callback)
            
            state.current_step_idx += 1
            
        # Node 4: Synthesizer
        state = await self.synthesizer_node(state, log_callback)
        return state

    async def planner_node(self, state: WorkflowState, log_callback: Callable, prior_context: str = "") -> WorkflowState:
        log_callback("status", "Executing Node [Planner]: Generating step-by-step resolution plan")
        context_block = f"\n{prior_context}\n" if prior_context else ""
        prompt = (
            f"Objective: {state.objective}\n"
            f"{context_block}\n"
            f"Available Tools:\n" +
            "\n".join([f"- {t['name']}: {t['description']}" for t in self.registry.get_tool_definitions()]) + "\n\n"
            f"Use the past resolutions and specialist consensus above (if any) to inform the plan.\n"
            f"Output EXACTLY a JSON object with keys:\n"
            f"\"steps\": [list of strings],\n"
            f"\"thoughts\": \"planning reasoning\"\n"
        )
        try:
            resp = await self.llm_call(prompt)
            parsed = self.extract_json(resp)
            if parsed and "steps" in parsed:
                # Cap the opening plan — a verbose small model will otherwise
                # propose a 20-30 step plan that never finishes on CPU.
                state.steps = [str(s) for s in parsed["steps"]][:MAX_PLAN_STEPS]
                state.plan_thoughts = parsed.get("thoughts", "Plan initialized.")
            else:
                raise ValueError("Bad json")
        except Exception:
            state.steps = [
                f"Verify requirements and target context for: {state.objective}",
                "Execute diagnostic verification tests",
                "Synthesize healing and audit reports"
            ]
            state.plan_thoughts = "Failed to parse planning JSON; fell back to safe defaults."
            
        log_callback("plan", {"steps": state.steps, "thoughts": state.plan_thoughts})
        return state

    async def operator_node(self, state: WorkflowState, step: str, log_callback: Callable, hitl_wait_callback: Callable) -> WorkflowState:
        """
        Real in-step ReAct loop (langgraph / pydantic-ai pattern).

        The operator iterates tool calls for THIS step — act, observe,
        decide, act again — until the model declares the step goal met or
        MAX_STEP_ITERS is reached. Every tool call still passes the
        IronClaw safety audit and the HITL gate. A ToolArgumentError from
        the typed validator is fed straight back so the next iteration can
        self-correct the malformed call.
        """
        for iteration in range(1, MAX_STEP_ITERS + 1):
            # Inject memory ledger & absolute intent lock details
            ledger_text = SmartMemoryManager.build_tool_ledger(state.history)
            history_summary = []
            for ev in state.history[-8:]:
                if ev["type"] in {"tool_call", "tool_result", "reflection"}:
                    history_summary.append(f"{ev['type']}: {json.dumps(ev['content'])}")
            history_text = "\n".join(history_summary)

            prompt = (
                f"PRIMARY USER INTENT (LOCKED): {state.objective}\n"
                f"CURRENT STEP GOAL: {step}\n"
                f"STEP ITERATION: {iteration} of {MAX_STEP_ITERS}\n\n"
                f"{ledger_text}\n\n"
                f"Recent Actions Log:\n{history_text}\n\n"
                f"Decide the next action for THIS step. If the observations above "
                f"already satisfy the step goal, set step_complete=true and "
                f"tool_name=\"none\". Otherwise choose ONE tool to run next.\n"
                f"Output EXACTLY a JSON object containing:\n"
                f"\"thoughts\": \"reasoning\",\n"
                f"\"step_complete\": true or false,\n"
                f"\"tool_name\": \"registered_tool_name or none\",\n"
                f"\"arguments\": {{ ... }}\n"
            )

            try:
                resp = await self.llm_call(prompt)
                parsed = self.extract_json(resp)
                if not parsed or "tool_name" not in parsed:
                    raise ValueError()
                tool_name = str(parsed["tool_name"])
                args = parsed.get("arguments") or {}
                thoughts = parsed.get("thoughts", "")
                step_complete = parsed.get("step_complete") is True
            except Exception:
                # Iteration 1 parse failure -> safe web query. Later
                # iterations -> treat the step as done rather than loop blind.
                if iteration == 1:
                    tool_name = "web_search"
                    args = {"query": step}
                    thoughts = "Falling back to safe web query due to parse anomaly."
                    step_complete = False
                else:
                    log_callback("thought", "Operator could not parse a follow-up action; treating step as complete.")
                    break

            log_callback("thought", thoughts)

            # Model declared the step satisfied — exit the in-step ReAct loop.
            if step_complete or tool_name.lower() in {"none", "", "noop", "finish", "done"}:
                log_callback("status", f"Node [Operator]: Step goal satisfied after {iteration - 1} tool call(s).")
                break

            # IronClaw Safety Sandbox check
            audit = SafetySandboxAuditor.audit_tool_call(tool_name, args, allow_live=self.allow_live)
            if audit.hitl_required:
                log_callback("status", "Node [Operator] blocked by Safety Sandbox Gate. Awaiting human validation.")
                log_callback("ask_user", {"question": f"Safety Warning: {', '.join(audit.warnings)}. Proceed?"})
                # Pause and wait for HITL approval
                operator_override = await hitl_wait_callback(f"Safety gate trigger: {', '.join(audit.warnings)}")
                log_callback("tool_result", {"tool": "operator_approval", "result": f"Operator feedback: {operator_override}"})
                if any(k in operator_override.lower() for k in ("yes", "approve", "proceed")):
                    log_callback("status", "Safety check bypassed by authorized operator action.")
                else:
                    log_callback("status", "Operation cancelled by operator.")
                    state.history.append({"type": "tool_result", "content": {"tool": tool_name, "result": "Cancelled by safety auditor / operator."}})
                    break

            # Record + execute the tool call
            state.history.append({"type": "tool_call", "content": {"tool": tool_name, "arguments": args}})
            log_callback("tool_call", {"tool": tool_name, "arguments": args})

            res_raw = await self.registry.execute(tool_name, args)

            # AGENTS.md Guideline 3: Smart Volatile Squeezing
            res_squeezed = SmartMemoryManager.squeeze_volatile_output(res_raw, max_chars=2048)
            state.history.append({"type": "tool_result", "content": {"tool": tool_name, "result": res_squeezed}})
            log_callback("tool_result", {"tool": tool_name, "result": res_squeezed})

            # Anomaly (CrashLoop, OOM, registry pull, command failure) ->
            # enrich with the Red Hat / Kubernetes remedy handbook. The
            # fetcher is circuit-broken so an unreachable portal costs
            # nothing after the first attempt.
            res_lower = res_squeezed.lower()
            anomaly_keywords = ["crashloop", "oomkilled", "errimagepull", "imagepullbackoff", "failed", "error", "warning"]
            if any(kw in res_lower for kw in anomaly_keywords):
                log_callback("status", "System anomaly detected — consulting the Red Hat / Kubernetes remedy handbook...")
                try:
                    fetcher = ProxyDocFetcher()
                    search_terms = f"{tool_name} "
                    if tool_name == "platform_query":
                        search_terms += str(args.get("command", ""))
                    kb_keywords = " ".join([w for w in search_terms.replace("-", " ").replace("_", " ").split() if len(w) > 3][:6])
                    kb_results = await fetcher.fetch_redhat_kcs(kb_keywords)
                    state.history.append({
                        "type": "tool_result",
                        "content": {
                            "tool": "enterprise_kb_lookup",
                            "result": f"[Ingested Red Hat KCS / Kubernetes remedy handbook]:\n{kb_results}",
                        },
                    })
                    log_callback("tool_result", {
                        "tool": "enterprise_kb_lookup",
                        "result": f"Loaded remedy guidance for: '{kb_keywords[:40]}...'",
                    })
                except Exception as doc_err:
                    logger.warning("Dynamic KB fetch skipped: %s", doc_err)

        return state

    async def critic_node(self, state: WorkflowState, step: str, log_callback: Callable) -> WorkflowState:
        log_callback("status", "Executing Node [Critic]: Reflection and quality auditing")
        
        # Get last result
        last_result = "No actions taken."
        for ev in reversed(state.history):
            if ev["type"] == "tool_result":
                last_result = json.dumps(ev["content"])
                break
                
        prompt = (
            f"Step Goal: {step}\n"
            f"Action Outcome:\n{last_result[:1500]}\n\n"
            f"Evaluate whether the step goal was met, and rate the quality of "
            f"the outcome from 0 (useless / wrong / fabricated) to 100 "
            f"(complete, verified by real tool results). "
            f"Output EXACTLY a JSON object containing:\n"
            f"\"thoughts\": \"eval details\",\n"
            f"\"success\": true or false,\n"
            f"\"quality_score\": 0 to 100,\n"
            f"\"remediation_required\": true or false\n"
        )
        try:
            resp = await self.llm_call(prompt)
            parsed = self.extract_json(resp)
            if parsed:
                log_callback("reflection", parsed)
                state.success = parsed.get("success") is True

                # Self-eval scoring. A low quality score on a step the model
                # did NOT already flag for remediation still warrants one
                # corrective pass — the model often rates its own weak work
                # honestly even when it forgot to set remediation_required.
                try:
                    quality_score = int(parsed.get("quality_score", 100))
                except (TypeError, ValueError):
                    quality_score = 100
                quality_score = max(0, min(100, quality_score))
                state.quality_scores.append(quality_score)
                if quality_score < 55 and parsed.get("remediation_required") is not True:
                    log_callback("status", f"Node [Critic]: Low self-eval score ({quality_score}/100) — flagging a corrective pass.")
                    parsed["remediation_required"] = True

                # A security-policy block is a hard constraint, not a fault to
                # self-heal. Retrying it — or "fixing the policy" — just loops
                # and burns the whole step budget. Record it and move on.
                blocked = any(
                    marker in last_result.lower()
                    for marker in (
                        "not permitted",
                        "security policy",
                        "security violation",
                        "blocked by safety",
                        "cancelled by safety",
                        "cancelled by operator",
                        "operation cancelled",
                    )
                )
                if blocked:
                    log_callback("status", "Node [Critic]: Action blocked by a security policy — recorded as a constraint, not retried.")
                    state.success = True

                # Dynamic Self-Healing Remediation (Cascade style!)
                # Bounded by MAX_TOTAL_STEPS so a failing step can't drive an
                # ever-growing plan that never reaches the synthesizer.
                if parsed.get("remediation_required") is True and not blocked:
                    remaining_budget = MAX_TOTAL_STEPS - len(state.steps)
                    if remaining_budget <= 0:
                        log_callback(
                            "status",
                            "Node [Critic]: Self-correction step budget exhausted — proceeding to final synthesis without further re-planning.",
                        )
                    else:
                        log_callback("status", "Node [Critic]: Remediation required! Initiating autonomous self-correction re-planning...")
                        remediation_prompt = (
                            f"Objective: {state.objective}\n"
                            f"Failed Step Goal: {step}\n"
                            f"Failure Outcome: {last_result[:1000]}\n\n"
                            f"Provide 1 to 3 concrete remediation steps that fix this failure "
                            f"WITHIN existing permissions. Hard rules:\n"
                            f"- Do NOT propose weakening, updating, or bypassing any security policy.\n"
                            f"- Do NOT repeat a tool or verb that was already rejected.\n"
                            f"- Prefer permitted read-only diagnostics (kubectl get/describe/logs).\n"
                            f"Output EXACTLY a JSON object containing:\n"
                            f"\"remediation_steps\": [\"step 1\", \"step 2\"]\n"
                        )
                        rem_resp = await self.llm_call(remediation_prompt)
                        rem_parsed = self.extract_json(rem_resp)
                        if rem_parsed and "remediation_steps" in rem_parsed:
                            # Clamp to the remaining step budget.
                            new_steps = [str(s) for s in rem_parsed["remediation_steps"]][:remaining_budget]
                            log_callback("status", f"Node [Critic]: Dynamically injected {len(new_steps)} self-correction steps: {new_steps}")

                            # Prepend the new steps after the current index
                            insert_idx = state.current_step_idx + 1
                            for s in reversed(new_steps):
                                state.steps.insert(insert_idx, f"[Self-Correction] {s}")
        except Exception as e:
            logger.warning("Critic dynamic remediation failed: %s", e)
            state.success = True  # Graceful recovery
            
        return state

    async def synthesizer_node(self, state: WorkflowState, log_callback: Callable) -> WorkflowState:
        log_callback("status", "Executing Node [Synthesizer]: Compiling final production report")

        # Self-eval roll-up — average of the Critic's per-step quality
        # scores, so the operator sees a calibrated confidence number.
        if state.quality_scores:
            avg_quality = round(sum(state.quality_scores) / len(state.quality_scores))
            log_callback("status", f"Node [Synthesizer]: Run self-eval quality = {avg_quality}/100 across {len(state.quality_scores)} step(s).")
        else:
            avg_quality = None

        history_summary = []
        for ev in state.history:
            if ev["type"] in {"plan", "thought", "tool_call", "tool_result", "reflection"}:
                history_summary.append(f"{ev['type']}: {json.dumps(ev['content'])}")
        history_text = "\n".join(history_summary)
        
        quality_line = (
            f"Self-evaluation: average step-quality score {avg_quality}/100.\n\n"
            if avg_quality is not None else ""
        )
        prompt = (
            f"Objective: {state.objective}\n\n"
            f"{quality_line}"
            f"Step-by-step actions — tool calls and their REAL results:\n{history_text[:4000]}\n\n"
            f"Write a production-grade executive summary and audit report in polished, "
            f"high-density Markdown.\n\n"
            f"State the self-evaluation quality score in the Outcome section.\n"
            f"STRICT TRUTHFULNESS RULES — this is an audit document, not marketing:\n"
            f"- Report ONLY what the tool results above actually confirm.\n"
            f"- If a tool result contains 'not permitted', 'Security Policy', 'Security "
            f"Violation', 'Error', 'not found', or 'failed', that action FAILED — never "
            f"describe a failed or blocked action as completed or successful.\n"
            f"- Do NOT claim any resource was created, deployed, updated, scaled, or "
            f"deleted unless a tool result explicitly confirms it succeeded.\n"
            f"- If the objective was not fully achieved, say so plainly: list exactly "
            f"what was blocked, why, and the concrete next action the operator must take.\n"
            f"- A precise 'partially completed / blocked by policy' report is correct and "
            f"valuable. A fabricated 'success' report is a critical failure of this system.\n"
            f"Include sections: Outcome, What Succeeded, What Was Blocked / Failed, "
            f"Operator Next Actions, Recommendations."
        )
        try:
            state.final_report = await self.llm_call(prompt)
        except Exception as e:
            state.final_report = f"# Operational Execution Report\n\nFailed compilation: {e}"
            
        return state

    def extract_json(self, text: str) -> Optional[Dict[str, Any]]:
        try:
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                return json.loads(match.group(0))
        except Exception:
            pass
        return None

# ===============================================
# 5. Multi-Agent Team Orchestrator (AutoGen style)
# ===============================================

class AgentMember(BaseModel):
    name: str
    role: str
    system_prompt: str

class MultiAgentTeam:
    """
    A native, 100% inbuilt AutoGen-style round-robin group chat.
    Does not require any external packages or APIs. Runs entirely in-process.
    """
    def __init__(self, agents: List[AgentMember], llm_call: Callable):
        self.agents = agents
        self.llm_call = llm_call

    async def chat(self, objective: str, max_turns: int = 2) -> Dict[str, Any]:
        discussion = []
        context = f"Primary Objective: {objective}\n\n"
        
        for turn in range(max_turns):
            for agent in self.agents:
                prompt = (
                    f"{context}"
                    f"You are {agent.name} ({agent.role}).\n"
                    f"Discussion so far:\n" + 
                    "\n".join([f"[{msg['sender']}]: {msg['content']}" for msg in discussion]) + "\n\n"
                    f"Contribute your next response to solve the objective. Output your contribution directly."
                )
                response = await self.llm_call(prompt, agent.system_prompt)
                discussion.append({
                    "sender": agent.name,
                    "content": response
                })
                
        # Synthesize final answer based on discussion
        synth_prompt = (
            f"Objective: {objective}\n\n"
            f"Discussion history between specialists:\n" + 
            "\n".join([f"[{msg['sender']}]: {msg['content']}" for msg in discussion]) + "\n\n"
            f"Synthesize the discussion into a single coherent plan and final report. Output in Markdown."
        )
        final_answer = await self.llm_call(synth_prompt, "You are a master synthesis coordinator.")
        
        return {
            "discussion": discussion,
            "final_answer": final_answer
        }

# ====================================================
# 6. Dynamic Clone Import Bridge (Air-Gap Repository Inheritance)
# ====================================================

def import_from_clones(repo_name: str, module_name: str) -> Any:
    """
    Dynamically loads and imports modules directly from the cloned repositories
    in '/home/vistripa/github-llm'. Enables your product to inherit and execute
    their exact codebases without external PyPI downloads or active internet connections.
    
    Usage:
        browser_use = import_from_clones("browser-use", "browser_use")
        pydantic_ai = import_from_clones("pydantic-ai", "pydantic_ai")
    """
    import sys
    import os
    import importlib
    
    repo_path = f"/home/vistripa/github-llm/{repo_name}"
    if not os.path.exists(repo_path):
        raise FileNotFoundError(f"Cloned repository '{repo_name}' not found at {repo_path}")
        
    # Append the main repository root and nested source folders to sys.path
    if repo_path not in sys.path:
        sys.path.insert(0, repo_path)
        
    # Standard nested directories (e.g. src/ or sub-folders)
    src_path = os.path.join(repo_path, "src")
    if os.path.exists(src_path) and src_path not in sys.path:
        sys.path.insert(0, src_path)
        
    try:
        module = importlib.import_module(module_name)
        logger.info("Successfully imported '%s' dynamically from cloned repository '%s'", module_name, repo_name)
        return module
    except Exception as e:
        logger.error("Failed to import '%s' from cloned repository '%s': %s", module_name, repo_name, e)
        raise
