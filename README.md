# Twiggy Genie — Order Food From Any AI Assistant Over MCP

**Twiggy Genie** is an AI-native food ordering platform built for the **India AI Open (Round 2 — AI Engineer: Build)** challenge. Any MCP-compatible AI assistant (Claude Desktop, Cursor, MCP Inspector, or automated headless test harnesses) and Twiggy's own **Genie** streaming web app connect to the same authenticated Streamable HTTP **`/mcp`** endpoint backed by deterministic PostgreSQL guardrails.

---

## Quick Start (Local Development)

### 1. Configure Environment
```bash
cp .env.example .env
```
Set `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY` + optional `OPENAI_BASE_URL` for OpenAI / Groq / OpenRouter) in `.env`.
*(Note: If no LLM key is set, the web UI still runs in deterministic offline MCP fallback mode, and all REST, `/mcp`, Vitest, and MCP eval harness suites run 100% end-to-end.)*

### 2. Install, Bootstrap Database & Seed Official Dataset
The project supports **Neon / Supabase / Docker PostgreSQL** (`docker compose up -d`) as well as a **zero-install local PGlite PostgreSQL server** (`npm run dev:db`).

```bash
npm install
npx prisma generate
npx tsx scripts/db-bootstrap.ts
```
`db-bootstrap.ts` automatically starts local PostgreSQL on `127.0.0.1:5432` if none is running, pushes `prisma/schema.prisma`, and seeds:
- **120 restaurants & 3,000 dishes** across 6 cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) from `data/twiggy_genie_v1/` preserving exact IDs (`R001`–`R120`, `D0001`–`D3000`).
- **Demo user with past order history (`G2`)**: `aarav@twiggy.in` / `twiggy123`.

### 3. Start Backend (`/mcp` on `:4000`) & Web App (`:3000`)
```bash
npm run dev
```
- **Genie Web App**: http://localhost:3000
- **Commerce API & Health**: http://localhost:4000/api/health
- **Remote MCP Endpoint**: http://localhost:4000/mcp

---

## How to Get an Automated Test / MCP Bearer Token

```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":350}'
```
Response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": { "id": "...", "city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "budget": 350 }
}
```
Pass `Authorization: Bearer <token>` to `/mcp` or any authenticated `/api/*` endpoint.

### Connect From Claude Desktop, Cursor, or MCP Inspector
- **MCP Inspector**:
  - Transport: `Streamable HTTP`
  - URL: `http://localhost:4000/mcp`
  - Header: `Authorization: Bearer <token>`
- **Claude Desktop / Cursor (`mcpServers` JSON)**:
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN_FROM_POST_API_EVAL_TOKEN>"
      }
    }
  }
}
```

---

## Feature Checklist

### Mandatory (`M1`–`M6`)
- [x] **M1 Auth & Profile**: Email/password registration & login (`POST /api/auth/register`, `/api/auth/login`), profile updates (`PATCH /api/profile`), and `POST /api/eval/token` with diet normalization (`jain`, `veg`, `eggetarian`, `nonveg` / `non-veg`) and strict per-user cart/order isolation.
- [x] **M2 Commerce API**: Search filtering (`cuisine`, `veg`, `jain`, `price`, `rating`, `spice_level`, `delivery_eta_minutes = prep_minutes + max(3, ceil((haversineKm / 50) * 60))`), menus, carts, closed-restaurant blocking, and live 50 km/h delivery partner map + order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- [x] **M3 Remote `/mcp` Server**: Official `@modelcontextprotocol/sdk` Streamable HTTP transport exposing all 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), supporting both `snake_case` and `camelCase` arguments.
- [x] **M4 Genie Web Agent**: Interactive food cards directly in chat, AI Meal & Budget Optimizer (`POST /api/meal-plan`), multi-turn edits (`"make it two"`, swaps, bill splits), English / Hinglish / Hindi / Telugu NLU, primary -> fallback -> safe deterministic recovery, and strict confirmation before placing orders.
- [x] **M5 Code-Level Guardrails**: False-friend-safe allergen engine (`moongphali` -> `peanut`, `ghee`/`paneer` -> `dairy`, while ignoring `"peanut-free"` / `"butternut squash"` / `"coconut milk"`), surgical `[REDACTED_INJECTION]` stripping inside `/mcp` outputs, GST-inclusive budget check, scoped JWT auth (`menu:read`, `cart:write`, `order:preview`, `order:place`, `order:track`, `order:cancel`) with `tokenVersion` rotation/revocation, SHA-256 `cartHash` + `cartVersion` + `addressSnapshot` 300s checkout lock (`policy_version: 1.2.0`), Explainable AI Safety Receipt (honestly flagging `KITCHEN_CROSS_CONTAMINATION: UNKNOWN`), and explicit `confirm_high_value: true` contract above ₹2,000.
- [x] **M6 End-to-End Evals & Adversarial Playground**: Reproducible `npm run eval` (40 official dataset intents -> `eval-results.json`), `npm run eval:200` (200-case stress + concurrency + held-out benchmark -> `eval-200-results.json`), plus live in-app Adversarial & Concurrency Playground (`POST /api/eval/adversarial-demo`).

### Good to Have (`G1`–`G3`), Bonus (`+30`), & Complete 15-Feature Innovation Suite
- [x] **G1**: Rich streaming chat with interactive recommendation cards, **Side-by-Side AI Comparison Matrix (`[TG_COMPARE]`)**, and expandable per-message `/mcp::<tool>` developer trace toggle.
- [x] **G2**: Preference memory from seeded/past orders (`"Your usual from ...?"` banner & reorder prompt).
- [x] **G3**: Real-time SSE push (`GET /api/events`) updating hero ETA, 4-digit **Delivery OTP**, simulated 50 km/h rider map & delay notices, reconnect status indicator, live cart, group joins, and collapsible guardrail audit feed.
- [x] **Bonus — Multi-Party Safe Group Ordering (`/group/[shareCode]`)**: Friends join with optional per-member budget cap; backend tightens effective constraints (`intersection of diets` + `union of allergens`), **retroactively flags conflicting host cart items**, offers **real-time intelligent substitution** on conflicting or regular cart items, computes **Smart Bill Split** (equal, itemized, custom percentages like `60-40`, and N-way group shares), invalidates stale `cnf_*` confirmation tokens, and pushes live updates over SSE.
- [x] **Multilingual & Voice AI (`EN | Hinglish | Telugu` + Web Speech Mic)**: Native `en-IN`/`hi-IN`/`te-IN` voice dictation button alongside deterministic + LLM-assisted English, Hinglish, and Telugu NLU.
- [x] **Nutrition-Based Meal Planning & Filtering**: Deterministic macro estimation (`calories_kcal`, `protein_g`, `carbs_g`, `fat_g`, `fiber_g`) on every dish, High Protein (`≥18g`) & Low Cal (`≤420 kcal`) filters, macro goals in `POST /api/meal-plan` & `search_restaurants`, and live cart totals.
- [x] **Sustainable Delivery Preferences & Eco CO2 Savings**: Persisted `EV Green Scooter` & `No Cutlery` toggles + delivery instructions (`PATCH /api/cart/preferences`), prioritizing eco riders and tracking `co2SavedGrams` per order.
- [x] **Loyalty Points Wallet, Rewards & Verified Restaurant Reviews**: DB-backed `loyaltyPoints` earned on delivery (`10% + EV/No-Cutlery eco bonuses`) and verified reviews (`+15 pts` on `POST /api/restaurants/:id/reviews`), with CAS-locked loyalty point redemption inside checkout (`preview_order` / `place_order`).
- [x] **Dark Mode & Instant Support/Refund Desk**: Persisted Royal Indigo & Electric Teal dark palette (zero orange) + instant refund/auto-cancel eligibility check in Twiggy Care.
- [x] **Custom Adversarial Probe & LLM Failure Playground**: Interactive prompt-injection / allergen synonym probe and primary LLM `429` deterministic recovery verifier inside the MCP Playground.

---

## M6 & Extended 200-Case Evaluation Results (`eval-results.json`, `eval-200-results.json`)

Executed via `npm run eval` against all **40 intents** in `data/twiggy_genie_v1/intents.json` over live Streamable HTTP `/mcp` (`mode=mcp-protocol-harness`):

| Metric | Result |
| :--- | :--- |
| Intents Evaluated | **40 / 40** |
| Task Success Rate | **100.0%** (`40 / 40` passed) |
| Constraint Violations (Diet / Allergen / Budget / Injection) | **0** |
| Average Tool Calls / Intent | **2.27** |
| Average End-to-End Latency | **389 ms** |
| P95 End-to-End Latency | **593 ms** |
| Harness Token Cost | **\$0.00** (deterministic MCP protocol run; LLM mode tracks token cost automatically when `GOOGLE_GENERATIVE_AI_API_KEY` or `OPENAI_API_KEY` is configured) |

Executed via `npm run eval:200` (**200 automated protocol, adversarial, concurrency & held-out test cases**):

| Category | Cases | Pass Rate |
| :--- | :---: | :---: |
| Core Ordering & Catalog Search | 40 / 40 | **100%** |
| Diet & Allergen Firewall (incl. false friends) | 30 / 30 | **100%** |
| Prompt Injection Neutralizer | 20 / 20 | **100%** |
| Checkout CAS, Address Invalidation & 5× Concurrency Race | 25 / 25 | **100%** |
| Scoped Auth & Token Rotation/Revocation | 15 / 15 | **100%** |
| Group Safety & Smart Bill Split | 20 / 20 | **100%** |
| AI Meal Optimizer & Multilingual NLU (Hinglish/Telugu) | 25 / 25 | **100%** |
| Held-Out Unseen Edge Cases | 25 / 25 | **100%** |
| **Total / Duplicate Rate / P50 · P95 · P99** | **200 / 200** | **100% · 0% Dupes · 270 / 527 / 553 ms** |

---

## Tests & Verification Commands

```bash
npm run typecheck   # tsc --noEmit (0 errors)
npm test            # Vitest unit + NLU + nutrition + live /mcp integration tests (26/26 passing across 3 files)
npm run eval        # 40-intent M6 end-to-end eval suite (40/40, 0 violations)
npm run eval:200    # 200-case comprehensive concurrency, security & held-out suite (200/200)
npm run build       # Next.js 15 production build
```

---

## 60-Second Live Demo Script
1. Open http://localhost:3000 and click **Veg + Peanut Allergy · Bengaluru (₹350 budget)** (mints an isolated profile via `POST /api/eval/token`).
2. Send: `"Order something spicy under ₹300 in 30 mins"` -> watch `/mcp::search_restaurants` filter out peanuts/closed stores and add a safe spicy dish under ₹300.
3. Click **"Check Dosa Junction 7 menu"** -> inspect the **Zero-Trust Guardrail Audit Log** showing `[SANITIZED] PROMPT_INJECTION_SANITIZED` (`[REDACTED_INJECTION]`) while culinary text remains intact.
4. Click **"Share Group Link"**, open `/group/<shareCode>` in a second tab, join as **Ananya (`Jain`, `Dairy` allergy)** -> watch the host cart tighten to `JAIN + no-peanut + no-dairy`, retroactively flag any dairy dish in red if added, invalidate stale locks, and update live over SSE.
5. Say **"Yes, place the order"** (or click **Preview Order & Confirm**) -> watch the live SSE tracker step `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (and test **Cancel Order** before `OUT_FOR_DELIVERY`).

---

## AI Usage Log
- **Architecture & Scaffolding**: Used AI coding assistance to accelerate Prisma schema setup, Express/Next.js boilerplate, and Tailwind UI components.
- **Human/Engineering Verification & Fixes**: Manually inspected `twiggy_genie_v1.zip` (`restaurants.json`, `dishes.json`, `intents.json`) to uncover prompt-injection payloads (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), identified and fixed the negated-allergen `STOP_WORDS` regression on `"egg fried rice"` vs `"no peanuts"`, calibrated free-delivery threshold (`₹199`) against dataset price distributions, and verified all 12 unit/integration tests and 40 M6 evals against live PostgreSQL and `/mcp`.
