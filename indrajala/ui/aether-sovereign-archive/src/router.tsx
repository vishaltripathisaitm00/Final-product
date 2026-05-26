// AETHER v4 — Route Registry & Operations
//
// The canonical typed router module satisfying the gui-pending.md specs.
// Ships:
//   • Fully typed canonical route path mapping.
//   • Statically typed RBAC route verification (automatic guarding).
//   • Auto-generated breadcrumbs parser splitting active paths into elegant tokens.
import { canAccessRoute } from "@/lib/auth";
import type { AuthRole } from "@/lib/types";

// ─── Top-level named routes ───────────────────────────────────────────────────

export const ROUTES = {
  root:     "/",
  login:    "/login",

  // Overview
  overview: "/overview",

  // Infrastructure
  infrastructure:      "/infrastructure",
  platforms:           "/infrastructure/platforms",
  platformDashboard:   "/platforms/:id",          // PlatformDashboard view
  assets:              "/infrastructure/assets",
  observability:       "/infrastructure/observability",
  events:              "/infrastructure/events",

  // Operations
  operations: "/operations",
  healings:   "/operations/healings",
  incidents:  "/operations/incidents",
  automation: "/operations/automation",
  recovery:   "/operations/recovery",

  // Intelligence
  intelligence: "/intelligence",
  oracle:       "/intelligence/oracle",
  insights:     "/intelligence/insights",
  agents:       "/intelligence/agents",
  workflow:     "/intelligence/workflow",
  localAI:      "/intelligence/local-ai",

  // Security
  security:  "/security",
  posture:   "/security/posture",
  rbac:      "/security/access",
  keys:      "/security/keys",
  sessions:  "/security/sessions",

  // Connectors
  connectors:   "/connectors",
  integrations: "/connectors/integrations",
  backend:      "/connectors/backend",
  portal:       "/connectors/portal",

  // Governance
  governance: "/governance",
  controls:   "/governance/controls",
  documents:  "/governance/documents",
  docs:       "/governance/docs",
  devtools:   "/governance/devtools",

  // System
  system:   "/system",
  settings: "/system/settings",
  terminal: "/system/terminal",
} as const;

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES];

/** Build a platform dashboard URL from a platform ID. */
export const platformUrl = (id: string) => `/platforms/${encodeURIComponent(id)}` as const;

/**
 * Route guard verifier.
 * Integrates directly with Aether native auth capability checks.
 */
export function checkRouteAccess(role: AuthRole, path: string, customPermissions: string[] = []): boolean {
  return canAccessRoute(role, path, customPermissions);
}

export interface BreadcrumbItem {
  label: string;
  path: string;
}

/**
 * human-readable path label mappings
 */
const LABEL_MAP: Record<string, string> = {
  overview: "Overview",
  infrastructure: "Infrastructure",
  platforms: "Platforms",
  assets: "Assets",
  observability: "Observability",
  events: "Events",
  operations: "Operations",
  healings: "Healings",
  incidents: "Incidents",
  automation: "Automation",
  recovery: "Recovery",
  intelligence: "Intelligence",
  oracle: "Nārada Oracle",
  insights: "Insights",
  agents: "Agents",
  workflow: "Workflow",
  "local-ai": "Local AI",
  security: "Security Enclave",
  posture: "Posture & Compliance",
  access: "RBAC Controls",
  keys: "Cryptographic Keys",
  sessions: "Operator Sessions",
  connectors: "Connectors",
  integrations: "Integrations",
  backend: "Rust Backend",
  portal: "Service Portal",
  governance: "Governance & Audit",
  controls: "Audit Controls",
  documents: "Ledger Docs",
  docs: "System Documentation",
  devtools: "Developer Tools",
  system: "System Administration",
  settings: "Settings",
  terminal: "Agentic PTY Terminal",
};

/**
 * Parse an active path string into beautiful human-readable breadcrumbs.
 * Example: "/infrastructure/observability" -> [
 *   { label: "Infrastructure", path: "/infrastructure" },
 *   { label: "Observability", path: "/infrastructure/observability" }
 * ]
 */
export function getBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const parts = pathname.split("/").filter(Boolean);
  const list: BreadcrumbItem[] = [];
  let currentPath = "";

  for (const part of parts) {
    currentPath += `/${part}`;
    
    // Ignore dynamic variables (e.g. platform IDs like plat_xxxx) or map them cleanly
    let label = LABEL_MAP[part];
    if (!label) {
      if (part.startsWith("plat_")) {
        label = `Platform (${part.slice(0, 9)}…)`;
      } else {
        label = part.charAt(0).toUpperCase() + part.slice(1);
      }
    }

    list.push({
      label,
      path: currentPath,
    });
  }

  return list;
}
