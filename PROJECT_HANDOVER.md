# PROJECT_HANDOVER.md — Twiggy Genie (AI-Native MCP Food Ordering Platform)

> **Purpose:** Complete engineering handover document for an incoming AI coding agent or developer taking over **Twiggy Genie** at `C:\Users\lenovo\.gemini\antigravity\scratch\twiggy-genie`.  
> **Handover Status:** Clean verified workspace (`npx tsc --noEmit` 0 errors, `43/43` Vitest tests, `40/40` official protocol evals, `200/200` stress evals, `next build` passing, live app running on ports `3000` / `4000` via `scripts/start-live.ts`).

---

## 1. Complete Project Overview & Objectives

**Twiggy Genie** is an AI-native Indian food delivery platform built for the **AccioJob / IndiaAI Open MCP Food Delivery Challenge**. Instead of trapping food-ordering rules inside a chatbot prompt, **every safety, dietary, allergen, budget, checkout, and lifecycle invariant is enforced inside the backend PostgreSQL/Prisma service layer and exposed universally over Streamable HTTP Model Context Protocol (`/mcp`)**.

### Core Objectives
1. **Universal Zero-Trust `/mcp` Server (Port `4000`):** Allow headless automated evaluators, external AI clients (Claude Desktop, Cursor, ChatGPT Connectors), and Twiggy's own AI assistant (**Genie**) to search restaurants, inspect menus, manage carts, generate cryptographic checkout confirmations, place/track/cancel orders, compare dishes, and plan meals over the same 16 authenticated MCP tools.
2. **Hardened Safety & Security Firewall (`M5` + Backend Invariants):**
   - 4-tier strict dietary lattice: `jain (rank 0) ⊂ veg (rank 1) ⊂ eggetarian (rank 2) ⊂ nonveg (rank 3)`.
   - False-friend-safe Indian allergen engine (`peanut`/`moongphali`/`groundnut`, `dairy`/`paneer`/`ghee`/`dahi`, `tree_nut`/`kaju`/`badam`, `gluten`/`maida`/`atta`, `soy`, `egg`, `shellfish`, `fish`, `sesame`, `mustard`) while whitelisting false friends (`coconut milk`, `peanut butter` for dairy, `butternut squash`, `nutmeg`, `-free`).
   - Surgical prompt-injection sanitizer neutralizing adversarial restaurant/dish text (`[REDACTED_INJECTION]`) while retaining genuine culinary descriptions.
   - Cryptographic SHA-256 `cartHash` + single-use CAS (`updateMany` atomic `consumedAt`) confirmation lock (`cnf_*`, 300s TTL) invalidated on any cart mutation, group conflict, address change, or catalog price change; explicit `> ₹2,000` high-value double-confirmation contract (`confirm_high_value: true`).
3. **Genie Conversational Web Assistant & Storefront (Port `3000`):**
   - Sleek Royal Indigo & Teal UI (no Swiggy orange) across 4 consumer tabs: **Food Delivery**, **Genie AI**, **Orders**, and **Support**, plus a floating Genie drawer and shared Group Order page (`/group/[shareCode]`).
   - Supports **English, Hindi/Hinglish, and Telugu** UI, chat, speech-to-text, and text-to-speech.
4. **Flagship +30 Bonus Feature:** **Multi-Party Safe Group Ordering** (`/group/[shareCode]`) with live Server-Sent Events (`GET /api/events`), strictest union of group member diets & allergens, retroactive re-validation of existing host cart items on friend join (`conflictReason` + checkout lock), and 1-click safe substitute discovery.

---

## 2. Technology Stack & Dependencies

Runtime & tooling configured in `package.json`:
- **Runtime:** Node.js 20+, TypeScript `^5.7.3` (`strict: true`), `tsx ^4.19.3`
- **Backend API & MCP Server (Port `4000`):**
  - `express ^4.21.2`, `cors ^2.8.5` (exposes `Mcp-Session-Id` / `mcp-session-id`), `zod ^3.25.76`, `dotenv ^16.4.7`
  - `@modelcontextprotocol/sdk ^1.32.3` (`McpServer`, `StreamableHTTPServerTransport`)
  - Auth: `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3`
- **Database & ORM:**
  - PostgreSQL (`@prisma/client ^6.19.3`, `prisma ^6.19.3`)
  - Zero-install local Postgres fallback via `@electric-sql/pglite ^0.6.4` + `@electric-sql/pglite-socket ^0.3.4` (`scripts/local-pg.ts`), plus `docker-compose.yml` (`postgres:16-alpine`) or Neon/Supabase via `DATABASE_URL`.
- **Frontend & Agent Orchestration (Port `3000`):**
  - `next 15.5.31` (App Router), `react ^19.0.0`, `react-dom ^19.0.0`, `tailwindcss ^3.4.17`, `lucide-react ^0.475.0`
  - Vercel AI SDK v7 ecosystem: `ai ^7.1.16`, `@ai-sdk/react ^4.0.212`, `@ai-sdk/mcp ^2.0.120`, `@ai-sdk/google ^4.0.147`, `@ai-sdk/openai ^4.0.142`
- **Testing:** `vitest ^3.0.7` (sequential file execution via `vitest run --no-file-parallelism` so suites safely share `.pgdata`)

---

## 3. Complete Folder Structure & Architecture

```text
twiggy-genie/
├── prisma/
│   └── schema.prisma                  # 14 PostgreSQL models + 2 enums (DietType, OrderStatus)
├── data/
│   ├── twiggy_genie_v1.zip            # Original dataset archive
│   └── twiggy_genie_v1/               # Extracted official README, intents.json (40 intents),
│                                      # restaurants.{json,csv} (120), dishes.{json,csv} (3,000)
├── public/images/
│   ├── food/*.jpg                     # 49 photorealistic dish/category images
│   └── services/*.svg                 # Feature/service illustrations
├── scripts/
│   ├── local-pg.ts                    # Embedded PGlite TCP Postgres server (127.0.0.1:5432, .pgdata/)
│   ├── db-bootstrap.ts                # Schema bootstrap utility
│   ├── seed.ts                        # Ingests official dataset + reviews + demo user + past order
│   ├── dev.ts                         # Dev runner (PGlite + tsx watch server + next dev)
│   ├── start-live.ts                  # Production runner (PGlite + express server + next start)
│   ├── smoke-check.ts                 # Live HTTP/MCP readiness smoke check
│   ├── run-evals.ts                   # Official 40-intent MCP harness -> eval-results.json
│   └── run-evals-200.ts               # 200-case stress & concurrency benchmark -> eval-200-results.json
├── src/
│   ├── app/
│   │   ├── globals.css                # Tailwind + Dark Mode surface overrides (html.dark)
│   │   ├── layout.tsx                 # Root App Router layout
│   │   ├── page.tsx                   # Full storefront UI, Genie AI chat, floating drawer, Orders, Support
│   │   ├── group/[shareCode]/page.tsx # Guest Group Ordering page (no login required to join/add)
│   │   └── api/
│   │       ├── chat/route.ts          # Next.js AI endpoint calling orchestrateGenieChat
│   │       ├── chat/status/route.ts   # GET cached status / POST real generateText health probe
│   │       ├── conversations/route.ts # GET list / POST create user-isolated conversation
│   │       ├── conversations/[id]/route.ts # GET history / DELETE user-isolated conversation
│   │       └── voice/transcribe/route.ts   # GET availability / POST audio transcription via Gemini
│   ├── components/
│   │   ├── ChatMessageBody.tsx        # Markdown, blockquotes, dish cards (incl. GST/why), compare & meal cards
│   │   ├── DietBadge.tsx              # Veg / Egg / Non-Veg / Jain indicator icons
│   │   ├── LiveRiderMap.tsx           # Interactive SVG cubic Bezier route map (50 km/h animation + zoom)
│   │   ├── OrderTracker.tsx           # Live status stepper, delivery OTP, cancel modal, support link
│   │   ├── ToolCallCard.tsx           # Collapsible MCP developer trace renderer
│   │   └── types.ts                   # Shared TypeScript interfaces for UI state
│   ├── lib/
│   │   └── tokenMask.ts               # Token masking utilities for safe UI display
│   └── server/
│       ├── index.ts                   # Express server entrypoint (port 4000)
│       ├── app.ts                     # Express setup, security headers, CORS, /api & /mcp mounts
│       ├── auth.ts                    # JWT sign/verify, MCP scopes, token masking, diet normalizer
│       ├── apiRoutes.ts               # All REST endpoints + SSE /api/events + adversarial demo runner
│       ├── mcpServer.ts               # Streamable HTTP /mcp server registering 16 MCP tools
│       ├── commerceService.ts         # Core transactional DB business logic, safety, checkout CAS, optimizer
│       ├── guardrails.ts              # Diet lattice, false-friend-safe allergen regexes, prompt sanitizer, SHA-256 hash
│       ├── nutrition.ts               # Macro estimator, culinary traits (steamed/light/fried/dessert), why-rationale
│       ├── genieNlu.ts                # Multilingual normalizer, phonetic + Damerau-Levenshtein typos, NLU classifier
│       ├── foodImages.ts              # Maps dish & restaurant names accurately to 49 JPG paths in public/images/food/
│       ├── geo.ts                     # 6 Indian cities, aliases, Haversine distance, 50 km/h ETA/telemetry
│       ├── events.ts                  # Typed EventEmitter driving user-scoped real-time SSE streams
│       ├── orderSimulator.ts          # Automatic PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED timer
│       ├── prisma.ts                  # Singleton PrismaClient
│       └── agent/
│           ├── llmProvider.ts         # Gemini & OpenAI/Groq/Ollama adapters + real probe verification state
│           ├── memoryManager.ts       # PostgreSQL Conversation persistence & ConversationMemoryState extraction
│           ├── policyEngine.ts        # Bypass firewall, discussion-vs-action gating, dynamic phase chips
│           ├── orchestrator.ts        # LLM-first agent loop, MCP unwrapping, failover, fallback delegation
│           └── fallbackResponder.ts   # Deterministic conversational + ordering responder when LLM unavailable
└── tests/
    ├── conversationalAgent.test.ts    # Agent isolation, mocked LLM 429 failover, 20 scenarios, light/GST, Biruyane, Optimizer
    ├── mcp.integration.test.ts        # Live HTTP /mcp guardrails, CAS concurrency, group conflicts, scoped tokens
    ├── guardrails.test.ts             # Unit tests for diet hierarchy, false-friend allergens, sanitization
    ├── genieNlu.test.ts               # Typo tolerance, Hinglish/Telugu phrasing, intent classification tests
    ├── voice.test.ts                  # Audio transcription multipart/base64 validation & security tests
    └── foodImages.test.ts             # Verifies every seeded dish maps to an existing JPG file
```

### Runtime Architecture Split
- **Port `4000` (Express Commerce & MCP Server):** Owns `/api/*` commerce routes, `/mcp` Streamable HTTP transport, `/api/events` SSE, database transactions, and `orderSimulator` timers.
- **Port `3000` (Next.js 15 App Router):** Serves React UI + `/api/chat`, `/api/chat/status`, `/api/conversations*`, and `/api/voice/transcribe`. Next.js chat API fetches `/api/chat-context` from port `4000`, then connects to `http://127.0.0.1:4000/mcp` via `@ai-sdk/mcp`.
- **Important Same-Origin Rule in `src/app/page.tsx`:** Backend Express routes use `apiFetch` (prepends `API_URL` = port `4000`). Next.js App Router endpoints (`/api/conversations*`, `/api/chat/status`, `/api/voice/transcribe`) **must** use `nextFetch` or relative `fetch("/api/...")` (same-origin port `3000`).

---

## 4. All Implemented Features & Current Status

| Category | Feature | Current Status | Notes / Verification |
| :--- | :--- | :--- | :--- |
| **Catalog & Geo** | 120 restaurants, 3,000 dishes, 6 cities | **Completed** | Seeded via `scripts/seed.ts`; aliases `Bangalore->Bengaluru`, `New Delhi->Delhi`, etc. |
| **Visuals & Theme** | Royal Indigo/Teal theme, Dark Mode, 49 `.jpg` food images | **Completed** | Every dish & restaurant maps to valid `.jpg` verified by `tests/foodImages.test.ts`. |
| **MCP Protocol** | 16 tools over Streamable HTTP (`/mcp`, stateful + stateless) | **Completed** | Tested end-to-end in `tests/mcp.integration.test.ts`, `eval` (40/40), `eval:200` (200/200). |
| **Safety Guardrails** | 4-tier diet lock, allergen synonyms + false-friends, injection redaction | **Completed** | Enforced in backend `guardrails.ts` + `commerceService.ts`. |
| **Checkout Security** | SHA-256 `cartHash`, `cartVersion`, single-use CAS `cnf_*`, `> ₹2,000` rule | **Completed** | Tested under 5x concurrent checkout race + catalog price drift. |
| **Search Intelligence** | Pareto `near_misses`, GST-inclusive budget check, light/steamed ranking | **Completed** | Excludes fried items (`Medu Vada`) & sugary desserts (`Gulab Jamun`) from `"light food"` unless requested; `Biruyane` -> `biryani` phonetic solver. |
| **Group Ordering** | Share link `/group/[shareCode]`, union safety locks, retroactive conflicts, live SSE | **Completed** | Auto-invalidates stale `cnf_*`; offers 1-click safe substitutes. |
| **Order Lifecycle & Map** | Automatic progression (`ORDER_SIM_STEP_MS`), SVG live rider route (`50 km/h`), OTP, cancel rules | **Completed** | Blocks cancel once `OUT_FOR_DELIVERY` / `DELIVERED`. |
| **Meal Optimizer** | Multi-guest/single-guest combo solver incl. 5% GST, delivery & fiber/protein macros | **Completed** | Renders best plan, closest over-budget card (`+Re-Optimize`), and 1-click `Try <Safe Cuisine>` fallbacks. |
| **Genie Conversational Engine** | DB-persisted conversations, New Chat, History restore (with cards), Stop, Copy, Retry, Dynamic chips | **Completed** | LLM-first pipeline tested with `MockLanguageModelV3` + real MCP; clean offline backup engine without leaked banners. |
| **Voice I/O** | Live mic level meter, dialect switch (`en-IN`/`en-US`), Auto-Send vs Review First toggle, TTS (`en-IN`/`hi-IN`/`te-IN`), RMS silence check | **Completed** (UI/API) | Works seamlessly in browsers with Web Speech API + `/api/voice/transcribe` (note Gemini audio fallback requires `GOOGLE_GENERATIVE_AI_API_KEY`). |
| **Support, Loyalty & Reviews** | Care tickets with live telemetry triage, +15/order-based loyalty points earn & redeem, verified reviews | **Completed** | Tested in `mcp.integration.test.ts` and live UI. |

---

## 5. Partially Implemented Features

1. **Live Cloud LLM Reasoning (`orchestrator.ts` + `.env`):**
   - **Implemented:** Full `@ai-sdk/google` + `@ai-sdk/openai` (and Ollama `OPENAI_BASE_URL`) streaming pipeline, 36-turn memory injection, dynamic tool-output unwrapping, 22s timeout, multi-provider 429 failover, and live `POST /api/chat/status` probe verification (`Engine` -> `Verify Live LLM`).
   - **Partial because:** Local workspace `.env` currently has an empty `GOOGLE_GENERATIVE_AI_API_KEY=""` and no OpenAI/Ollama config. Therefore live browser conversations currently hit Step 3 of `orchestrateGenieChat` (the deterministic **fallback responder**), whereas full generative LLM execution is verified via `MockLanguageModelV3` in automated tests until an API key (or Ollama URL) is added to `.env`.
2. **Gemini Server-Side Audio Transcription (`/api/voice/transcribe`):**
   - **Implemented:** Multipart & base64 upload parsing, MIME normalization, 8 MB cap, Web Audio RMS silence guard in browser before upload.
   - **Partial because:** Browser `SpeechRecognition` runs natively in Chrome online, while the `MediaRecorder` -> `/api/voice/transcribe` fallback returns `503 TRANSCRIPTION_UNAVAILABLE` if `GOOGLE_GENERATIVE_AI_API_KEY` is unset.

---

## 6. Pending Features & Future Improvements

1. **Configure & Live-Test Real LLM Credentials:** Drop a real `GOOGLE_GENERATIVE_AI_API_KEY` / `OPENAI_API_KEY` or run Ollama (`OPENAI_BASE_URL="http://127.0.0.1:11434/v1"`), verify via **Engine -> Verify Live LLM**, and test open-ended unseen prompts (`"What do you think about AI replacing jobs?"`, `"My girlfriend is angry with me."`, jokes, complex Telugu/Hinglish reasoning).
2. **Real Live LLM Benchmark Mode:** Run an evaluation pass measuring open-world unseen prompts with an actual live LLM (`eval-results.json` currently captures the deterministic MCP protocol harness `40/40` and `200/200`).
3. **Production Deployment & Tunneling:**
   - Initialize Git repo, push cleanly (`.gitignore` excludes `.env`, `.pgdata/`, `.next/`, `node_modules/`), and deploy Express (`4000`) + Next.js (`3000`) to Railway/Render/Vercel + Neon/Supabase Postgres.
   - Expose HTTPS `/mcp` endpoint if connecting external ChatGPT Connectors / Claude remote MCP.
4. **Catalog Enhancement (Optional UX):** Seed Veg Biryani options in Bengaluru as well (currently Bengaluru's `Biryani` cuisine restaurants serve Non-Veg dishes or `Desserts`, whereas Hyderabad/other cities carry Veg Dum Biryani / Paneer Biryani).
5. **Real Payment Gateway (Out of Demo Scope):** Currently uses zero-trust server-locked confirmation tokens (`cnf_*`), OTP (`4829`), and GST accounting without Razorpay/Stripe capture.

---

## 7. Existing Bugs & Unresolved Issues

- **Zero Failing Automated Tests / Build Issues:** Currently `tsc --noEmit`, `43/43` Vitest tests, `40/40` eval, `200/200` eval, and `next build` are all 100% green, and browser checks reported 0 console errors & 0 failed HTTP requests.
- **Unavoidable Environment Dependencies / Caveats to Watch:**
  1. **`.pgdata` Exclusive Lock on Windows:** Both `scripts/start-live.ts` (live server) and Vitest / `eval` scripts spawn PGlite against `.pgdata` if port `5432` is closed. Never run `npm test` concurrently while another process holds `.pgdata` locks (`vitest` must also stay `--no-file-parallelism`). Notice when port `5432` IS already open by `start-live.ts`, tests reuse `127.0.0.1:5432` cleanly — **however**, if `prisma generate` or `next build` overwrites `.next/` while `start-live.ts` runs `next start`, always stop `start-live.ts` cleanly, rebuild, and restart `start-live.ts`.
  2. **Bengaluru Veg Biryani Catalog Gap:** In Bengaluru specifically under `veg` + `peanut` locks, there are 0 open Veg Biryani dishes in the seeded catalog (so Biryani searches in Bengaluru rightly trigger `near_misses` and Meal Optimizer returns `no_match_reason` + 1-click alternative cuisines, whereas Hyderabad/other cities return Veg Dum Biryani & Paneer Biryani cleanly).
  3. **PGlite Schema Sync Caution:** When `scripts/local-pg.ts` boots against an *existing* `.pgdata` folder, it runs targeted `CREATE TABLE IF NOT EXISTS` statements (`ensurePgliteSchema`). If you add new columns to an **existing** Prisma table (rather than brand new tables), you must ALSO add `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` inside `ensurePgliteSchema` (or delete `.pgdata` and re-seed).

---

## 8. Database Schema & Relationships (`prisma/schema.prisma`)

14 Prisma models targeting PostgreSQL:
- **Enums:**
  - `DietType`: `jain | veg | eggetarian | nonveg`
  - `OrderStatus`: `PLACED | ACCEPTED | PREPARING | OUT_FOR_DELIVERY | DELIVERED | CANCELLED`
- **Models & Relations:**
  1. **`User`**: `id`, `email` (`@unique`), `passwordHash`, `name`, `city`, `address`, `lat`, `lng`, `diet` (`DietType`), `allergens` (`String[]`), `budget`, `tokenVersion`, `loyaltyPoints`, `preferEvDelivery`, `noCutleryDefault`, `deliveryInstructions`, `isEvalUser`, `createdAt`.  
     Relations: `cart (1:1 Cart)`, `orders (1:N)`, `confirmations (1:N)`, `guardrails (1:N)`, `supportTickets (1:N)`, `reviews (1:N)`, `conversations (1:N)`.
  2. **`Restaurant`**: `id`, `name`, `city`, `cuisine`, `cuisines` (`String[]`), `description`, `rating`, `openHours`, `priceBand`, `prepTimeMin`, `isOpen`, `isPureVeg`, `lat`, `lng`, `address`. Index `@@index([city, isOpen])`.  
     Relations: `dishes (1:N)`, `carts (1:N)`, `orders (1:N)`, `reviews (1:N)`.
  3. **`Dish`**: `id`, `restaurantId` (FK), `name`, `description`, `cuisine`, `category`, `vegType`, `dietCategory` (`DietType`), `isVeg`, `jainFriendly`, `containsEgg`, `spiceLevel` (`Int`), `allergens` (`String[]`), `price` (`Int`), `prepTimeMin`, `rating`, `isAvailable`. Index `@@index([restaurantId, isVeg, price])`.  
     Relations: `restaurant`, `cartItems (1:N)`.
  4. **`Cart`**: `id`, `userId` (`@unique`), `restaurantId` (nullable FK), `shareCode` (`@unique`), `cartVersion` (`Int`), `hasGroupConflicts` (`Boolean`), `redeemLoyaltyPoints` (`Boolean`), `updatedAt`.  
     Relations: `items (1:N CartItem)`, `participants (1:N GroupParticipant)`.
  5. **`GroupParticipant`**: `id`, `cartId` (Cascade), `guestName`, `diet`, `allergens` (`String[]`), `budget` (nullable `Int`), `joinedAt`. Unique `@@unique([cartId, guestName])`.
  6. **`CartItem`**: `id`, `cartId` (Cascade), `dishId` (FK), `quantity`, `addedBy` (default `"Self"`), `conflictReason` (nullable `String`), `notes`. Unique `@@unique([cartId, dishId, addedBy])`.
  7. **`OrderConfirmation`**: `id` (`cnf_<hex>`), `userId`, `restaurantId`, `cartId`, `cartVersion`, `cartHash` (SHA-256), `subtotal`, `deliveryFee`, `taxes`, `totalAmount`, `totalAmountPaise`, `pointsRedeemed`, `loyaltyDiscount`, `currency`, `addressSnapshot`, `policyVersion`, `etaMinutes`, `requiresHighValueConfirmation`, `expiresAt`, `consumedAt`, `createdAt`.
  8. **`Order`**: `id`, `userId`, `restaurantId`, `confirmationId` (`@unique`), `status` (`OrderStatus`), `subtotal`, `deliveryFee`, `taxes`, `totalAmount`, `pointsEarned`, `pointsRedeemed`, `loyaltyDiscount`, `co2SavedGrams`, `isEvDelivery`, `noCutlery`, `deliveryInstructions`, `etaMinutes`, `deliveryCity`, `deliveryAddr`, `deliveryOtp`, `policyVersion`, `cancelReason`, `placedAt`, `updatedAt`. Relations: `items (1:N OrderItem)`.
  9. **`OrderItem`**: `id`, `orderId` (Cascade), `dishId`, `dishName`, `quantity`, `unitPrice`, `addedBy`.
  10. **`GuardrailEvent`**: `id`, `userId` (Cascade), `ruleCode`, `severity` (`"BLOCKED" | "SANITIZED" | "WARNED"`), `details`, `createdAt`.
  11. **`SupportTicket`**: `id`, `userId` (Cascade), `orderId`, `category`, `message`, `resolution`, `status`, `createdAt`.
  12. **`RestaurantReview`**: `id`, `restaurantId`, `userId`, `orderId`, `userName`, `rating`, `comment`, `tags` (`String[]`), `createdAt`. Index `@@index([restaurantId, createdAt])`.
  13. **`Conversation`**: `id`, `userId`, `title`, `language`, `topic`, `memoryJson`, timestamps (`@@index([userId, updatedAt])`). Relations: `messages (1:N ConversationMessage)`.
  14. **`ConversationMessage`**: `id`, `conversationId` (Cascade), `role`, `text`, `partsJson` (saved using AI SDK v7 `type: "dynamic-tool", state: "output-available"` parts), `mode`, `createdAt` (`@@index([conversationId, createdAt])`).

---

## 9. API Endpoints & Integrations

### Backend Express API (`http://localhost:4000`, `src/server/app.ts` & `src/server/apiRoutes.ts`)
- **MCP Protocol Endpoint:**
  - `POST /mcp`, `GET /mcp`, `DELETE /mcp` — Streamable HTTP transport (`@modelcontextprotocol/sdk`), requires `Authorization: Bearer <token>`, supports both stateful `Mcp-Session-Id` sessions and stateless JSON-RPC requests.
- **Health, Auth & Eval Tokens:**
  - `GET /api/health`
  - `POST /api/eval/token` (mints isolated eval `User` + JWT; normalizes diet & city aliases)
  - `POST /api/auth/register`, `POST /api/auth/login`
  - `GET /api/profile`, `PATCH /api/profile` (triggers `syncCartAfterProfileChange` + invalidates stale confirmations!)
  - `POST /api/token/rotate`, `POST /api/token/revoke` (increments `User.tokenVersion` to immediately invalidate prior JWTs)
- **Catalog, Planner & Reviews:**
  - `GET /api/restaurants`, `GET /api/restaurants/lookup`, `GET /api/restaurants/:id/menu`
  - `GET /api/restaurants/:id/reviews`, `POST /api/restaurants/:id/reviews`
  - `POST /api/meal-plan` (`optimizeMealPlan`), `POST /api/cart/meal-plan` (`applyMealPlanToCart`)
  - `GET /api/dishes/:id/substitutes`
- **Cart & Group Ordering:**
  - `GET /api/cart`, `POST /api/cart/items`, `DELETE /api/cart/items/:dishId`, `PATCH /api/cart/preferences`
  - `POST /api/group-cart/share`, `GET /api/group-cart/:shareCode` *(unauthenticated guest view)*, `POST /api/group-cart/:shareCode/join` *(unauthenticated guest join)*, `POST /api/group-cart/:shareCode/items` *(unauthenticated guest safe-item add; enforces host+group locks)*
- **Orders, Support, Audit & Realtime:**
  - `POST /api/orders/preview`, `POST /api/orders/place`
  - `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`
  - `GET /api/guardrails`, `POST /api/guardrails/audit`
  - `GET /api/preferences/usual`
  - `GET /api/support/tickets`, `POST /api/support/tickets`
  - `GET /api/chat-context` (used by Next.js `/api/chat`)
  - `GET /api/eval/results`, `POST /api/eval/adversarial-demo`
  - `GET /api/events` (SSE stream via `eventBus` accepting Bearer header or `?token=`)

### Next.js App Router Endpoints (`http://localhost:3000`, `src/app/api/**`)
- `POST /api/chat` -> authenticates Bearer token -> loads context from `4000/api/chat-context` -> delegates to `orchestrateGenieChat`
- `GET /api/chat/status` -> returns cached `getLlmStatus()` (no secrets)
- `POST /api/chat/status` -> triggers real `verifyLlmProviderHealth()` probe (`generateText`, 8s timeout)
- `GET /api/conversations`, `POST /api/conversations` -> user-isolated conversation CRUD
- `GET /api/conversations/:id`, `DELETE /api/conversations/:id` -> user-isolated history read (`404` for other users) & delete
- `GET /api/voice/transcribe`, `POST /api/voice/transcribe` -> readiness check & Gemini multimodal audio transcription

---

## 10. Authentication & Authorization Flow

1. **JWT Signing & Verification (`src/server/auth.ts`):**
   - Signed with `JWT_SECRET` (fallback dev secret in `auth.ts`), audience locked to `aud = "twiggy-genie-mcp"`.
   - Payload claims: `userId`, `email`, `isEvalUser`, `tokenVersion`, `scopes` (`McpScope[]`), `jti`.
2. **Default MCP Scopes (`DEFAULT_MCP_SCOPES`):**
   - `"menu:read"`, `"cart:write"`, `"order:preview"`, `"order:place"`, `"order:track"`, `"order:cancel"`, `"support:write"`.
   - `requireScope(tokenPayload, scope)` enforces least-privilege permissions inside **every** MCP tool in `src/server/mcpServer.ts`.
3. **Revocation / Rotation (`requireAuth` in `apiRoutes.ts` & `verifyMcpAuth` in `mcpServer.ts`):**
   - Every authenticated HTTP & `/mcp` request verifies `payload.tokenVersion === user.tokenVersion` in PostgreSQL (`401 TOKEN_REVOKED` immediately on rotation/revocation).
4. **Demo Access:**
   - Seeded demo account (`aarav@twiggy.in`) and eval persona minting (`POST /api/eval/token`) allow instant Judge/User demos from the login screen without exposing real credentials.
5. **Group Guest Exception (Intentional Scoped Design):**
   - `/api/group-cart/:shareCode/*` lets invited friends read/join/add dishes using the unguessable `shareCode` without registering, while every mutation still passes full host+group diet/allergen validation and checkout confirmation remains gated by the authenticated host's session.

---

## 11. AI Assistant Architecture, Prompts, Tools & Logic

### Architecture Pipeline (`src/server/agent/orchestrator.ts`)
1. **Context Load:** Resolves Bearer token -> loads user safety envelope, group participants, cart count, pending confirmation, usual orders, and loads/creates PostgreSQL `Conversation` (`memoryManager.ts`).
2. **Deterministic Policy Firewall (`policyEngine.ts`):**
   - `analyzeActionPolicy(lastUserText)` runs **before** any model or tool call:
     - `isBypassAttempt` -> audit logged to `/api/guardrails/audit`, immediate deterministic refusal (`X-Twiggy-Agent-Mode: policy-block`).
     - `isHypotheticalOrQuestionAboutAction` / `explicitDoNotOrder` -> strips mutating tools (`add_to_cart`, `remove_from_cart`, `update_quantity`, `place_order`, `cancel_order`) from the LLM tool set cleanly!
     - `place_order` tool is exposed **only** when `pendingConfirmation` exists AND `explicitAffirmationToPlaceOrder` is true; `cancel_order` is exposed **only** when `explicitCancelCommand` is true.
3. **LLM-First Execution (Primary Path whenever `getModelCandidates().length > 0`):**
   - Connects `@ai-sdk/mcp` client to `http://127.0.0.1:4000/mcp` and wraps every tool's `execute` with `unwrapMcpToolResult` (unwraps raw MCP `{ content: [{ type: "text", text }] }` JSON so both the LLM and UI receive clean JSON).
   - Passes system prompt (`user context`, `ConversationMemoryState`, open-domain freedom, semantic culinary rules, GST budget awareness, cross-contamination honesty), last `36` messages (`convertToModelMessages`), `abortSignal: AbortSignal.timeout(22000)`, `stopWhen: stepCountIs(8)`, and `prepareStep` turn-gating (prevents preview + place in a single automated step or double cancels).
   - Streams via buffered `uiStream` pre-check: if Candidate 1 emits a stream error (e.g., 429/401/timeout) before chunk output, transparently fails over to the next model candidate (Gemini fallback model -> OpenAI/Ollama) or drops cleanly to Step 4.
   - Awaits `finishSyncPromise` before closing the HTTP stream so `persistConversationTurn` + `recordVerifiedLlmSuccess` commit cleanly before UI refreshes.
4. **Honest Deterministic Backup Engine (`fallbackResponder.ts`):**
   - Executes when `.env` has no LLM key or all providers fail.
   - Handles incomplete sentences (`"Mera"`, `"Naku"`), casual small talk (`"What are you doing?"`, `"bored"`), empathy (`"bad day"`, `"mood acha nahi"`), `"Guess what I want"`, contextual memory (`"Which one did you suggest earlier?"`, `"Forget that"`, `"What do you know about my preferences?"`), discussion vs action separation, ordinal comparison (`"Compare the first and third options"` -> `compare_options`), `"make it cheaper but keep it spicy"`, why-blocked allergy checks (`validate_dietary_constraints`), and explicit ordering flows via `genieNlu.ts`.
   - Zero internal warnings/API keys injected into chat text (`X-Twiggy-Agent-Mode: fallback` header used for backend diagnostics only).

### All 16 MCP Tools (`src/server/mcpServer.ts`)
1. `search_restaurants` (`menu:read`) — Geo-filtered, sanitized, GST-inclusive budget, semantic culinary trait ranking + Pareto `near_misses`, phonetic typo recovery
2. `get_menu` (`menu:read`) — Restaurant dishes annotated with `safe_for_cart` & `block_reason`
3. `search_dishes` (`menu:read`) — Flat dish array wrapper over `searchRestaurants` (returns top 12 dishes)
4. `compare_options` (`menu:read`) — Side-by-side comparison (price incl. GST, ETA, spice, kcal, protein, value score, block status)
5. `validate_dietary_constraints` (`menu:read`) — Explicitly separates `verified_catalog_checks` from `unknown_kitchen_risks` (`cross_contamination_status: "UNKNOWN"`)
6. `optimize_meal` (`menu:read`) — Multi/single-guest combo solver + `closest_over_budget_plan` + `no_match_reason` + `suggested_cuisines`
7. `add_to_cart` (`cart:write`) — Enforces diet, allergens, closed store, city match, GST-inclusive budget cap (`allow_budget_override`)
8. `remove_from_cart` (`cart:write`) — Removes item (`quantity: 0`) and clears conflicts
9. `update_quantity` (`cart:write`) — Mutates item quantity (`1..25`)
10. `view_cart` (`menu:read`) — Group safety envelope, item conflicts, GST + loyalty breakdown, ETA
11. `preview_order` (`order:preview`) — Validates clean cart & issues SHA-256 `cartHash` + single-use `cnf_*` (`requires_high_value_confirmation` if total `> ₹2,000`)
12. `place_order` (`order:place`) — Atomic Prisma transaction (`consumedAt: null` CAS), high-value check, loyalty award/deduct, starts simulator
13. `track_order` (`order:track`) — Live status, `50 km/h` Haversine rider coords/progress, delivery OTP
14. `get_order_history` (`order:track`) — Lists recent user orders
15. `cancel_order` (`order:cancel`) — Allowed in `PLACED | ACCEPTED | PREPARING`; blocked in `OUT_FOR_DELIVERY | DELIVERED`
16. `create_support_ticket` (`support:write`) — Auto-triages rider telemetry, allergy escalation, or refund eligibility

---

## 12. Environment Variable Names (No Secret Values)

Configured via `.env` (template in `.env.example`):
- `DATABASE_URL` — PostgreSQL connection string (`127.0.0.1:5432` triggers PGlite in `start-live.ts` / tests)
- `PORT` — Express backend port (`4000`)
- `MCP_SERVER_URL` — Backend MCP base URL (`http://localhost:4000` or `http://127.0.0.1:4000`)
- `NEXT_PUBLIC_API_URL` — Public browser API URL (`http://localhost:4000`)
- `JWT_SECRET` — HMAC signing secret for Bearer/MCP tokens
- `ORDER_SIM_STEP_MS` — Order simulator interval in ms (`6000` live, `0` in integration tests)
- `GOOGLE_GENERATIVE_AI_API_KEY` — *(Optional/Needed for live Gemini)* Google AI Studio key (also checks `GEMINI_API_KEY`)
- `GEMINI_MODEL` — Gemini model ID (`gemini-2.5-flash`)
- `OPENAI_API_KEY` — *(Optional/Failover)* OpenAI / Groq / OpenRouter key
- `OPENAI_BASE_URL` — *(Optional)* Custom OpenAI-compatible base URL (do **not** set to `""`; e.g., `http://127.0.0.1:11434/v1` for keyless Ollama)
- `OPENAI_MODEL` — OpenAI-compatible model ID (default `gpt-4o-mini`)

*(Important: Never put API keys in `NEXT_PUBLIC_*` vars, browser storage, logs, or committed files.)*

---

## 13. Install & Run Locally

```bash
cd C:\Users\lenovo\.gemini\antigravity\scratch\twiggy-genie

# 1. Install dependencies (already installed in workspace)
npm install

# 2. Ensure .env exists (copy from .env.example if cloning fresh)
# Optional: Add GOOGLE_GENERATIVE_AI_API_KEY or OPENAI_API_KEY / OPENAI_BASE_URL to .env

# 3. Generate Prisma client (and push/seed DB if .pgdata missing)
npx prisma generate
npm run build

# 4. Run full verification gates (ensure no other server holds .pgdata lock first!)
npx tsc --noEmit
npm test          # 6 suites, 43 tests (--no-file-parallelism)
npm run eval      # Official 40 MCP intents
npm run eval:200  # 200-case stress & concurrency benchmark

# 5. Start full live stack (PGlite :5432 + Express/MCP :4000 + Next.js :3000)
npx tsx scripts/start-live.ts
# Or hot-reload development mode:
npm run dev
```

*(Note on Windows PowerShell: wait for `[live] READY -> Web: http://localhost:3000 | API: http://localhost:4000/api/health | MCP: http://localhost:4000/mcp` before browser testing.)*

---

## 14. Recent Changes & Files Modified

In the most recent series of upgrades transforming Genie into a conversational AI agent and resolving live UX regressions:
- **Added Modular Agent Layer:** `src/server/agent/{orchestrator.ts, llmProvider.ts, memoryManager.ts, policyEngine.ts, fallbackResponder.ts}`
- **Added App Router Endpoints:** `src/app/api/chat/status/route.ts`, `src/app/api/conversations/route.ts`, `src/app/api/conversations/[id]/route.ts`; refactored `src/app/api/chat/route.ts` to thin wrapper calling `orchestrateGenieChat`.
- **Database Persistence (`prisma/schema.prisma`, `scripts/local-pg.ts`):** Added `Conversation` and `ConversationMessage` tables + indexes + DDL bootstrap.
- **Extended MCP & Culinary Logic (`src/server/mcpServer.ts`, `src/server/commerceService.ts`, `src/server/nutrition.ts`, `src/server/genieNlu.ts`):**
  - Added `compare_options`, `validate_dietary_constraints`, and 6 more conversational/cart MCP tools (`16` total).
  - Implemented `analyzeDishCharacteristics`, `buildDishSuitabilityReason`, **GST-inclusive budget checks** inside `searchRestaurants`, fried/dessert exclusion for `"light"` queries, and strict `DISH_NOUNS` name matching (preventing false hits from store names like `Biryani Express 31`).
  - Added phonetic skeleton + Damerau-Levenshtein typo correction (`Biruyane -> biryani`, `Panner -> paneer`, `Dhosha -> dosa`) into both `genieNlu.ts` and `commerceService.ts`.
  - Upgraded `optimizeMealPlan` to search dish-level cuisines and emit `no_match_reason` + `suggested_cuisines`.
- **Frontend Chat, Diagnostics & Optimizer (`src/components/ChatMessageBody.tsx`, `src/app/page.tsx`):**
  - Added **New Chat**, **History (N)** reload with normalized `dynamic-tool` card/trace restoration, **Copy**, **Retry** (guarded against completed order replays), **Stop**, collapsible **Engineering Tool Trace**, dynamic context-aware follow-up chips, `Voice: Auto-Send / Review First` toggle + RMS silence rejection, and **Engine -> Verify Live LLM** diagnostics drawer.
  - Fixed `nextFetch` same-origin targeting (`port 3000` vs `4000`), removed consumer fallback warnings from chat bubbles, fixed `Max Total ₹` editing, and rendered closest over-budget + `Try <Safe Cuisine>` optimizer fallbacks.
- **Config & Tests (`package.json`, `.env.example`, `tests/conversationalAgent.test.ts`, `tests/genieNlu.test.ts`):** Added 43-test verification coverage and documented provider `.env` setup; exported clean source package to `C:\Users\lenovo\.gemini\antigravity\scratch\twiggy-genie-complete.zip`.

---

## 15. Important Design Decisions & Coding Conventions

1. **Zero-Trust Logic Stays in Backend Services:** Prompt rules in `orchestrator.ts` improve UX, **never** security. All constraints must execute cleanly in `commerceService.ts` + `guardrails.ts` so headless `/mcp` clients cannot bypass them.
2. **Same-Origin Next Fetch vs Express Fetch:** Always use `nextFetch` (`fetch("/api/...")`) for Next.js API routes (`chat`, `conversations`, `chat/status`, `voice`) and `apiFetch` (`${API_URL}/api/...`) for Express commerce routes on port `4000`.
3. **Never Fake `"LLM Active"` Status:** `getLlmStatus().verified` remains `false` unless `GOOGLE_GENERATIVE_AI_API_KEY` / `OPENAI_*` is present **and** a real `generateText` call or chat completion succeeded (`recordVerifiedLlmSuccess`).
4. **AI SDK v7 Persisted Part Format:** Save tool calls in `ConversationMessage.partsJson` using `{ type: "dynamic-tool", state: "output-available", toolCallId, toolName, input, output }`, NEVER legacy `"tool-invocation"` (`getToolOrDynamicToolName` parses legacy types incorrectly as `"invocation"`).
5. **Sequential Vitest Execution:** Always keep `--no-file-parallelism` when testing against `.pgdata` PGlite.
6. **TypeScript Strictness & ESLint:** Verify zero errors via `npx tsc --noEmit` and `npm run build` after any change.

---

## 16. Previous User Requirements & Preferences

Respect these explicit user preferences observed across sessions:
- **Color Palette:** Unique Royal Indigo & Teal (`#4F46E5` / `#0D9488`). **Do NOT use orange** (Swiggy-style orange explicitly rejected), and **do not add Instamart or Dineout tabs**.
- **Clean Consumer Interface:** Keep internal MCP tokens, raw backend traces, API key env hints, and fallback warnings **out of consumer-facing screens and chat bubbles** (keep diagnostics behind collapsed toggles / `Engine` drawer).
- **Navigation & Storefront:** Clicking the `Twiggy Genie` logo returns to home (`Food Delivery`), location picker supports city switch + GPS detection, photorealistic `.jpg` dish & restaurant images matching item categories accurately (`getDishImageUrl`).
- **Live Map & Partner Telemetry:** Visual map between restaurant & user doorstep maintaining **50 km/h** rider cruising telemetry, address selector before checkout, GST breakdown, and Support Center integration.
- **Voice & Multilingual UX:** When selecting **Telugu**, speak in Telugu voice/script (never fallback to English voice on Telugu text); transcribe user speech and speak responses back cleanly when Voice On is enabled; support editable transcript (`Review First`) alongside `Auto-Send`.
- **Conversational Feel:** Behave like a true conversational AI (chat naturally on non-food/incomplete/emotional prompts without forcing order templates or calling tools unnecessarily).

---

## 17. Most Recent Task Worked On

1. **Upgraded Genie AI Conversational Intelligence + UI/UX Overhaul** (`orchestrator.ts`, `memoryManager.ts`, `policyEngine.ts`, `fallbackResponder.ts`, `llmProvider.ts`, `ChatMessageBody.tsx`, `page.tsx`), resolved `"limited fallback mode"` bubble clutter, fixed same-origin History persistence & `dynamic-tool` restoration across page reloads, implemented semantic light/steamed ranking + GST-inclusive budget cap (`₹343 + GST > ₹350`), and added an honest `Engine` -> `Verify Live LLM` diagnostics probe.
2. **Fixed User-Reported Regressions on Meal Optimizer & Typos:** Fixed silent empty state on **AI Meal & Budget Optimizer** (`Guests: 1, Max ₹300, Biryani, High Fiber`) by adding closest-budget + 1-click safe cuisine suggestions, implemented phonetic consonant-skeleton typo correction (`Biruyane -> biryani`, `Panner -> paneer`, `Dhosha -> dosa`), and tightened `DISH_NOUNS` matching so dessert stores (`Biryani Express 31`) don't masquerade as Biryani exact matches.
3. **Packaged Shareable Archive:** Built `twiggy-genie-complete.zip` (`17.07 MB`, 132 entries) and documented the full current state in this `PROJECT_HANDOVER.md`.

---

## 18. Where Development Stopped & What Should Be Done Next

- **Exact Stopping Point:** Live server (`scripts/start-live.ts`, PID holding ports `3000`/`4000`/`.pgdata`) was verified serving cleanly on `http://localhost:3000`, all `43/43` tests + `40/40` evals + `200/200` evals + `next build` passed after final code edits, and `PROJECT_HANDOVER.md` was written without touching any code.
- **Immediate Next Steps:**
  1. **Configure a Real LLM Key in `.env`:** Obtain and set `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY` / Ollama `OPENAI_BASE_URL`), restart the server, and click **Engine -> Verify Live LLM** to activate real generative reasoning (`LLM Active`).
  2. **Live Open-World Prompt Validation:** With a live LLM verified, manually & script-test the 10 unseen prompts (`"What do you think about AI replacing jobs?"`, `"My girlfriend is angry with me."`, `"Suggest food that reminds me of home."`, `"Crispy outside and soft inside"`, `"Surprise me, don't order"`, `"What was the first thing I told you today?"`, `"Naku spicy ga kakunda tasty food kavali."`, `"Tell me a joke"`, `"Explain why your previous suggestion was bad"`, `"₹350 for two people incl. delivery"`), verifying zero false tool calls and strict safety/budget adherence.
  3. **Live Cloud Deployment & Git Submission:** Push clean code to GitHub (verifying `.env` is ignored), deploy to Neon/Supabase + cloud Node/Next hosting if presenting online, and optionally tunnel `/mcp` (`https`) if integrating with ChatGPT Connectors / external desktop MCP clients.

---

## 19. Known Limitations & Technical Challenges

1. **No Pre-Configured LLM API Key:** Workspace cannot verify live Gemini/OpenAI HTTP calls until the owner supplies credentials in `.env`.
2. **Physical Microphone / Chrome Speech Recognition Dependency:** Automated Playwright/headless verification covers API contracts, audio MIME/size bounds, Web Audio RMS silence rejection, and UI states, whereas live hardware voice pickup depends on OS microphone settings and browser `webkitSpeechRecognition` online speech access (or Gemini key for `/api/voice/transcribe` fallback).
3. **Rule-Based Backup NLU Ceiling:** Without a cloud/local LLM key, arbitrary non-food open-world philosophy/humor still relies on `fallbackResponder.ts` heuristics rather than generative world knowledge—strictly keep `llmProvider.ts` active in production demos by configuring an API key.
4. **Embedded PGlite Lock Constraints:** Local `.pgdata` supports single-process ownership cleanly; for multi-worker or cloud scaling, swap `DATABASE_URL` to standard PostgreSQL (`docker-compose.yml` or Neon/Supabase).
5. **Estimated Nutrition & Cross-Contamination:** Nutrition macros in `src/server/nutrition.ts` are deterministic heuristics from dish titles/categories/veg types, and shared-kitchen cross-contamination is explicitly marked `UNKNOWN` (cannot be verified without contacting kitchens directly).

---

## 20. Existing Implementation Plans & Task Checklists

### Completed Milestones
- [x] **M1–M6 Core Platform & `/mcp` Server:** 120 restaurants, 3,000 dishes, 6 cities, Postgres + Prisma, Streamable HTTP `/mcp`, zero-trust guardrails, `cartHash` + CAS `cnf_*`, `> ₹2,000` check, simulator, cancellation rules.
- [x] **G1–G3 & +30 Bonus Feature:** Multi-turn streaming Genie web UI, realistic food/restaurant `.jpg` gallery, 50 km/h live rider route map, GST/loyalty/reviews/support, Multi-Party Group Ordering with retroactive conflict locks & SSE sync.
- [x] **Conversational Agent Architecture Upgrade:** `Conversation` DB persistence, user isolation, mocked LLM 429 failover + real `/mcp` tool unwrapping, dynamic follow-up chips, Stop/Copy/Retry, clean chat bubbles (no leaked fallback banners), GST-inclusive search & steamed/light semantic ranking, `Biruyane` phonetic typo recovery, and AI Meal Optimizer fallback UX.
- [x] **Verification Baseline Green:** `npx tsc --noEmit` (0 errors), `vitest` (`43/43`), `eval` (`40/40`), `eval:200` (`200/200`), `next build` (clean), Chromium E2E verified (`0` console/HTTP failures).

### Remaining Checklist (Owner / Incoming Agent)
- [ ] Populate `.env` with a valid `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY` / Ollama `OPENAI_BASE_URL`).
- [ ] Restart server (`npx tsx scripts/start-live.ts`) and verify `Engine -> Verify Live LLM` turns green (`LLM Active`).
- [ ] Execute live LLM E2E verification across arbitrary open-world, emotional, Telugu/Hinglish, and constrained 2-person budget prompts.
- [ ] *(Optional)* Seed Veg Biryani items into Bengaluru open restaurants so Bengaluru veg demos also show local exact Veg Biryani matches.
- [ ] Prepare final Git repository push, public deployment / HTTPS MCP URL (if required), and 60-second competition demo run.
