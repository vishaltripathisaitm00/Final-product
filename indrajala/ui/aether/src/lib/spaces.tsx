// AETHER — Space model.
//
// The product's information architecture is eight Spaces. Each Space groups a
// set of working views as sub-tabs, so the Rail carries 8 entries instead of
// 25. Adding/moving a view means editing this file only — routing, the Rail,
// and RBAC gating are all generated from `spaces`.

import { lazy } from "react";
import type { ReactElement } from "react";
import type { IconName } from "./icons";

const Dashboard = lazy(() => import("@/views/Dashboard").then((m) => ({ default: m.Dashboard })));
const Platforms = lazy(() => import("@/views/Platforms").then((m) => ({ default: m.Platforms })));
const Events = lazy(() => import("@/views/Events").then((m) => ({ default: m.Events })));
const Oracle = lazy(() => import("@/views/Oracle").then((m) => ({ default: m.Oracle })));
const Healings = lazy(() => import("@/views/Healings").then((m) => ({ default: m.Healings })));
const Sessions = lazy(() => import("@/views/Sessions").then((m) => ({ default: m.Sessions })));
const Terminal = lazy(() => import("@/views/Terminal"));
const Keys = lazy(() => import("@/views/Keys").then((m) => ({ default: m.Keys })));
const Insights = lazy(() => import("@/views/Insights").then((m) => ({ default: m.Insights })));
const Settings = lazy(() => import("@/views/Settings").then((m) => ({ default: m.Settings })));
const BackendControl = lazy(() => import("@/views/BackendControl").then((m) => ({ default: m.BackendControl })));
const BrainCore = lazy(() => import("@/views/BrainCore").then((m) => ({ default: m.BrainCore })));
const Documents = lazy(() => import("@/views/Documents").then((m) => ({ default: m.Documents })));
const WorkflowCanvas = lazy(() => import("@/components/workflow/WorkflowCanvas").then((m) => ({ default: m.WorkflowCanvas })));
const RBAC = lazy(() => import("@/views/RBAC").then((m) => ({ default: m.RBAC })));
const Agents = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Agents })));
const Assets = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Assets })));
const Automation = lazy(() => import("@/components/automation/AutomationPanel").then((m) => ({ default: m.AutomationPanel })));
const Connectors = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Connectors })));
const DevTools = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.DevTools })));
const Docs = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Docs })));
const Governance = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Governance })));
const Incidents = lazy(() => import("@/views/IncidentsView").then((m) => ({ default: m.IncidentsView })));
const Observability = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Observability })));
const Portal = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Portal })));
const Recovery = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Recovery })));
const Security = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Security })));

export interface SpaceTab {
  /** URL segment under the Space, e.g. `observability`. */
  key: string;
  label: string;
  element: ReactElement;
  /** True when the tab hosts its own nested `<Routes>` (needs a splat route). */
  splat?: boolean;
}

export interface SpaceDef {
  key: string;
  path: string;
  label: string;
  icon: IconName;
  hint: string;
  kbd: string;
  /** RBAC permission gating the whole Space. */
  permission: string;
  tabs: SpaceTab[];
}

export const spaces: readonly SpaceDef[] = [
  {
    key: "overview",
    path: "/overview",
    label: "Overview",
    icon: "dashboard",
    hint: "Live command cockpit",
    kbd: "g o",
    permission: "dashboard_view",
    tabs: [{ key: "cockpit", label: "Cockpit", element: <Dashboard /> }],
  },
  {
    key: "infrastructure",
    path: "/infrastructure",
    label: "Infrastructure",
    icon: "net",
    hint: "Platforms, assets, signals",
    kbd: "g i",
    permission: "platforms_view",
    tabs: [
      { key: "platforms", label: "Platforms", element: <Platforms /> },
      { key: "assets", label: "Assets", element: <Assets /> },
      { key: "observability", label: "Observability", element: <Observability /> },
      { key: "events", label: "Events", element: <Events /> },
    ],
  },
  {
    key: "operations",
    path: "/operations",
    label: "Operations",
    icon: "automation",
    hint: "Healing, incidents, runbooks",
    kbd: "g p",
    permission: "healing_view",
    tabs: [
      { key: "healings", label: "Healings", element: <Healings /> },
      { key: "incidents", label: "Incidents", element: <Incidents /> },
      { key: "automation", label: "Automation", element: <Automation /> },
      { key: "recovery", label: "Recovery", element: <Recovery /> },
    ],
  },
  {
    key: "intelligence",
    path: "/intelligence",
    label: "Intelligence",
    icon: "oracle",
    hint: "Oracle, insights, local AI",
    kbd: "g a",
    permission: "oracle_view",
    tabs: [
      { key: "oracle", label: "Oracle", element: <Oracle /> },
      { key: "insights", label: "Insights", element: <Insights /> },
      { key: "agents", label: "Agents", element: <Agents /> },
      { key: "workflow", label: "Workflow", element: <WorkflowCanvas /> },
      { key: "local-ai", label: "Local AI", element: <BrainCore /> },
    ],
  },
  {
    key: "security",
    path: "/security",
    label: "Security",
    icon: "shield",
    hint: "Posture, access, credentials",
    kbd: "g s",
    permission: "security_view",
    tabs: [
      { key: "posture", label: "Posture", element: <Security /> },
      { key: "access", label: "Access (RBAC)", element: <RBAC /> },
      { key: "keys", label: "Keys", element: <Keys /> },
      { key: "sessions", label: "Sessions", element: <Sessions /> },
    ],
  },
  {
    key: "connectors",
    path: "/connectors",
    label: "Connectors",
    icon: "connector",
    hint: "Integrations & runtime bridge",
    kbd: "g c",
    permission: "connectors_view",
    tabs: [
      { key: "integrations", label: "Integrations", element: <Connectors /> },
      { key: "backend", label: "Backend", element: <BackendControl /> },
      { key: "portal", label: "Portal", element: <Portal /> },
    ],
  },
  {
    key: "governance",
    path: "/governance",
    label: "Governance",
    icon: "governance",
    hint: "Controls, docs, dev tools",
    kbd: "g g",
    permission: "governance_view",
    tabs: [
      { key: "controls", label: "Controls", element: <Governance /> },
      { key: "documents", label: "Doc Engine", element: <Documents /> },
      { key: "docs", label: "Docs", element: <Docs /> },
      { key: "devtools", label: "DevTools", element: <DevTools /> },
    ],
  },
  {
    key: "system",
    path: "/system",
    label: "System",
    icon: "settings",
    hint: "Settings & terminal",
    kbd: "g y",
    permission: "settings_view",
    tabs: [
      { key: "settings", label: "Settings", element: <Settings /> },
      { key: "terminal", label: "Terminal", element: <Terminal /> },
    ],
  },
] as const;

/** Redirects from every legacy top-level path to its new Space/tab location. */
export const legacyRedirects: Record<string, string> = {
  "/dashboard": "/overview",
  "/platforms": "/infrastructure/platforms",
  "/assets": "/infrastructure/assets",
  "/observability": "/infrastructure/observability",
  "/events": "/infrastructure/events",
  "/healings": "/operations/healings",
  "/incidents": "/operations/incidents",
  "/automation": "/operations/automation",
  "/recovery": "/operations/recovery",
  "/oracle": "/intelligence/oracle",
  "/insights": "/intelligence/insights",
  "/agents": "/intelligence/agents",
  "/rbac": "/security/access",
  "/keys": "/security/keys",
  "/sessions": "/security/sessions",
  "/backend": "/connectors/backend",
  "/portal": "/connectors/portal",
  "/docs": "/governance/docs",
  "/devtools": "/governance/devtools",
  "/settings": "/system/settings",
  "/terminal": "/system/terminal",
};

export const findSpace = (pathname: string): SpaceDef =>
  spaces.find((s) => pathname.startsWith(s.path)) ?? spaces[0]!;
