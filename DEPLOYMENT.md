# Twiggy Genie — Deployment & Operations Guide

## 1. Deployment Modes

Twiggy Genie consists of two clean Node.js 20 services sharing a single PostgreSQL database:
1. **Backend Commerce & Remote MCP Server (`Port 4000`)**: `npm run start:server` (`src/server/index.ts`)
2. **Next.js 15 App Router Web App & Genie Orchestrator (`Port 3000`)**: `npm run start` (`next start -p 3000`)

---

## 2. Environment Variables (`.env.example`)

Never commit `.env` or real secrets. Set every variable cleanly in production:

| Variable | Required In Prod | Purpose & Recommendation |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | Pooled PostgreSQL connection string (`postgresql://...`; Neon/Supabase/RDS/Docker). |
| `JWT_SECRET` | **Yes** | Random secret `>= 32` chars (`openssl rand -hex 36`). Startup fails if missing or default in `NODE_ENV=production`. |
| `PORT` | Optional (`4000`) | Express API & `/mcp` listening port. |
| `NEXT_PUBLIC_API_URL` | **Yes** | Public origin of Express server reachable from browsers (e.g. `https://api.yourdomain.com`). |
| `MCP_SERVER_URL` | **Yes** | Internal/private URL Next.js `/api/chat` uses to call Express `/mcp` (e.g. `http://127.0.0.1:4000`). |
| `CORS_ALLOWED_ORIGINS` | **Yes** | Comma-separated origin allowlist (e.g. `https://app.yourdomain.com`). Never `*` with credentials in prod. |
| `EVAL_TOKEN_RATE_LIMIT` | Optional (`30`) | Per-IP requests/min limit on `POST /api/eval/token`. |
| `ORDER_SIM_STEP_MS` | Optional (`6000`) | Simulated order lifecycle step interval (ms); set `0` to disable background timer progression. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Recommended | Enables live Gemini LLM streaming (`gemini-2.5-flash`) & voice transcription. |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | Optional | Automatic fallback provider (OpenAI, Groq, OpenRouter, or local Ollama). |
| `ENABLE_LIVE_WEATHER` / `WEATHER_API_KEY` | Optional | Set `true` to enrich ambient context via OpenWeatherMap (`WEATHER_API_KEY`) or Open-Meteo; degrades honestly if off/unreachable. |

---

## 3. Local Production Run (Single Command)

```bash
npm ci
npx prisma generate
npx tsx scripts/db-bootstrap.ts
npm run build
npx tsx scripts/start-live.ts
```

---

## 4. Docker & Cloud PostgreSQL Deployment

### Local Docker Postgres + Build Check
```bash
docker compose up -d
npx prisma db push
npm run db:seed
npm run build
```

### Multi-Stage Container (`Dockerfile`)
The included `Dockerfile` builds Next.js and Prisma into a slim Node 20 Alpine image exposing ports `3000` and `4000`:
```bash
docker build -t twiggy-genie:latest .
# Start backend API + /mcp service:
docker run -d -p 4000:4000 --env-file .env twiggy-genie:latest npm run start:server
# Start Next.js frontend:
docker run -d -p 3000:3000 --env-file .env twiggy-genie:latest npm run start
```

### Startup Order & Healthchecks
1. Confirm PostgreSQL is reachable (`npx prisma db push --skip-generate` + `npm run db:seed` on fresh DB).
2. Boot backend (`GET http://localhost:4000/api/health` -> `200 {"status":"ok","db":"connected"}`). On boot, `resumeActiveOrderSimulations()` automatically resumes lifecycle progression for active non-terminal orders.
3. Boot Next.js web server (`GET http://localhost:3000/` -> `200`).
4. Note for reverse proxies (Nginx / Caddy / Cloudflare / ALB): disable response buffering (`X-Accel-Buffering: no`) on `GET /api/events` (SSE), `POST /mcp` (Streamable HTTP), and `POST /api/chat` (AI stream), and pass `Authorization` and `Mcp-Session-Id` headers intact.
