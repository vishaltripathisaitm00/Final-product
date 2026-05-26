# INDRAJĀLA AETHER — Complete GUI Layout & Spacing Audit

> **Purpose:** Every component's required width, height, padding, margin, overflow,
> and grid/flex rules — plus what is currently wrong and what the correct value
> must be.  
> **Date:** 2026-05-22  
> **Source files:** `src/styles/index.css`, `src/App.tsx`, all views & components.

---

## 1. Design Tokens (CSS Variables)

These variables are declared in `:root` inside `styles/index.css` around line 910.
**Do not hard-code pixel values anywhere** — always use these.

| Token | Value | Used By |
|---|---|---|
| `--topbar-h` | `56px` | TopBar height, shell grid row |
| `--cmdbar-h` | `46px` (mobile: `50px`) | CommandBar height, shell grid row |
| `--rail-w` | `60px` (mobile: `0px`) | Collapsed sidebar width |
| `--rail-w-x` | `240px` | Expanded sidebar width |
| `--drawer-w` | `480px` (`340px` < 1280px, `0px` < 1080px) | Context drawer width |
| `--radius-xs` | `4px` | kbd, tiny badges |
| `--radius-sm` | `8px` | buttons, inputs |
| `--radius-md` | `10px` | rail items, small cards |
| `--radius-lg` | `14px` | panels (inner radius) |
| `--radius-xl` | `20px` | large panels |
| `--radius-2xl` | `28px` | modal overlays |
| `--radius-full` | `9999px` | pills, chips, toggles |

---

## 2. Shell / Page Grid (App.tsx + index.css)

The entire app lives in one CSS grid tree. **Never set fixed pixel widths on any
shell child** — everything must flow from the grid.

### 2.1 `.shell` — outer page container

```
position: relative; z-index: 2;
display: grid;
grid-template-rows: var(--topbar-h) 1fr var(--cmdbar-h);
height: 100dvh;
width: 100%; max-width: 100%;
overflow: hidden;
```

**Rule:** `overflow: hidden` is mandatory. No child may escape.

### 2.2 `.shell-body` — content row

```
display: grid;
grid-template-columns: var(--rail-w) 1fr 0;   ← drawer = 0 when closed
min-height: 0; min-width: 0;
overflow: hidden;
transition: grid-template-columns 360ms ease-macro;
```

State overrides (set via `data-rail` / `data-drawer` on `<html>`):

| Condition | Columns |
|---|---|
| default | `60px 1fr 0` |
| `[data-rail="expanded"]` | `240px 1fr 0` |
| `[data-drawer="open"]` | `60px 1fr 480px` |
| `[data-rail="expanded"][data-drawer="open"]` | `240px 1fr 480px` |

**What was wrong:** `data-drawer` attribute was not stamped on first render, so
the selector never fired and the drawer column defaulted to `auto` (480 px),
eating the main content area.  
**Fix applied:** `store.ts` now stamps `data-drawer="closed"` immediately on module
load before React renders.

### 2.3 `.shell-body > *` — every direct grid child

```css
min-width: 0;
overflow-x: hidden;
```

**Mandatory.** Without `min-width: 0`, a CSS grid item can blow out its `1fr`
track when its content exceeds the track width.

### 2.4 `aether-main` — scrollable content column

Set in `App.tsx` `<main>`:
```
className="aether-main ij-net overflow-y-auto overflow-x-hidden min-w-0
           px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-7"
style={{ minWidth: 0 }}
```

Padding scale:
| Breakpoint | Horizontal | Vertical |
|---|---|---|
| `< 640px` (mobile) | `0.75rem` (12px) — override in CSS | `1rem` (16px) |
| `≥ 640px` (sm) | `1.5rem` (24px) | `1.5rem` |
| `≥ 1024px` (lg) | `2rem` (32px) | `1.75rem` (28px) |

### 2.5 `.aether-route` — Framer Motion animated route wrapper

**This was the primary cause of panels going right on every route.**

```css
/* index.css */
.aether-route {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-x: hidden;
}
```

In `App.tsx`:
```tsx
<motion.div
  className="aether-route w-full min-w-0"
  style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}
>
```

**Rule:** This div is a direct child of `<main>`. Framer Motion does not set
`width: 100%` by default when it animates `y` — the animated `transform` causes
the element to escape the parent's scrollable area.

---

## 3. TopBar (`components/TopBar.tsx`)

```
height: var(--topbar-h)  →  56px
padding: px-3 sm:px-4   →  12px left/right (mobile), 16px (≥640px)
gap: gap-2 sm:gap-3      →  8px (mobile), 12px (≥640px)
overflow: overflowX: clip
```

### Responsive visibility rules (must NOT be changed):

| Element | Hide below | Show at |
|---|---|---|
| Brand text (INDRAJĀLA label) | `< 768px` (md) | `≥ 768px` |
| Breadcrumb nav pill | `< 768px` (md) | `≥ 768px` |
| Search full pill | `< 1024px` (lg) | `≥ 1024px` |
| Search icon-only button | `< 640px` (sm) AND `≥ 1024px` | `sm` to `lg` only |
| Live/Mock badge text | `< 1024px` (lg) | `≥ 1024px` |
| PlatformSwitcher | `< 1280px` (xl) | `≥ 1280px` |
| LiveMetricsStrip | `< 1536px` (2xl) | `≥ 1536px` |
| PermissionModeSelector | `< 1024px` (lg) | `≥ 1024px` |
| User profile button text | `< 1280px` (xl) | `≥ 1280px` |
| Logout button | `< 640px` (sm) | `≥ 640px` |

**Current problem:** At 1024px–1279px the bar is still crowded.  
**Correct fix:** PermissionModeSelector should also be `hidden xl:flex`, not
`hidden lg:flex`. Check `components/TopBar/PermissionModeSelector.tsx` wrapper class.

### Search pill dimensions:
```
width: xl:min-w-[220px] xl:max-w-[340px]
padding: px-3 py-2
border-radius: rounded-pill (9999px)
```

### Theme toggle button:
```
width: 56px (w-14)
height: 28px (h-7)
border-radius: rounded-pill
thumb: 20×20px (w-5 h-5), left: 2px (dark) / 28px (light)
```

---

## 4. Rail / Sidebar (`components/Rail.tsx`)

```css
/* @utility rail-item */
width: 100%;
padding: px-3 py-2.5  →  12px horizontal, 10px vertical
gap: gap-3             →  12px between icon and label
border-radius: var(--radius-md)  →  10px
font-size: text-sm     →  14px
```

**Collapsed state** (`data-rail="collapsed"`):
- Container width: `var(--rail-w)` = **60px**
- Rail labels: `opacity: 0; transform: translateX(-4px)` — hidden but in DOM

**Expanded state** (`data-rail="expanded"`):
- Container width: `var(--rail-w-x)` = **240px**
- Rail labels: `opacity: 1; transform: none`

Rail container:
```
padding: p-2.5  →  10px all sides
border-right: 1px solid var(--border)
overflow-y: auto; overflow-x: hidden
```

**Mobile (< 640px):**
```
--rail-w: 0px  ← rail is hidden
```
Navigation moves to TopBar hamburger menu → slide-in drawer `w-[280px]`.

---

## 5. CommandBar (`components/CommandBar.tsx`)

```
height: var(--cmdbar-h)  →  46px (mobile: 50px)
padding: px-4  →  16px horizontal
gap: gap-3     →  12px
```

Command input (`.cmdbar-ask`):
```
max-width: max-w-xl  →  576px
flex: flex-1; min-width: 0
padding: px-3 py-1   →  12px horizontal, 4px vertical
border-radius: rounded-pill
```

Status chips hide at narrow widths:
- `chip violet` (Platforms): `hidden sm:inline-flex`  — hide < 640px
- `chip gold` (Sessions): `hidden md:inline-flex`     — hide < 768px
- `chip info` (Events): `hidden md:inline-flex`       — hide < 768px
- Shortcut hints: `hidden lg:flex`                    — hide < 1024px

---

## 6. Drawer (`components/Drawer.tsx`)

```
width: var(--drawer-w)  →  480px desktop, 340px tablet, 0px mobile
```

Mobile (< 1080px): Drawer becomes `position: fixed`, right-anchored:
```
top: var(--topbar-h)
right: 0.75rem
bottom: var(--cmdbar-h)
width: min(380px, calc(100vw - 1.5rem))
border-radius: 24px 0 0 24px
z-index: 60
```

Header:
```
padding: px-4 py-3  →  16px horizontal, 12px vertical
border-bottom: 1px solid var(--border)
```

Body:
```
padding: px-4 py-4  →  16px all sides
flex: 1; overflow: auto
```

Footer:
```
padding: px-4 py-3  →  16px horizontal, 12px vertical
border-top: 1px solid var(--border)
display: flex flex-wrap gap-2
```

---

## 7. Panel System (global utility classes)

All panels use `@utility panel` from `index.css`.

### `.panel` base:
```css
position: relative;
border-radius: var(--radius-xl);   /* 20px */
border: 1px solid var(--border-default);
background: var(--bg-glass);
backdrop-filter: blur(16px) saturate(160%);
overflow: hidden;
```

### Sub-sections:
| Class | Padding | Purpose |
|---|---|---|
| `.panel-h` | `px-5 py-3.5` = 20px/14px | Panel header with title + actions |
| `.panel-b` | `px-5 py-4` = 20px/16px | Panel body (main content) |
| `.panel-f` | `px-5 py-3` = 20px/12px | Panel footer (secondary info) |

**Compact density (`[data-density="compact"]`):**
- `.panel-b`: `py-3` (12px top/bottom instead of 16px)
- `.btn`: `py-1.5` (6px)
- `.chip`: `py-0.5` (2px)

### Panel kicker / eyebrow:
```
@utility panel-kicker
font-mono, 0.66rem, uppercase, tracking-[.22em]
color: var(--text-tertiary)
```

### Panel title:
```
@utility panel-title
font-display, text-xl, font-semibold
color: var(--text-primary)
```

---

## 8. `.btn` — Button System

| Variant | Background | Border | Text |
|---|---|---|---|
| `.btn` (base) | `var(--bg-glass)` | `var(--border-default)` | `var(--text-primary)` |
| `.btn-primary` | `var(--accent-primary)` | transparent | `var(--button-primary-text)` |
| `.btn-ghost` | transparent | `var(--border-subtle)` | `var(--text-primary)` |
| `.btn-danger` | `rgba(239,68,68,.1)` | `rgba(239,68,68,.4)` | `var(--status-error)` |

Sizing:
```
.btn     → px-4 py-2.5  (16px / 10px)  text-sm (14px)  border-radius: var(--radius-sm) = 8px
.btn-sm  → px-3 py-1.5  (12px / 6px)   text-xs (12px)  border-radius: var(--radius-sm)
```

---

## 9. `.chip` — Status Badge

```
padding: px-2.5 py-1  →  10px horizontal, 4px vertical
border-radius: var(--radius-full)  →  9999px (pill)
font-family: var(--font-mono)
font-size: 10px
letter-spacing: 0.08em
uppercase text
border: 1px solid
```

Tones: `.ok` (green) / `.warn` (amber) / `.err` (red) / `.info` (sky) / `.gold` / `.violet`

---

## 10. `.input` — Form Input

```
padding: px-3.5 py-2.5  →  14px horizontal, 10px vertical
width: w-full
font-size: text-sm (14px)
border-radius: var(--radius-md) = 10px
border: 1px solid var(--border-default)
background: var(--bg-surface)
```

---

## 11. Grid Systems — Per-View Rules

### CRITICAL RULE
Never use `lg:grid-cols-4` for complex cards (AgentTrustCard, KPI cards with
sparklines). At `lg` (1024px), after deducting the rail (60px) and main padding
(32px×2), the content width is `~900px`. Four columns = **≈225px each** — too
narrow for cards with multi-field content.

**Use `xl:grid-cols-4` (1280px) for complex 4-col grids.**  
**Use `md:grid-cols-4` only for simple single-value Metric/stat tiles.**

### Per-view grid audit:

| File | Line | Current | Status | Correct |
|---|---|---|---|---|
| `GovernanceDashboard.tsx` | 132 | `md:grid-cols-2 xl:grid-cols-4` | ✅ Fixed | Correct |
| `RBAC.tsx` | 140 | `grid-cols-2 xl:grid-cols-4` | ✅ Fixed | Correct |
| `BackendControl.tsx` | 95 | `md:grid-cols-4` (Metric tiles) | ✅ OK | Stat cards, fine |
| `AIOpsOperations.tsx` | 85 | `md:grid-cols-4` (Metric tiles) | ✅ OK | Stat cards, fine |
| `PlatformDashboard.tsx` | 212 | `grid-cols-2 sm:grid-cols-3 lg:grid-cols-5` | ✅ OK | Small metric tiles |
| `PlatformDashboard.tsx` | 234 | `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4` | ✅ OK | Small metric tiles |
| `DashboardFactory.tsx` | 112 | `md:grid-cols-2 lg:grid-cols-3` | ✅ OK | 3-col at lg is fine |
| `Healings.tsx` | 76 | `sm:grid-cols-2 xl:grid-cols-5` | ✅ OK | Correct breakpoints |
| `IncidentKanban.tsx` | 97 | `md:grid-cols-3 lg:grid-cols-5` | ✅ OK | Kanban columns |
| `Platforms.tsx` | 132 | `grid-cols-2 md:grid-cols-4` | ⚠️ Review | If stat tiles → OK; if cards → change to `xl:grid-cols-4` |
| `Events.tsx` | 69 | `grid-cols-3` | ⚠️ Review | Fixed 3-col, no breakpoint. Should be `grid-cols-1 sm:grid-cols-3` |
| `RBAC.tsx` | 189 | `md:grid-cols-2 xl:grid-cols-3` | ✅ OK | Fine |

---

## 12. View-by-View Padding & Layout Spec

### Pattern every standard view MUST follow:

```tsx
<div className="flex flex-col gap-5 animate-view-in">
  <header className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <div className="panel-kicker">...</div>
      <h1 className="mt-2 font-display text-3xl md:text-4xl font-bold tracking-tight text-ink-hi">...</h1>
      <p className="mt-1 text-ink-muted max-w-3xl">...</p>
    </div>
    <div className="flex flex-wrap gap-2">
      {/* action buttons */}
    </div>
  </header>
  {/* content sections */}
</div>
```

**Gap between top-level sections:** `gap-5` (20px)  
**Header → content gap:** part of the `flex-col gap-5`  
**`max-w-3xl` on description paragraphs:** mandatory (caps line width ~768px for readability)  

---

### 12.1 Dashboard (`views/Dashboard.tsx`)

Uses bento layout — **do not apply standard flex-col pattern.**

```
.dash-canvas     → position relative, overflow hidden, height 100%
.dash-shell      → max-w-[1440px], mx-auto, padding px-4 sm:px-8
.bento-grid      → display grid, grid-template-columns (12-column), gap-4
.col-7           → grid-column: span 7
.col-5           → grid-column: span 5
.col-12          → grid-column: span 12 (full width)
```

Panels inside bento: `min-h-[220px]` minimum height.

---

### 12.2 Overview (`views/Overview.tsx` / `SpaceView`)

Standard `flex-col gap-5` wrapper.  
Stat grid: `grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4`

---

### 12.3 Governance (`components/governance/GovernanceDashboard.tsx`)

```
wrapper: flex flex-col gap-5
tab bar: tabs (pill), padding p-1, height ~36px
content: panel panel-b min-h-[320px]
```

Agent grid (line 132): `grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4`

### AgentTrustCard (`components/governance/AgentTrustCard.tsx`)

Required minimum card width: **260px**  
Card padding: `.panel-b` → `px-5 py-4` = 20px/16px  
Metric grid inside card: `grid-cols-2` — fixed, do not change  
Bottom action row: `flex justify-between items-center` — requires ≥200px inner width  
If card width drops below 200px, the row overflows.  
**This is why `xl:grid-cols-4` is required — cards need ~260px minimum.**

---

### 12.4 RBAC (`views/RBAC.tsx`)

```
wrapper: flex flex-col gap-5
```

Stat strip (line 140): `grid grid-cols-2 xl:grid-cols-4 gap-3`  
Each `<Metric>` tile: simple label + value, needs only ~120px. 2-col until xl is safe.

User table: `panel panel-fx panel-fx-hex` → `.panel-b overflow-auto`  
Inner table: `w-full text-sm border-collapse`  
**All tables must be wrapped in `overflow-auto` or `overflow-x-auto`.**

---

### 12.5 BackendControl (`views/BackendControl.tsx`)

```
wrapper: flex flex-col gap-5
stat strip (line 95): grid grid-cols-1 md:grid-cols-4 gap-3
```

Stat strip is fine at `md:grid-cols-4` — 4 simple Metric tiles (Bridge / Resources / Available / Records).

---

### 12.6 AIOpsOperations (`views/AIOpsOperations.tsx`)

```
wrapper: flex flex-col gap-5
stat strip (line 85): grid grid-cols-1 md:grid-cols-4 gap-3
```

Fine — same single-value tile pattern as BackendControl.

---

### 12.7 PlatformDashboard (`views/PlatformDashboard.tsx`)

Summary metrics (line 212): `grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5`  
Discovered components (line 234): `grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`

Both are small metric tiles with only a number + label. Fine at these breakpoints.

Tables: **always** wrapped in `<div className="overflow-x-auto">`.

---

### 12.8 Platforms (`views/Platforms.tsx`)

Stat strip (line 132): `grid grid-cols-2 md:grid-cols-4 gap-3`  
**Review needed:** If these are simple stat tiles → OK. If they are PlatformCard components with icon + name + badge + actions, change to `xl:grid-cols-4`.

Platform cards list (line 139): `grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3` ✅

---

### 12.9 Events (`views/Events.tsx`)

Event row (line 87):
```
grid grid-cols-[64px_140px_1fr_88px_auto]
items-center gap-2 px-3 py-2
```

This is a 5-column fixed layout. On mobile it will overflow.  
**Fix needed:** Wrap in `overflow-x-auto`, or use responsive columns:
```
grid-cols-[48px_1fr_auto] sm:grid-cols-[64px_140px_1fr_88px_auto]
```

Stats row (line 69): `grid grid-cols-3 gap-3`  
**Fix needed:** `grid grid-cols-1 sm:grid-cols-3 gap-3`

---

### 12.10 Healings (`views/Healings.tsx`)

Healing plan cards: `grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3` ✅  
Individual card: `panel panel-fx panel-fx-waves p-3 flex flex-col gap-2 min-h-[200px]` ✅

---

### 12.11 Settings (`views/Settings.tsx`)

```
.settings-shell → flex, max-w-[900px], mx-auto, gap (defined in CSS)
.settings-nav   → width ~200px, position sticky top
```

Setting rows: `flex flex-wrap items-center justify-between gap-4`  
On mobile `< 640px`: `flex-direction: column; align-items: flex-start` ✅  
Input width constraint: `sm:grid-cols-3` for voice slider grid ✅

---

### 12.12 Insights (`views/Insights.tsx`)

Uses bento layout like Dashboard.  
```
.insights-shell  → dash-canvas + insights-shell
.insights-head   → panel with gradient, padding panel-h panel-b
```

All KPI grids inside Insights: `xl:grid-cols-4` pattern required.

---

### 12.13 Terminal (`views/Terminal.tsx` + `components/terminal/`)

```
TerminalWorkspace: h-full w-full flex flex-col
TerminalChrome:    flex-1 overflow-hidden
```

The terminal route has special handling in CSS:
```css
.aether-main:has(.oracle-shell) {
  overflow: hidden;      /* ← disables main scroll */
  padding: 0;            /* ← removes route padding */
}
.aether-main:has(.oracle-shell)>.aether-route {
  height: 100%;
  display: flex;
  flex-direction: column;
}
```

**Do not apply outer padding or gap-N containers inside terminal views.**

---

### 12.14 Oracle / Intelligence (`components/oracle/OracleChat.tsx`)

Same `.oracle-shell` rule as Terminal — full-height, no outer padding.  
Chat messages: `max-w-[78%]` on bubble width prevents full-width text bubbles.  
Suggestion grid: `grid grid-cols-1 gap-2 sm:grid-cols-3` ✅

---

### 12.15 DomainWorkspace (`views/DomainWorkspace.tsx`)

```
wrapper: flex flex-col gap-5 animate-view-in
header:  flex flex-wrap items-end justify-between gap-4
h1:      font-display text-3xl md:text-4xl font-bold
desc:    max-w-3xl text-ink-muted
```

Entity grid: `grid grid-cols-1 md:grid-cols-3 gap-3` ✅  
Search input: `input flex max-w-[260px] items-center gap-2 py-2` — capped at 260px ✅

---

### 12.16 Documents (`views/Documents.tsx`)

Panel with overflow-auto, table inside. Tables must have `overflow-x-auto` wrapper. ✅

---

### 12.17 AIControlPanel / AITrainingPanel / AIMultimodalPanel

Main layout: `grid grid-cols-1 xl:grid-cols-3 gap-4` ✅  
Wide sections: `xl:col-span-2` to span 2 of 3 columns ✅  
Training sources table: `overflow-x-auto` wrapper ✅

---

## 13. Shared Component Audit

### 13.1 `components/ui.tsx` — Metric tile

```
padding: p-4  →  16px all sides
border-radius: var(--radius-xl) = 20px
```

Each Metric: `flex flex-col gap-1`  
Label: `text-[.66rem] uppercase tracking-wide text-ink-muted`  
Value: `text-2xl font-display font-bold text-ink-hi`

No min-width needed — single-value tiles naturally collapse gracefully.

---

### 13.2 `components/charts/KPICard.tsx`

```
min-height: min-h-[120px]
padding: p-4 or panel-b
```

Contains sparkline + label + value. Minimum practical width: **180px**.  
Columns: `xl:grid-cols-4` required for 4-up grid. ✅

---

### 13.3 `components/Drawer.tsx` — context detail panel

Full audit in §6. Resize handle: `4px` wide, `h-full`, positioned absolute left edge.

---

### 13.4 `components/Palette.tsx` — command palette / search

```
position: fixed; inset: 0; z-index: 70
inner panel: max-w-[640px], mx-auto, mt-[10vh]
padding: p-0 (outer), p-4 (input row), p-2 (result list)
border-radius: var(--radius-2xl) = 28px
```

---

### 13.5 `components/ToastHost.tsx`

```
position: fixed; bottom: calc(var(--cmdbar-h) + 1rem); right: 1rem
z-index: 90
width: min(380px, calc(100vw - 2rem))
```

---

### 13.6 `components/Modal.tsx`

```
position: fixed; inset: 0; z-index: 80
backdrop: rgba(0,0,0,.6) blur(8px)
inner panel: max-w-[560px], mx-auto, my-auto
padding: p-6 = 24px
border-radius: var(--radius-2xl) = 28px
```

---

### 13.7 `components/Rail.tsx`

See §4. Group labels (section headers in rail):
```
.rail-label (group heading): px-2.5 pt-2.5 pb-1.5
font-mono, 0.58rem, uppercase, tracking-[.22em]
```

---

### 13.8 `components/governance/AgentTrustCard.tsx`

```
container:   panel panel-fx panel-b flex flex-col gap-3
header:      flex items-center gap-3
             avatar: h-10 w-10 rounded-full
             name:   font-semibold text-ink-hi truncate
metrics:     grid grid-cols-2 gap-2 text-xs
sparkline:   h-[40px] w-full
footer row:  flex justify-between items-center gap-2
             action count: text-xs text-ink-muted
             button: btn btn-sm
```

MINIMUM card width: **240px** (enforced by `xl:grid-cols-4` in parent).

---

### 13.9 `components/incidents/IncidentKanban.tsx`

```
grid: grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3 min-h-[400px]
```

Each column: `flex flex-col gap-2`  
Column header: `px-3 py-2 text-xs font-semibold uppercase tracking-wider`  
Column body: `flex-1 overflow-y-auto`

Cards inside: `panel p-3 flex flex-col gap-2 cursor-pointer`  
At `lg:grid-cols-5` (1024px), column width ≈ **168px** — only feasible for compact status cards.

---

### 13.10 `components/automation/AutomationPanel.tsx`

```
rule builder: grid grid-cols-1 md:grid-cols-3 gap-3
```

Fine — rule cards need ~200px min width, 3 col at md (768px) = ~227px after gap. ✅

---

## 14. Overflow Rules — Master Checklist

Every element in this list **must** have the stated overflow property.
Missing any of these causes content to spill outside the shell boundary.

| Layer | Required Property |
|---|---|
| `<html>` | `overflow: hidden` (set by browser default when `height: 100dvh` is on body) |
| `.shell` | `overflow: hidden` |
| `.shell-body` | `overflow: hidden` |
| `.shell-body > *` | `min-width: 0; overflow-x: hidden` |
| `aether-main` | `overflow-y: auto; overflow-x: hidden; min-width: 0` |
| `.aether-route` | `width: 100%; max-width: 100%; min-width: 0; overflow-x: hidden` |
| Every view root `<div>` | `min-w-0` (Tailwind utility) on any flex/grid child |
| All `<table>` elements | Wrapped in `<div className="overflow-x-auto">` |
| `.drawer` | `overflow: hidden` (clips content to resize-able width) |
| Fixed panels (agentic, modal) | `overflow: hidden` on container; `overflow-y: auto` on scroll body |
| Chips/badges in flex rows | `shrink-0` to prevent collapsing |
| Long text strings | `truncate` (= `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) |

---

## 15. Responsive Breakpoint Summary

Tailwind v4 breakpoints in use:

| Prefix | Min-width | Context |
|---|---|---|
| *(none)* | 0px | Mobile-first base |
| `sm:` | 640px | Large phones, small tablets |
| `md:` | 768px | Tablet landscape, small laptop |
| `lg:` | 1024px | Laptop |
| `xl:` | 1280px | Large laptop, desktop |
| `2xl:` | 1536px | Wide desktop |

**Column count guide:**

| Screen width | Max safe grid cols (complex cards ~240px) | Max safe grid cols (stat tiles ~100px) |
|---|---|---|
| < 640px | 1 | 2 |
| 640–767px (sm) | 1–2 | 2–3 |
| 768–1023px (md) | 2 | 4 |
| 1024–1279px (lg) | 2–3 | 4–5 |
| 1280–1535px (xl) | 4 | 4–6 |
| ≥ 1536px (2xl) | 4–6 | 6+ |

---

## 16. Items That Still Need Fixing

The following issues were identified during this audit but not yet applied:

| # | File | Line | Issue | Fix |
|---|---|---|---|---|
| F-01 | `views/Events.tsx` | 69 | `grid-cols-3` — no mobile breakpoint | Change to `grid-cols-1 sm:grid-cols-3` |
| F-02 | `views/Events.tsx` | 87 | Fixed 5-col event row overflows mobile | Wrap in `overflow-x-auto` or use responsive cols |
| F-03 | `components/TopBar/PermissionModeSelector.tsx` | (wrapper) | Showing at `lg` (1024px) crowds bar | Change wrapper from `hidden lg:flex` to `hidden xl:flex` |
| F-04 | `views/Platforms.tsx` | 132 | `grid-cols-2 md:grid-cols-4` — depends on card complexity | Verify card content; if complex, change to `xl:grid-cols-4` |
| F-05 | Any view using `grid-cols-3` with no sm: prefix | various | Hard 3-col on mobile | Add `grid-cols-1 sm:grid-cols-3` |

---

## 17. What Has Been Fixed (Session History)

| Fix | File | Result |
|---|---|---|
| `data-drawer` attribute stamp on load | `store.ts` | Panels no longer jump right |
| `onRehydrateStorage` null-state guard | `store.ts` | First-visit no longer crashes |
| `next-themes` removed | `ThemeProvider.tsx` | Dark/light toggle now works |
| `aether-route` width constraints | `App.tsx` + `index.css` | Route container stays inside 1fr |
| `GovernanceDashboard` `lg:` → `xl:` | `GovernanceDashboard.tsx:132` | Agent cards no longer squash |
| `RBAC` `lg:` → `xl:` | `RBAC.tsx:140` | Stat strip correct |
| TopBar responsive overhaul | `TopBar.tsx` | Bar no longer overflows on tablet |
