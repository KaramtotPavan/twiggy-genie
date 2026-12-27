# Twiggy Genie — Deployment & Operations Guide

## Single-service competition deployment

[Deploy to Render](https://render.com/deploy?repo=https://github.com/KaramtotPavan/twiggy-genie) from the master branch. Review the free web service and free PostgreSQL plan before applying. Use a new database dedicated to this project. The free database expires after 30 days and the web service can sleep after 15 idle minutes. Plan a backup or upgrade before expiry.

The Blueprint generates JWT_SECRET internally and connects to the private database. The public service uses scripts/host.ts to handle the web app, chat, API, events and MCP on one port. Keep NEXT_PUBLIC_API_URL unset. Auto-deploy is off. Manually deploy the latest commit for subsequent updates. The first start uses Prisma db push without automatic data-loss acceptance and seeds the official catalogue only on an empty database. Existing catalogue counts are checked on restart. Review schema changes and back up data before upgrading. Do not run evaluation suites on the hosted database.

Use the public URL for the website. Append /api/health for service readiness, /api/eval/token for test profiles and /mcp for Streamable HTTP. Use a single instance for process-local MCP sessions and timers. Use disposable profiles and simulated orders. Register or sign in to use the web app. Use evaluation tokens separately for API and MCP tests. The local shared demo account is disabled on the hosted instance.

For live AI add GOOGLE_GENERATIVE_AI_API_KEY or OPENAI_API_KEY privately to the web service environment and redeploy. Set GEMINI_MODEL or OPENAI_MODEL to a supported tool-calling model on your account. Set provider spending limits before exposing a paid model. The default is guided mode. Confirm that a real chat turn runs on the provider.

Run this from an installed project with the service origin substituted, without a trailing slash. The check creates disposable profiles and a simulated order.

```powershell
$env:TEST_API = "https://your-service.onrender.com"
$env:TEST_WEB = $env:TEST_API
npm run judge:check
```

## 1. Local deployment modes

Twiggy Genie consists of two clean Node.js 22 services sharing a single PostgreSQL database:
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
| `GOOGLE_GENERATIVE_AI_API_KEY` | Recommended | Enables live Gemini LLM streaming (`gemini-3.5-flash-lite`) & voice transcription. |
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
The included `Dockerfile` builds Next.js and Prisma into a slim Node 22 Alpine image exposing ports `3000` and `4000`:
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

## Vercel frontend

Import [this GitHub repository](https://github.com/KaramtotPavan/twiggy-genie) as a Next.js project with the repository root and master branch. Use the included vercel.json. No custom environment variables are required on Vercel. Keep the database URL, JWT secret and provider keys exclusively on Render.

The frontend uses same-origin requests. The Vercel build forwards API routes and MCP through a fixed upstream at https://twiggy-genie-ofxv.onrender.com. If the Render URL changes, update src/app/bridge/[...segments]/route.ts and redeploy. The direct Render /mcp address remains the recommended endpoint for long-lived external clients. The Vercel proxy has a 60-second invocation limit. EventSource reconnects after disconnects.

Verify the deployed origin by setting TEST_API and TEST_WEB to its URL and running node scripts/judge-check.mjs. Check chat search and group invitations in a signed-out window. Keep Render available for the web app and the judge endpoint.
