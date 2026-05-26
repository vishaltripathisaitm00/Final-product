# INDRAJĀLA · AETHER

A premium GUI for Indrajāla — observability, healing, and oracle in one luminous net.

This is a MERN-style workspace:

- **`aether/`** — React 18 + Vite + TypeScript + Tailwind + Framer Motion + react-three-fiber frontend.
- **`aether-server/`** — Node + Express + Mongoose + TypeScript backend (Mongo optional, in-memory fallback).
- **`AETHER_GUI_CONCEPT.md`** — design system, layout, motion, accessibility specification.

## Quick start

```bash
cd ui
npm install                                  # workspaces install both apps
cp aether-server/.env.example aether-server/.env
cp aether/.env.example aether/.env
npm run dev                                  # boots server (4317) + frontend (5173)
```

Open <http://localhost:5173>. The frontend proxies `/api/*` to the server. Stop with `Ctrl-C` in the terminal — `concurrently` will tear down both processes.

The server runs on an in-memory mock store by default (no Mongo required) and ticks every 4s, so the UI demonstrates the full lattice without any external services. Set `MONGODB_URI` in `aether-server/.env` to persist data to MongoDB and run `npm run seed` to hydrate it.

## Build

```bash
npm run build       # type-check + bundle frontend + build server
npm run typecheck   # incremental check across both apps
```

## Why "AETHER"?

Aether is the third generation of Indrajāla's frontend — a calm, premium command sanctum that gathers every signal from the net of Indra into a single luminous surface. The design system is documented in [`AETHER_GUI_CONCEPT.md`](./AETHER_GUI_CONCEPT.md).
