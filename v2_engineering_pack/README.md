# Indrajala v2 Engineering Pack

This pack breaks the Indrajala master product vision into implementation-ready engineering files.

Indrajala is a governed autonomous neural operations platform that observes, learns, reasons, creates work, assigns multi-agent swarms, tests fixes in scalable sandboxes, requests approval, applies safely, watches recovery, rolls back if needed, and continuously improves platform health.

## Files

1. `architecture.md` — full system architecture and service boundaries.
2. `repo-reuse-map.md` — production-ready repositories, how to use them, what to fork, what to run as service, what to study.
3. `database-schema.sql` — initial PostgreSQL schema for cards, agents, workflows, sandboxes, knowledge, models, learning, audit.
4. `api-spec-openapi.yaml` — first OpenAPI contract for Indrajala APIs.
5. `agent-design.md` — multi-agent swarm design, agent roles, scaling, failover, self-correction.
6. `sandbox-design.md` — scalable sandbox execution fabric using Kubernetes Jobs, KEDA, gVisor/Kata/Firecracker path.
7. `kanban-plane-customization.md` — how to turn Plane into Indrajala Autonomous Kanban.
8. `temporal-workflows.md` — durable workflows for incident investigation, remediation, approval, rollback, learning.
9. `opa-policies.rego` — starter OPA policy rules for production safety.
10. `deployment-helm-plan.md` — deployment architecture, namespaces, Helm chart layout, scaling model.
11. `mvp-roadmap.md` — solo-developer phased execution roadmap.
12. `ai-builder-master-prompt.md` — final implementation prompt for an AI coding system or engineering agent.

## Implementation principle

Do not build everything from scratch. Use mature open-source systems as services and build Indrajala as the Rust-based neural control plane that connects, governs, and automates them.

## Critical safety principle

Indrajala must never allow an AI agent to directly mutate production without policy evaluation, risk scoring, audit logging, approval when needed, rollback plan, and post-action verification.
