# PROJECT_HANDOVER.md — Twiggy Genie (Round 2 Verified Handover)

> **Workspace:** `C:\Users\lenovo\.gemini\antigravity\scratch\twiggy-genie`  
> **Git State:** Clean baseline commit created (`chore: baseline verified snapshot before Round 2 hardening`); all Round 2 hardening, evals, browser verification, CI, and docs completed and verified.

---

## 1. Executive Summary
**Twiggy Genie** is an AI-native Indian food ordering platform built over **Model Context Protocol (MCP)** (`/mcp` Streamable HTTP) with deterministic backend guardrails, an interactive Next.js 15 App Router web application (`:3000`), and an Express 4 commerce backend (`:4000`) backed by PostgreSQL / embedded PGlite (`.pgdata`).

Every Round 2 security, checkout, budget, AI conversation, UI responsiveness, and verification gap has been addressed cleanly without altering the Royal Indigo (`#4F46E5`) & Electric Teal (`#0D9488`) visual theme, without adding orange/Instamart/Dineout branding, and without modifying official dataset records (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`, `40` intents).

---

## 2. Stack & Key Directories
- **Backend (`src/server/`):** Express 4, `@modelcontextprotocol/sdk`, Prisma 6 (`prisma/schema.prisma`), `jsonwebtoken`, `bcryptjs`, `zod`, SSE `EventEmitter`.
- **Frontend (`src/app/`, `src/components/`):** Next.js 15.5.31, React 19, Tailwind CSS, `@ai-sdk/react`, `@ai-sdk/mcp`, `@ai-sdk/google`, `@ai-sdk/openai`, SVG Bezier route visualizer (`50 km/h` simulated rider tracking).
- **Database (`prisma/`, `scripts/local-pg.ts`):** PostgreSQL 16 (via `DATABASE_URL` or zero-install PGlite TCP server on `127.0.0.1:5432`). Note: `.pgdata` contains seeded local dev data; ephemeral `.pgdata-*` dirs are cleaned automatically after standalone test runs.
- **Note on Extra Uncommitted Subfolders:** Leftover backup folders `recovery/`, `review-pack/`, and `twiggy-genie/` exist untracked in the workspace folder from prior steps and are explicitly excluded in `.gitignore`, `vitest.config.ts`, `tsconfig.json`, and `.dockerignore` so tests/builds never pick them up.

---

## 3. Round 2 Completed Work (Verified After Final Edit)
1. **Checkout & Budget Hardening (`commerceService.ts`, `mcpServer.ts`, `apiRoutes.ts`, `page.tsx`)**
   - Removed all blind `allow_budget_override: true` bypasses across MCP, REST (`/api/cart/meal-plan`), frontend UI handlers (`page.tsx`), and agent fallback (`fallbackResponder.ts`).
   - Added scoped, amount-bound budget authorization (`Cart.authorizedBudgetCap`, `authorizedBudgetScope`, `authorizedBudgetCartVersion`, `authorizedBudgetReason`) via `authorize_budget_increase` (MCP) / `POST /api/cart/authorize-budget` (REST). Enforces host cap on both host and guest additions, plus per-guest `budget` cap (`GUEST_BUDGET_EXCEEDED`).
   - Upgraded `> ₹2,000` high-value checkout to require trusted two-step backend state (`highValueSecondConfirmedAt`, `highValueConfirmedTotal`, `highValueConfirmedCartVersion`) via `confirm_high_value_order` / `POST /api/orders/confirm-high-value`. AI-generated `confirm_high_value: true` booleans alone are rejected (`HIGH_VALUE_CONFIRMATION_REQUIRED`) and log `HIGH_VALUE_TWO_STEP_REQUIRED`.
   - Delivery-address changes (`PATCH /api/profile`) invalidate pending `OrderConfirmation` tokens cleanly (`ADDRESS_CHANGED`) while preserving valid single-cart budget authorizations unless diet/allergens/city/budget change.
2. **Authentication, Rate Limiting & Startup Order Recovery (`auth.ts`, `nextAuth.ts`, `rateLimit.ts`, `app.ts`, `orderSimulator.ts`)**
   - Strong `JWT_SECRET` enforcement in production runtime (`NODE_ENV === "production"` when not building).
   - Shared `authenticateNextRequest()` across all Next.js routes (`/api/chat`, `GET`/`POST /api/chat/status`, `/api/conversations*`, `/api/voice/transcribe`), enforcing `User.tokenVersion` revocation.
   - IP sliding-window rate limiters on `/api/eval/token`, `/api/auth/*`, `/api/group-cart/:shareCode*`, and global API.
   - Added `resumeActiveOrderSimulations()` on server boot in `src/server/index.ts`.
   - Added group link privacy masking (`getGroupCartByShareCode` strips host loyalty points, budget ceiling, and delivery instructions), 16-char CSPRNG share codes, and rotate/revoke endpoints (`POST /api/group-cart/rotate`, `DELETE /api/group-cart/share`).
3. **MCP Compliance (`mcpServer.ts`)**
   - Added typed Zod `outputSchema` and `structuredContent` to all **18** MCP tools (8 mandatory + 10 extended tools, verified via `@modelcontextprotocol/sdk` `Client.listTools()` & `callTool()`).
4. **Guardrail & Agent Intelligence (`guardrails.ts`, `policyEngine.ts`, `genieNlu.ts`, `memoryManager.ts`, `orchestrator.ts`, `fallbackResponder.ts`, `contextService.ts`)**
   - Stripped zero-width/bidi Unicode characters, HTML comments, ChatML tags, and markdown exfil links in `sanitizeUntrustedText()` plus semantic injection patterns; removed `"pani puri"` gluten false-friend exemption; added Tamil/Hindi/regional synonyms (`palli`, `verkadalai`, `makkhan`, `chenna`, `rabri`, `basundi`, `machli`, `meen`, `gingelly`).
   - Eliminated all 10+ tricky false confirmations (questions ending in `?`, `"Can you confirm the total?"`, `"Are you sure?"`, `"I'm not ready to confirm."`, `"Maybe later."`, `"Wait, I changed my mind."`, `"Yes, but change the quantity first."`, `"Yes, after I add a friend to group order."`, etc.) and fixed `"Show my cart status"` vs `TRACK_ORDER` collision and semantic `"crispy outside soft inside"` query detection.
   - Added persistent G2 preference memory (`User.preferenceMemoryJson`, `/api/preferences/memory` GET/PATCH/DELETE) and IST meal-slot + opt-in live weather context (`src/server/contextService.ts`, `/api/context`).
5. **UI/UX Contrast, Responsiveness & Browser E2E (`globals.css`, `page.tsx`)**
   - Fixed dark-mode text contrast for `.text-indigo-950`, `.text-slate-950`, `.text-amber-*` (`globals.css`) on Login feature cards & notification toasts.
   - Standardized cuisine tiles (`w-[92px]`, `h-14 w-[76px]`), improved mobile cart wrapping (`whitespace-nowrap`), and added `IntersectionObserver` so sticky bottom cart bar and floating Genie FAB auto-hide when cart summary is in view.

---

## 4. Exact Post-Edit Verification Results
- `npx tsc --noEmit`: **0 errors**
- `npm test` (7 Vitest suites): **47 / 47 passed** (`tests/adversarial.test.ts`, `tests/mcp.integration.test.ts`, `tests/conversationalAgent.test.ts`, `tests/voice.test.ts`, `tests/foodImages.test.ts`, `tests/guardrails.test.ts`, `tests/genieNlu.test.ts`)
- `npm run eval` (40 official dataset intents): **40 / 40 (100%)**, `0` violations
- `npm run eval:agent` (100 agent/false-confirmation/semantic cases): **100 / 100 (100%)**, `0` violations (ran in `deterministic-fallback-orchestrator` mode since `.env` has no live LLM API key)
- `npm run eval:200` (200 stress/concurrency/held-out cases): **200 / 200 (100%)**, `0` violations
- `npm run build`: **Passed cleanly**
- Live Browser E2E (`http://localhost:3000`, `1440x900` & `390x844`): **Passed** across light/dark modes, Group Order guest join (`/group/[shareCode]`), budget authorization, and Genie AI chat.

---

## 5. Known External Dependencies / Live LLM Note
- Live cloud LLM inference (Gemini / OpenAI-compatible) requires populating `GOOGLE_GENERATIVE_AI_API_KEY` or `OPENAI_API_KEY` / `OPENAI_BASE_URL` in `.env`. Without an external API key, `.env` defaults to deterministic offline MCP fallback (`MockLanguageModelV3` covers real tool orchestration and `429` failover in automated tests).
- Delivery partner GPS telemetry is an explicit deterministic 50 km/h simulator (`is_simulated: true`) for live demo visualization.
- Environment variable names (never store secrets in Git): `DATABASE_URL`, `JWT_SECRET`, `PORT`, `NEXT_PUBLIC_API_URL`, `MCP_SERVER_URL`, `CORS_ALLOWED_ORIGINS`, `EVAL_TOKEN_RATE_LIMIT`, `ORDER_SIM_STEP_MS`, `ENABLE_LIVE_WEATHER`, `WEATHER_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`.
