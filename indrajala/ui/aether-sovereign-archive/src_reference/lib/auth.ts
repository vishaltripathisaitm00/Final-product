import type { AuthRole, PermissionDef } from "./types";

export const ROLE_ORDER: AuthRole[] = [
  "viewer",
  "auditor",
  "operator",
  "devops_admin",
  "infra_admin",
  "security_admin",
  "admin",
  "super_admin",
  "custom",
];

export const roleLabels: Record<AuthRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  security_admin: "Security Admin",
  infra_admin: "Infrastructure Admin",
  devops_admin: "DevOps Admin",
  operator: "Operator",
  viewer: "Viewer",
  auditor: "Auditor",
  custom: "Custom",
};

export const roleDescriptions: Record<AuthRole, string> = {
  super_admin: "Unrestricted system, RBAC, security, AI, and backend action access.",
  admin: "Workspace-wide operations, platforms, automation, and healing control.",
  security_admin: "Security posture, scans, remediation approval, and audit review.",
  infra_admin: "Platform connectivity, assets, backups, rollback, and GitOps.",
  devops_admin: "Automation, connectors, deployment workflows, and portal operations.",
  operator: "Day-two operations with guarded mutation access.",
  viewer: "Read-only access to operational panels.",
  auditor: "Audit, security, and evidence-focused read-only access.",
  custom: "User-defined permission set.",
};

export const defaultPermissions: PermissionDef[] = [
  { id: "dashboard_view", name: "View Dashboard", description: "Access the live command dashboard.", category: "dashboard", actions: ["view"] },
  { id: "platforms_view", name: "View Platforms", description: "Inspect connected platforms and health.", category: "platforms", actions: ["view"] },
  { id: "platforms_manage", name: "Manage Platforms", description: "Connect, sync, and disconnect platforms.", category: "platforms", actions: ["view", "create", "edit", "delete"] },
  { id: "events_view", name: "View Events", description: "Read live runtime events and acknowledgements.", category: "events", actions: ["view"] },
  { id: "events_ack", name: "Acknowledge Events", description: "Acknowledge runtime events.", category: "events", actions: ["edit"] },
  { id: "oracle_view", name: "Use Oracle", description: "Ask Nārada/Oracle questions.", category: "oracle", actions: ["view", "create"] },
  { id: "healing_view", name: "View Healings", description: "Read healing plans and execution state.", category: "healing", actions: ["view"] },
  { id: "healing_execute", name: "Execute Healings", description: "Create, approve, or advance healing plans.", category: "healing", actions: ["create", "approve"] },
  { id: "security_view", name: "View Security", description: "Read scans, findings, and security posture.", category: "security", actions: ["view"] },
  { id: "security_manage", name: "Manage Security", description: "Run scans and change security controls.", category: "security", actions: ["create", "edit", "approve"] },
  { id: "automation_view", name: "View Automation", description: "Read workflows and execution history.", category: "automation", actions: ["view"] },
  { id: "automation_manage", name: "Manage Automation", description: "Toggle workflows and run automations.", category: "automation", actions: ["create", "edit"] },
  { id: "connectors_view", name: "View Connectors", description: "Read integrations and webhooks.", category: "connectors", actions: ["view"] },
  { id: "connectors_manage", name: "Manage Connectors", description: "Create or edit integrations and webhooks.", category: "connectors", actions: ["create", "edit", "delete"] },
  { id: "governance_view", name: "View Governance", description: "Read controls, compliance, SLA, and costs.", category: "governance", actions: ["view"] },
  { id: "governance_manage", name: "Manage Governance", description: "Collect evidence and change control ownership.", category: "governance", actions: ["create", "edit"] },
  { id: "assets_view", name: "View Assets", description: "Read inventory and lifecycle state.", category: "assets", actions: ["view"] },
  { id: "assets_manage", name: "Manage Assets", description: "Register assets and update ownership metadata.", category: "assets", actions: ["create", "edit"] },
  { id: "observability_view", name: "View Observability", description: "Read metrics, traces, logs, and SLOs.", category: "observability", actions: ["view"] },
  { id: "observability_manage", name: "Manage Observability", description: "Open RCA work and tune signal routing.", category: "observability", actions: ["create", "edit"] },
  { id: "incidents_view", name: "View Incidents", description: "Read incident state and responders.", category: "incidents", actions: ["view"] },
  { id: "incidents_manage", name: "Manage Incidents", description: "Declare and resolve incidents.", category: "incidents", actions: ["create", "edit"] },
  { id: "backups_view", name: "View Backups", description: "Read backups, restores, and rollback state.", category: "recovery", actions: ["view"] },
  { id: "backups_manage", name: "Manage Backups", description: "Create backup, restore, and rollback jobs.", category: "recovery", actions: ["create", "edit"] },
  { id: "agents_view", name: "View Agents", description: "Read agent policies and MCP status.", category: "agents", actions: ["view"] },
  { id: "agents_manage", name: "Manage Agents", description: "Toggle agent policies and modes.", category: "agents", actions: ["edit"] },
  { id: "portal_view", name: "View Portal", description: "Read catalog, templates, and scorecards.", category: "portal", actions: ["view"] },
  { id: "portal_manage", name: "Manage Portal", description: "Request services and update portal catalog entries.", category: "portal", actions: ["create", "edit"] },
  { id: "docs_view", name: "View Docs", description: "Read architecture, diagrams, runbooks, and YAML.", category: "docs", actions: ["view"] },
  { id: "docs_manage", name: "Manage Docs", description: "Generate, review, and publish documentation.", category: "docs", actions: ["create", "edit"] },
  { id: "devtools_view", name: "View DevTools", description: "Read flags and diagnostics.", category: "devtools", actions: ["view"] },
  { id: "devtools_manage", name: "Manage DevTools", description: "Toggle feature flags and debug controls.", category: "devtools", actions: ["edit"] },
  { id: "backend_view", name: "View Backend", description: "Read Rust backend bridge resources.", category: "backend", actions: ["view"] },
  { id: "backend_actions", name: "Run Backend Actions", description: "Run guarded Rust backend control-plane actions.", category: "backend", actions: ["create", "approve"] },
  { id: "sessions_view", name: "View Sessions", description: "Read operator session activity.", category: "sessions", actions: ["view"] },
  { id: "sessions_manage", name: "Manage Sessions", description: "Revoke active operator sessions.", category: "sessions", actions: ["edit"] },
  { id: "keys_view", name: "View Keys", description: "Read API credential inventory.", category: "keys", actions: ["view"] },
  { id: "keys_manage", name: "Manage Keys", description: "Create, rotate, and revoke API credentials.", category: "keys", actions: ["create", "edit", "delete"] },
  { id: "rbac_view", name: "View RBAC", description: "Read users, roles, permissions, and audit logs.", category: "admin", actions: ["view"] },
  { id: "rbac_manage", name: "Manage RBAC", description: "Create users, update roles, and manage custom roles.", category: "admin", actions: ["create", "edit", "delete", "admin"] },
  { id: "settings_view", name: "View Settings", description: "Read local UI and endpoint settings.", category: "settings", actions: ["view"] },
  { id: "settings_manage", name: "Manage Settings", description: "Change UI preferences and endpoint settings.", category: "settings", actions: ["edit"] },
  { id: "audit_view", name: "View Audit", description: "Read audit logs and RBAC changes.", category: "audit", actions: ["view", "export"] },
];

export const rolePermissions: Record<AuthRole, string[]> = {
  super_admin: ["*"],
  admin: [
    "dashboard_view", "platforms_view", "platforms_manage", "events_view", "events_ack", "oracle_view",
    "healing_view", "healing_execute", "security_view", "automation_view", "automation_manage",
    "connectors_view", "connectors_manage", "governance_view", "governance_manage", "assets_view", "assets_manage", "observability_view", "observability_manage",
    "incidents_view", "incidents_manage", "backups_view", "backups_manage", "agents_view", "agents_manage",
    "portal_view", "portal_manage", "docs_view", "docs_manage", "devtools_view", "backend_view", "backend_actions", "sessions_view",
    "sessions_manage", "keys_view", "keys_manage", "settings_view", "settings_manage",
  ],
  security_admin: ["dashboard_view", "events_view", "oracle_view", "security_view", "security_manage", "governance_view", "governance_manage", "observability_view", "incidents_view", "docs_view", "audit_view", "rbac_view", "settings_view"],
  infra_admin: ["dashboard_view", "platforms_view", "platforms_manage", "events_view", "oracle_view", "healing_view", "healing_execute", "assets_view", "assets_manage", "observability_view", "observability_manage", "backups_view", "backups_manage", "backend_view", "docs_view", "settings_view"],
  devops_admin: ["dashboard_view", "platforms_view", "events_view", "oracle_view", "healing_view", "automation_view", "automation_manage", "connectors_view", "connectors_manage", "incidents_view", "incidents_manage", "backups_view", "portal_view", "portal_manage", "docs_view", "docs_manage", "settings_view"],
  operator: ["dashboard_view", "platforms_view", "events_view", "events_ack", "oracle_view", "healing_view", "healing_execute", "security_view", "automation_view", "observability_view", "incidents_view", "backups_view", "agents_view", "portal_view", "docs_view", "settings_view"],
  viewer: ["dashboard_view", "platforms_view", "events_view", "oracle_view", "healing_view", "security_view", "automation_view", "connectors_view", "governance_view", "assets_view", "observability_view", "incidents_view", "backups_view", "agents_view", "portal_view", "docs_view", "settings_view"],
  auditor: ["dashboard_view", "events_view", "security_view", "governance_view", "backups_view", "docs_view", "rbac_view", "audit_view", "settings_view"],
  custom: [],
};

export const routePermissions: Record<string, string> = {
  "/dashboard": "dashboard_view",
  "/platforms": "platforms_view",
  "/events": "events_view",
  "/oracle": "oracle_view",
  "/ai": "oracle_view",
  "/ai/control": "oracle_view",
  "/ai/training": "oracle_view",
  "/ai/multimodal": "oracle_view",
  "/healings": "healing_view",
  "/security": "security_view",
  "/automation": "automation_view",
  "/connectors": "connectors_view",
  "/governance": "governance_view",
  "/assets": "assets_view",
  "/observability": "observability_view",
  "/incidents": "incidents_view",
  "/recovery": "backups_view",
  "/agents": "agents_view",
  "/portal": "portal_view",
  "/docs": "docs_view",
  "/devtools": "devtools_view",
  "/backend": "backend_view",
  "/sessions": "sessions_view",
  "/terminal": "sessions_view",
  "/keys": "keys_view",
  "/insights": "dashboard_view",
  "/rbac": "rbac_view",
  "/settings": "settings_view",
};

export function normalizeRole(value: unknown): AuthRole {
  const raw = String(value ?? "viewer").toLowerCase().replace(/\s+/g, "_");
  if (raw.includes("super")) return "super_admin";
  if (raw === "admin") return "admin";
  if (raw.includes("security")) return "security_admin";
  if (raw.includes("infra")) return "infra_admin";
  if (raw.includes("devops")) return "devops_admin";
  if (raw.includes("operator")) return "operator";
  if (raw.includes("audit")) return "auditor";
  if (raw.includes("custom")) return "custom";
  return "viewer";
}

export function hasPermission(role: AuthRole, permission: string, customPermissions: string[] = []) {
  const permissions = role === "custom" ? customPermissions : rolePermissions[role];
  return permissions.includes("*") || permissions.includes(permission);
}

export function canAccessRoute(role: AuthRole, path: string, customPermissions: string[] = []) {
  const permission = routePermissions[path];
  return !permission || hasPermission(role, permission, customPermissions);
}

export function firstAllowedPath(role: AuthRole, customPermissions: string[] = []) {
  return Object.entries(routePermissions).find(([, permission]) => hasPermission(role, permission, customPermissions))?.[0] ?? "/dashboard";
}
