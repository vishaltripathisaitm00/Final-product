import type { IconName } from "./icons";

export interface RouteDef {
  path: string;
  label: string;
  short: string;
  icon: IconName;
  hint: string;
  kbd?: string;
}

export const routes: readonly RouteDef[] = [
  { path: "/dashboard", label: "Dashboard", short: "Sanctum", icon: "dashboard", hint: "Live cockpit", kbd: "g d" },
  { path: "/platforms", label: "Platforms", short: "Lattice", icon: "net", hint: "Connected systems", kbd: "g p" },
  { path: "/events", label: "Events", short: "Stream", icon: "events", hint: "Live signal stream", kbd: "g e" },
  { path: "/oracle", label: "Oracle", short: "Oracle", icon: "oracle", hint: "Ask & reflect", kbd: "g o" },
  { path: "/ai", label: "BrainCore", short: "AI", icon: "oracle", hint: "Local AI control", kbd: "g z" },
  { path: "/healings", label: "Healings", short: "Heal", icon: "heal", hint: "Self-healing kanban", kbd: "g h" },
  { path: "/security", label: "Security", short: "Secure", icon: "shield", hint: "Scans, secrets, risk", kbd: "g x" },
  { path: "/automation", label: "Automation", short: "Auto", icon: "automation", hint: "Runbooks & triggers", kbd: "g a" },
  { path: "/connectors", label: "Connectors", short: "Links", icon: "connector", hint: "Integrations & webhooks", kbd: "g c" },
  { path: "/governance", label: "Governance", short: "Gov", icon: "governance", hint: "RBAC, cost, compliance", kbd: "g v" },
  { path: "/assets", label: "Assets", short: "Assets", icon: "assets", hint: "Inventory & lifecycle", kbd: "g m" },
  { path: "/observability", label: "Observability", short: "Observe", icon: "observability", hint: "Metrics, logs, traces", kbd: "g b" },
  { path: "/incidents", label: "Incidents", short: "Incident", icon: "incident", hint: "On-call command", kbd: "g n" },
  { path: "/recovery", label: "Recovery", short: "DR", icon: "recovery", hint: "Backups & rollback", kbd: "g r" },
  { path: "/agents", label: "Agents", short: "Agents", icon: "agents", hint: "Policies & MCP", kbd: "g u" },
  { path: "/portal", label: "Portal", short: "Portal", icon: "portal", hint: "Catalog & templates", kbd: "g l" },
  { path: "/docs", label: "Docs", short: "Docs", icon: "docs", hint: "Architecture & YAML", kbd: "g w" },
  { path: "/devtools", label: "DevTools", short: "Dev", icon: "devtools", hint: "Debug, flags, errors", kbd: "g t" },
  { path: "/backend", label: "Backend", short: "Runtime", icon: "connector", hint: "Rust API bridge", kbd: "g y" },
  { path: "/rbac", label: "RBAC", short: "Access", icon: "shield", hint: "Users, roles, audit", kbd: "g q" },
  { path: "/sessions", label: "Sessions", short: "Sessions", icon: "sessions", hint: "Active operators", kbd: "g s" },
  { path: "/terminal", label: "Terminal", short: "Terminal", icon: "devtools", hint: "SSH · hardening · NĀRADA", kbd: "g j" },
  { path: "/keys", label: "Keys", short: "Keys", icon: "keys", hint: "API credentials", kbd: "g k" },
  { path: "/insights", label: "Insights", short: "Insights", icon: "insights", hint: "Trends & anomalies", kbd: "g i" },
  { path: "/settings", label: "Settings", short: "Settings", icon: "settings", hint: "Theme · motion · API", kbd: "g ," },
] as const;

export const findRoute = (pathname: string): RouteDef =>
  routes.find((r) => pathname.startsWith(r.path)) ?? routes[0]!;
