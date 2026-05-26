# INDRAJALA · AETHER GUI Concept

Devin/AETHER is the only GUI concept for Indrajala. It replaces the older classic and HoloNova directions as a single implementation-ready operator surface for login, RBAC, telemetry, backend control, healing, sessions, keys, insights, and oracle workflows.

## Product Intent

AETHER is a calm, dark-first command cockpit: dense enough for operators, readable enough for long sessions, and visually distinctive without becoming decorative. The experience should feel like an expert operations tool, not a landing page.

Core principles:

- One concept: all new GUI work extends Devin/AETHER; do not introduce competing shells, themes, or visual languages.
- Operator first: every primary element must either navigate, explain state, expose data, or trigger a safe action.
- Dark by default: use layered dark surfaces, semantic color, strong focus states, and theme-aware tokens.
- Data is inspectable: charts, KPIs, tables, feeds, and status indicators must expose labels, units, time ranges, and empty/error states.
- Motion guides attention: animation is short, reversible, and disabled under reduced-motion preferences.

## Layout

Desktop uses a persistent cockpit frame:

```text
top bar: brand · breadcrumb · global search · status · theme · profile
left rail: primary navigation icons and labels
main workspace: current route, charts, tables, cards, and work queues
right drawer: selected record, actions, audit trail, oracle context
command bar: API health, latency, queue depth, quick oracle input
```

Primary routes:

- Dashboard: health summary, KPI tiles, capacity gauges, recent events, top platforms.
- Platforms: searchable platform grid/table with status, owner, type, and health.
- Events: filterable live stream with severity, source, timestamp, and detail drawer.
- Oracle: prompt composer, provider/model controls, response, sources, suggested actions.
- Healings: workflow board from detected to restored, with action state and audit trail.
- Security, Automation, Connectors, Governance, Assets, Observability, Incidents, Recovery, Agents, Portal, Docs, DevTools: shared domain workspaces with consistent search, filters, records, safe actions, and detail modals.
- Backend Control: Rust bridge resources, backend action registry, guarded JSON action console.
- RBAC: users, default roles, custom roles, permission matrix, audit trail, and security policy.
- Sessions: active sessions table, operator presence, age distribution, revocation actions.
- Keys: API key inventory, reveal/rotate/revoke controls, fingerprints, scopes.
- Insights: trends, anomalies, cohort comparisons, exportable chart/table pairs.
- Settings: theme, density, motion, telemetry endpoint, language, integration settings.

## Tokens

Use CSS custom properties as the source of truth. Tailwind or component styles may reference them, but component code should not hard-code theme colors.

### Color

Dark mode is the default and follows Apple HIG guidance for layered dark appearances: elevated surfaces are visibly distinct from the base canvas and content keeps sufficient contrast.

| Token | Value | Use |
| --- | --- | --- |
| `--bg-canvas` | `#05070d` | app background |
| `--bg-shell` | `#090d18` | structural shell |
| `--bg-panel` | `#101626` | panels and cards |
| `--bg-elevated` | `#172033` | drawers, menus, overlays |
| `--border-subtle` | `rgba(148, 163, 184, 0.16)` | default borders |
| `--border-focus` | `#7dd3fc` | focus ring and active affordance |
| `--text-primary` | `#f4f7fb` | headings, key values |
| `--text-secondary` | `#c8d1df` | body |
| `--text-muted` | `#8d99ad` | secondary metadata |
| `--accent-primary` | `#60a5fa` | primary actions |
| `--accent-oracle` | `#a78bfa` | oracle and wisdom affordances |
| `--accent-healing` | `#34d399` | positive healing state |
| `--status-info` | `#38bdf8` | info |
| `--status-success` | `#22c55e` | healthy/restored |
| `--status-warning` | `#f59e0b` | degraded |
| `--status-danger` | `#f43f5e` | critical/error |

Light mode is supported with the same token names, but it is secondary. Use tinted near-white surfaces, dark text, and the same semantic status mapping.

### Spacing, Radius, Density

Adopt an Atlassian-style 8px spacing foundation with smaller steps for tight data UI:

- Space scale: `2, 4, 8, 12, 16, 24, 32, 40, 48, 64`.
- Radius scale: `4, 6, 8, 12, 999`.
- Cards and panels use `8px` radius unless an existing component needs less.
- Compact density reduces vertical padding by one step; comfortable density increases it by one step.

### Typography

- UI: `Inter`, `Sora`, system sans.
- Data/IDs: `JetBrains Mono`, `SFMono-Regular`, monospace.
- Minimum body size: `14px`; minimum metadata size: `12px`.
- Do not use viewport-scaled font sizes.
- Use numeric tabular figures for KPIs, charts, timestamps, latency, and counts.

### Elevation

Use surface color, border, and a restrained shadow together. Avoid decorative glow as a primary structure cue.

- Level 0: canvas/shell.
- Level 1: panels and cards.
- Level 2: sticky bars, popovers, menus.
- Level 3: right drawer, modals, command palette.

## Component Inventory

Required primitives:

- `Button`, `IconButton`, `LinkButton`
- `Input`, `Textarea`, `SearchInput`, `Select`, `SegmentedControl`
- `Switch`, `Checkbox`, `Slider`, `Tooltip`
- `Chip`, `StatusPill`, `Badge`
- `Tabs`, `Breadcrumb`, `Pagination`
- `Panel`, `MetricTile`, `DataTable`, `EmptyState`, `ErrorState`
- `Sparkline`, `Gauge`, `RingMeter`, `ChartFrame`
- `TopBar`, `Rail`, `CommandBar`, `CommandPalette`
- `Drawer`, `Modal`, `Toast`
- `OracleComposer`, `OracleResponse`
- `PlatformCard`, `EventRow`, `HealingCard`, `SessionRow`, `KeyRow`
- `LoginShell`, `RoleMatrix`, `UserRoleEditor`, `BackendActionConsole`

Every interactive component needs visible hover, active, disabled, loading, focus, empty, and error states.

Transient forms and consoles are always centered above the whole app through the shared `Modal` primitive. They must not anchor to a route, drawer, card, page bottom, or transformed animation container. This applies to backend action console, connect platform, healing plan, RBAC user and role editors, API key creation, and all shared domain workspace create/detail forms.

## Panel Map

| Panel | Primary Content | Main Actions | Drawer Context |
| --- | --- | --- | --- |
| Dashboard | KPIs, gauges, recent stream, platform health | refresh, ask oracle, open platform/event | selected KPI, platform, event |
| Platforms | grid/table, filters, health status | bind, mute, inspect, heal | platform overview, activity, incidents |
| Events | live feed, filters, severity chart | acknowledge, mute source, open oracle | event detail, related platform, timeline |
| Oracle | prompt, provider, response, sources | ask, retry, save, run suggested command | query history, cited entities |
| Healings | workflow board/table | create, approve, execute, verify | healing plan, logs, rollback |
| Backend | Rust resources, bridge health, action registry | inspect, run guarded action | action result, bridge detail |
| RBAC | users, roles, permission matrix, audit | create user, edit role, create custom role | user, role, audit entry |
| Domain workspaces | records, filters, search, domain metrics | create/stage, toggle, resolve, inspect | selected record and evidence |
| Sessions | operators, devices, age, scopes | revoke, extend, inspect | session identity and activity |
| Keys | key table, scopes, fingerprints | reveal, rotate, revoke, create | key detail, usage, audit |
| Insights | trends, anomalies, chart/table pairs | filter, export, compare | selected insight and evidence |
| Settings | preferences and integration settings | save, test endpoint, reset local UI | setting help and validation |

## Live Intelligence

- Nārada live queries should answer infrastructure questions from currently visible BFF data before falling back to offline/demo oracle text. Initial supported domains are platform counts, event/alert summaries, active incidents, healing plans, sessions, and operational health summaries.
- Nārada must support multimodal operator input in the GUI: typed questions, file attachments, microphone dictation, and speak-back output. Text-like attachments are extracted into the prompt context; image and binary attachments are preserved as metadata until the vision/OCR backend path is enabled.
- The top-bar notification dispatcher is derived from the enriched event taxonomy. It should show actionable WARN/ERROR items, preserve the source event, open the shared detail drawer, and link back to the Events workspace.
- Event records must carry stable metadata for `event_type`, `category`, `recommended_action`, and `priority` so future correlation panels, webhooks, and notification channels can reuse the same classification.
- Empty live states must be explicit and useful: no dangling labels, empty punctuation, or hidden call-to-action when adapters are not connected yet.

## Authentication And RBAC

Authentication is a first-class route, not a hidden overlay. The login screen presents the AETHER brand, animated network backdrop, password reveal, and demo role entry points for local development.

Default roles:

- `super_admin`: unrestricted system, RBAC, backend, security, AI, and settings control.
- `admin`: workspace operations, platforms, automation, healing, incidents, keys, sessions, and backend actions.
- `security_admin`: security, governance, audit, and evidence-focused access.
- `infra_admin`: platform, asset, observability, backup, and backend inspection access.
- `devops_admin`: automation, connectors, incidents, portal, docs, and delivery workflows.
- `operator`: guarded day-two operations such as events and healing.
- `viewer`: read-only operational visibility.
- `auditor`: audit, governance, docs, and evidence visibility.
- `custom`: permission-array driven visibility.

Route visibility, command palette results, rail items, top-bar profile target, mutation buttons, table actions, drawer actions, modal access, and BFF mutation endpoints must all consult the same permission model. Read-only users should see inspect/detail affordances, while create, delete, revoke, rotate, run, acknowledge, resolve, toggle, and backend action controls are hidden or disabled unless the role grants the matching manage permission.

## Data Visualization

Use IBM Carbon data visualization principles:

- Every chart has a title, unit, time range, legend when needed, and paired table or accessible data summary.
- Color never carries meaning alone; pair status color with text, icon, shape, or pattern.
- Preserve consistent semantic status colors across charts, tables, chips, and drawers.
- Gridlines, axes, and ticks should clarify scale without dominating the panel.
- Tooltips are keyboard reachable or mirrored in selected-row/detail content.

## Responsive Behavior

| Width | Behavior |
| --- | --- |
| `>= 1440px` | full rail, main workspace, optional persistent right drawer |
| `1024-1439px` | rail remains, drawer overlays content |
| `768-1023px` | rail compacts to icons, command bar reduces to status and quick input |
| `< 768px` | rail becomes menu drawer, content stacks, right drawer becomes full-screen sheet |

Touch targets must be at least `44px` on mobile and `36px` on desktop-dense controls. Tables must degrade to stacked records or horizontally scroll within their panel, never overflow the viewport.

## Accessibility

- Meet WCAG 2.2 AA contrast for text, controls, and meaningful chart marks.
- Provide visible `2px` focus rings with `2px` offset using `--border-focus`.
- Support keyboard navigation for rail, tabs, tables, drawers, modals, toasts, and command palette.
- `Esc` closes transient UI; `Enter`/`Space` activates controls; arrow keys navigate menus/tabs where expected.
- Use `aria-live` only for important status updates; avoid noisy live regions for fast event streams.
- Respect `prefers-color-scheme`, `prefers-reduced-motion`, and user density settings.
- Do not rely on color alone for status. Use labels such as `Healthy`, `Degraded`, `Critical`, `Running`, `Restored`.

## Animation Rules

Use motion as feedback and spatial continuity, inspired by Apple HIG motion guidance and Atlassian motion foundations.

- Micro interactions: `120-180ms`, hover/focus/color/icon transitions.
- Panel/drawer transitions: `220-320ms`, opacity plus small translate.
- Route transitions: `180-240ms`, fade and `4-8px` movement.
- Toasts and command palette: `160-240ms`.
- Avoid infinite motion except subtle loading/progress indicators.
- Under reduced motion, remove parallax, animated backgrounds, counter tweening, route movement, and spring effects; keep instant state changes.
- Prefer transform and opacity animations. Do not animate layout-heavy properties.

## Implementation Notes

- Keep the GUI implementation inside `ui/`.
- The concept document is the decision source; component and route work should link back here when design questions arise.
- State should be explicit: loading, stale, empty, degraded API, unauthorized, and offline all need first-class UI.
- Data fetching should be cancellable on route leave and avoid duplicate polling loops.
- Local mock data is allowed for demos, but it must match the production API shape.
- The BFF should forward user bearer tokens to the Rust backend when available, and fall back to local development auth only when the backend route is unavailable.
- Shared modals must be rendered at document-body level to avoid route animation transforms changing their position.

## Cleanup And Migration Rule

Devin/AETHER is the sole GUI direction. Do not add new GUI concept files, alternate shell names, or replacement visual systems. Existing older GUI artifacts may remain for history until a deliberate migration removes them, but active design, documentation, and implementation should point to `ui/AETHER_GUI_CONCEPT.md` and the AETHER app. Any cleanup must be non-destructive unless explicitly requested: no file removals, no broad rewrites, and no edits outside `ui/` for GUI concept work.

## References

- Apple Human Interface Guidelines, Dark Mode: https://developer.apple.com/design/human-interface-guidelines/dark-mode
- Apple Human Interface Guidelines, Color: https://developer.apple.com/design/human-interface-guidelines/color
- Apple Human Interface Guidelines, Layout: https://developer.apple.com/design/human-interface-guidelines/layout
- Apple Human Interface Guidelines, Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- IBM Carbon Design System, Data Visualization: https://carbondesignsystem.com/data-visualization/getting-started
- IBM Design Language, Data Visualization Overview: https://www.ibm.com/design/language/data-visualization/overview/
- IBM Carbon Design System, Accessibility: https://carbondesignsystem.com/guidelines/accessibility/overview
- IBM Carbon Design System, Status Indicator: https://carbondesignsystem.com/components/status-indicator/usage/
- Atlassian Design System, Foundations: https://atlassian.design/foundations/
- Atlassian Design System, Spacing: https://atlassian.design/foundations/spacing
- Atlassian Design System, Color: https://atlassian.design/foundations/color
- Atlassian Design System, Motion: https://atlassian.design/foundations/motion
