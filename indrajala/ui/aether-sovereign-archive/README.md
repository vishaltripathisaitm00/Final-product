# INDRAJĀLA · AETHER — frontend

Premium React + Vite + TypeScript frontend for Indrajāla.

- **Stack**: React 18, Vite 5, TypeScript, Tailwind CSS 3, Framer Motion, React Router 6, TanStack Query 5, Zustand, react-three-fiber + three.
- **Themes**: Aether Noir (dark) and Aether Lumen (light), toggled with a radial wipe transition that re-skins the entire surface in ~520ms.
- **Layout**: 3-column cockpit on desktop (rail + workspace + drawer), gracefully collapses to single-column on mobile.
- **Hero**: instanced `Net of Indra` 3D scene via `@react-three/fiber`. Falls back to a 2D canvas when WebGL is unavailable or when `prefers-reduced-motion` is on.
- **Animations**: aurora gradient backdrop, magnetic-cursor, page transitions with `AnimatePresence`, animated KPI counters via `useSpring`, animated rings/gauges/sparklines.

## Run

```bash
npm install
npm run dev
# → http://localhost:5173
```

The dev server proxies `/api/*` to `http://127.0.0.1:4317` (the AETHER server). Start
the server in a parallel terminal with `cd ../aether-server && npm run dev`, or run
`npm run dev` from the `ui/` folder which boots both at once.

## Build

```bash
npm run build
npm run preview
```

The production build is fully static; deploy `dist/` behind any CDN, then point the API origin via `VITE_API_BASE`.

## Routes

| Path | View | Purpose |
| ---- | ---- | ------- |
| `/dashboard` | `Dashboard` | live cockpit (KPIs, hero, events, platforms) |
| `/platforms` | `Platforms` | searchable, filterable grid of connected systems |
| `/events` | `Events` | live, level-filterable signal stream |
| `/oracle` | `Oracle` | ask the lattice, with provider switcher and history |
| `/healings` | `Healings` | self-healing kanban (5 columns) |
| `/sessions` | `Sessions` | active operators table |
| `/keys` | `Keys` | API credentials |
| `/insights` | `Insights` | 24h trends and anomalies |
| `/settings` | `Settings` | theme, motion, density, API base, keyboard |

## Keyboard

| Keys | Action |
| ---- | ------ |
| `⌘ K` / `Ctrl K` / `/` | open command palette |
| `g d` | Dashboard |
| `g p` | Platforms |
| `g e` | Events |
| `g o` | Oracle |
| `g h` | Healings |
| `g s` | Sessions |
| `g k` | Keys |
| `g i` | Insights |
| `g ,` | Settings |
| `t` | toggle theme |
| `r` | refresh |
| `[` | toggle drawer |
| `]` | toggle sidebar pin |
