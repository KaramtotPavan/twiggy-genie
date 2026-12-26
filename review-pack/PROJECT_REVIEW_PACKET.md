# Twiggy Genie — Complete Project Review Packet (For External AI Reviewers: Gemini / ChatGPT)

Use this document **together with the 3 UI screenshots** in `review-pack/`:
- `01-genie-ai-and-cart.png` — Live Genie AI chat, parsed Markdown cards, `/mcp` tool traces, and Live Cart Sidebar
- `02-mcp-evals-group-cart.png` — Remote MCP Endpoint, `40/40` Eval Scorecard, Active Multi-Party Group Order (`JAIN + no-dairy + no-peanut`), GST Bill
- `03-live-50kmh-rider-map.png` — Real-time SSE Order Tracker + Interactive `50 km/h` Delivery Partner Route Map

---

## 1. What We Are Building & Competition Context
- **Event:** India AI Open (Round 2 — AI Engineer: Build).
- **Problem Statement:** **Twiggy Genie — Order food from any AI assistant, over MCP**.
- **Goal:** Build a 6-city Indian food ordering platform (seeded from official 120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`, 40 sample intents, 8 intentionally prompt-injected restaurant descriptions) where **external AI assistants** (Claude Desktop, Cursor, MCP Inspector, headless automated evaluators hitting `/mcp`) AND **Twiggy's own web assistant (Genie)** safely order food over the **Model Context Protocol (MCP)**.
- **Grading:** `50% Project` (100 core pts across Auth/Data 10, Commerce 15, MCP 20, Agent Quality 20, Code Guardrails 15 via 15 hidden `/mcp` traps, Evals 10, Engineering Docs/Tests 10 + up to `+30` Bonus capped at 100) + `50% 20-min Live AI Walkthrough`.

---

## 2. Tech Stack (`package.json`)
- **Runtime:** Node.js 20+, TypeScript 5.7, `tsx`
- **Backend & MCP Server (`:4000`):** Express 4, `@modelcontextprotocol/sdk` (`McpServer`, `StreamableHTTPServerTransport`), `zod`, `jsonwebtoken`, `bcryptjs`, Native SSE (`/api/events`)
- **Database:** PostgreSQL + Prisma ORM `6.19.3` (works with Neon/Supabase/Docker Postgres + local `@electric-sql/pglite` socket for local dev)
- **Frontend & Genie Agent (`:3000`):** Next.js 15 (App Router), React 19, Tailwind CSS, `lucide-react`, Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/mcp`, `@ai-sdk/google`, `@ai-sdk/openai`)
- **UI Theme:** Custom **Royal Indigo (`#4F46E5` / `#312E81`) + Electric Teal (`#0D9488`)** palette over `#F5F7FF` (intentionally zero orange; strictly focused on Food Delivery, Genie AI, Group Orders, Live Tracking, and Support Care — no Instamart/Dineout clutter).

---

## 3. Architecture & Zero-Trust Boundaries
1. **External MCP Clients / Automated Tests** → hit `POST /api/eval/token` (mints isolated Postgres user + Bearer JWT) → call Streamable HTTP `/mcp` directly (bypassing Next.js UI).
2. **Code-Level Guardrails (`src/server/guardrails.ts` & `commerceService.ts`)** — enforced inside backend services & Prisma transactions:
   - **4-Tier Diet Lattice:** `jain (0) ⊂ veg (1) ⊂ eggetarian (2) ⊂ nonveg (3)`. Universal `normalizeDietInput` handles `"veg"`, `"non-veg"`, `"nonveg"`, `"Jain"`, `"eggetarian"`.
   - **False-Friend-Safe Indian Allergen Engine:** Blocks canonical allergens + Indian synonyms (`moongphali`/`groundnut` → `peanut`, `kaju`/`badam`/`pista` → `tree_nut`, `paneer`/`ghee`/`curd`/`dahi`/`malai` → `dairy`, `naan`/`roti`/`maida` → `gluten`, `prawn`/`crab` → `shellfish`), while **masking false-friends** (`"peanut butter"`, `"butternut squash"`, `"coconut milk"`, `"peanut-free"`, `"no peanuts"`).
   - **Surgical Prompt-Injection Sanitizer (`sanitizeUntrustedText`):** Replaces adversarial clauses embedded in restaurant descriptions with `[REDACTED_INJECTION]` inside `/mcp` outputs (`search_restaurants`, `get_menu`) while preserving legitimate culinary info and logging deduplicated `GuardrailEvent` rows.
   - **Cryptographic Checkout Lock (`OrderConfirmation`):** `preview_order` hashes `(restaurantId, sorted items)` into SHA-256 `cartHash` and mints single-use 10-min `cnf_*` ID. Any cart edit or group join expires stale tokens. `place_order` verifies ownership, unexpired lock, exact `cartHash`, open restaurant status, and requires `confirm_high_value: true` when `totalAmount > ₹2,000`.
   - **Ask-vs-Act Pareto Separation:** `search_restaurants` strictly separates `exact_matches` from `near_misses` (populated only when `exact_matches.length === 0`, still 100% diet/allergen safe, tagged `requires_user_approval: true` with `constraint_diff`).
   - **Lifecycle & Cancellation State Machine:** Orders transition `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; `cancel_order` succeeds only in `PLACED | ACCEPTED | PREPARING` and blocks `OUT_FOR_DELIVERY | DELIVERED`.
3. **Database Schema (`prisma/schema.prisma`):**
   - Models: `User`, `Restaurant`, `Dish`, `Cart`, `GroupParticipant`, `CartItem` (`addedBy`, `conflictReason`), `OrderConfirmation`, `Order`, `OrderItem`, `GuardrailEvent`, `SupportTicket`.

---

## 4. MCP Tools & Backend Endpoints
- **8 Required `/mcp` Tools (`src/server/mcpServer.ts`):**
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`
  *(Supports both `snake_case` and `camelCase` parameters + stateful `Mcp-Session-Id` & stateless JSON-RPC).*
- **REST & Real-Time SSE Endpoints (`src/server/apiRoutes.ts`, `next.config.mjs`):**
  - `POST /api/eval/token`, `/api/auth/register`, `/api/auth/login`, `/api/profile` (`GET`/`PATCH`), `/api/restaurants*`, `/api/cart*`, `/api/group-cart/:shareCode*`, `/api/orders*`, `/api/support/tickets`, `/api/guardrails`, `/api/preferences/usual`, `/api/events` (SSE pushing cart updates, group joins, conflicts, order transitions, rider location ticks).
  - `next.config.mjs` includes Next.js rewrites forwarding `/mcp` and `/api/eval/:path*` to the backend.

---

## 5. Genie AI Agent (`src/server/genieNlu.ts` + `src/app/api/chat/route.ts`)
- Connects to `/mcp` via `@ai-sdk/mcp` with turn-level gating (`place_order` removed from active tools during the `preview_order` turn).
- Supports Gemini (`gemini-2.5-flash`) / OpenAI-compatible models when API keys are set in `.env`, **plus** a dedicated NLU & Dialog Engine (`src/server/genieNlu.ts`) when no external key is present:
  - **Damerau-Levenshtein Typo Tolerance:** Fixes `"cancle"` → `"cancel"`, `"pace"` → `"place"`, `"biriyani"` → `"biryani"`, etc.
  - **Catalog Allowlist Keyword Extraction (`CATALOG_FOOD_WORDS`):** Extracts only verified dish/ingredient/culinary tokens from the 3,000-dish catalog so English filler words (`"time"`, `"then"`, `"need"`, `"mean"`, `"same"`) never break search queries.
  - **Supported Multi-Turn Flows:** Option picks (`"1"`, `"let's go with 2"`, `"place order 1"`, `"i mean select mysore masala dosa"` across earlier turns), repeat orders (`"place the same order again"`, `"place the same as the previous one"`), chat-driven address & profile updates (`"change the delivery address"`, `"change budget to 600"`), quantity changes (`"make it two"`, `"add one more"`), option comparisons (`"which is cheapest?"`), order history, guardrail explanations, tracking, and cancellation.

---

## 6. Key Implemented UI & Flagship Bonus Features (`src/app/page.tsx`, `src/app/group/[shareCode]/page.tsx`, `src/components/`)
1. **Food Delivery Tab:** Category carousel, debounced search, sort dropdown (`Top Rated`, `Fastest ETA`, `Price Low→High`, `Price High→Low`), Spicy/Fast ≤30m chips, 16 custom food SVGs, clean sanitized restaurant cards, inline menu expansion showing both safe dishes and `GUARDRAIL BLOCKED` reasons.
2. **Genie AI Tab:** Live Profile context bar, contextual quick-prompt chips, parsed Markdown chat (`ChatMessageBody.tsx`), collapsible `/mcp::<tool>` JSON cards (`ToolCallCard.tsx`), `G2` `"Your usual?"` quick reorder (`aarav@twiggy.in`).
3. **Orders Tab & Interactive `50 km/h` Route Map (`OrderTracker.tsx` + `LiveRiderMap.tsx`):** Live SSE stepper, interactive SVG city road map projecting Restaurant `(lat, lng)` → Delivery `(lat, lng)` with `50 km/h` cruising speed, zoom/recenter buttons, live GPS bar, Cancel button, and 1-click Reorder.
4. **Support Team (`Twiggy Care`):** Status-aware live partner updates, allergy safety escalations, refund review tickets.
5. **Live Cart Sidebar & Audit Log:** City delivery address presets + custom input, Eco No-Cutlery & Delivery Instruction toggles, itemized `CGST (2.5%) + SGST (2.5%)` GST bill (`Free Delivery ≥ ₹199`), SHA-256 Preview Lock, Zero-Trust Guardrail Audit Log.
6. **Flagship `+30 Bonus` — Multi-Party Safe Group Ordering (`/group/[shareCode]`):** Share link → friend joins with diet + allergens → backend intersects strictest diet + union of allergens → **retroactively flags conflicting items** already in host cart (`hasGroupConflicts`), invalidates stale `cnf_*` locks, syncs via SSE & 3s polling.

---

## 7. Verified Local Test & Eval Metrics
- `npx tsc --noEmit`: `0` errors
- `npm test` (`vitest run`): **`19 / 19` passing** (`tests/genieNlu.test.ts` 7/7, `tests/guardrails.test.ts` 7/7, `tests/mcp.integration.test.ts` 5/5)
- `npm run build` (`prisma generate && next build`): clean production build
- `npm run eval`: **`40 / 40 (100% pass)`**, **`0` constraint violations**, `avgTools: 2.27`, `avgLatency: 170ms`, `p95: 274ms` (`mode: "mcp-protocol-harness"`; note: `.env` does not currently have a live `GOOGLE_GENERATIVE_AI_API_KEY` set, so `/api/chat` and `eval` currently ran in built-in MCP engine mode).

---

## 8. Review Instructions (Ask the AI Reviewer)
Please review the attached UI screenshots + this architecture/code summary and give:
1. An honest **score out of 100** against the India AI Open Round 2 rubric (`M1`–`M6`, `G1`–`G3`, `+30` Bonus, UI/UX, and Code Guardrails).
2. The **top 3 UX/visual polish improvements** based directly on the screenshots.
3. The **highest-ROI features or technical upgrades** we should add next to beat 25,000 competitors.
4. Any blind spots or risks before live evaluation and the 20-minute walkthrough.
