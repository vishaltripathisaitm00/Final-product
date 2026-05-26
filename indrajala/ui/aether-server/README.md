# INDRAJĀLA · AETHER — server

Express + Mongoose BFF that exposes the `/api/v1/*` surface used by the AETHER React frontend.

- **Mongo optional**: with no `MONGODB_URI` set, an in-memory mock store boots
  with realistic seed data and ticks every 4s — the full UI works offline.
- **Set `MONGODB_URI`** to persist data to MongoDB. Run `npm run seed` once to
  hydrate the database from the same fixtures.

```bash
npm install
cp .env.example .env
npm run dev
# → http://127.0.0.1:4317/api/v1/health
```

## Endpoints

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/v1/health` | liveness |
| GET | `/api/v1/metrics` | dashboard snapshot (sparklines, health, totals) |
| GET | `/api/v1/platforms` | observed platforms |
| GET | `/api/v1/events?level=ERROR&limit=120` | event feed |
| GET | `/api/v1/notifications?limit=20` | actionable notification feed derived from events |
| GET | `/api/v1/healings` | healing kanban |
| GET | `/api/v1/sessions` | active sessions |
| GET | `/api/v1/keys` | API keys |
| GET | `/api/v1/oracle` | oracle history |
| POST | `/api/v1/oracle/ask` | `{ question, provider?, attachments? }`; live infrastructure questions are answered from current BFF data first |
