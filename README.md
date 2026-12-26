# Twiggy Genie — AI-Native Zero-Trust MCP Food Ordering Platform

**Twiggy Genie** is an AI-native Indian food ordering platform engineered for the **India AI Open (Round 2 — AI Engineer Challenge)**. Both external MCP hosts (Claude Desktop, Cursor, MCP Inspector, headless automated evaluators) and Twiggy's own **Genie** conversational AI web app connect to the **exact same authenticated Streamable HTTP `/mcp` server** backed by deterministic PostgreSQL/Prisma guardrails.

---

## Architecture Highlights

```mermaid
flowchart LR
  Clients["External MCP Clients (Claude / Cursor / Evaluator)"] -->|Streamable HTTP + Bearer JWT| MCP["/mcp Express 4 + MCP SDK Server (:4000)"]
  Web["Twiggy Genie Next.js 15 App (:3000)"] -->|"/api/chat via @ai-sdk/mcp"| MCP
  Web -->|"REST + SSE (/api/events)"| API["Express 4 Commerce API (:4000)"]
  MCP --> Guardrails["Zero-Trust Commerce & Guardrail Layer"]
  API --> Guardrails
  Guardrails -->|Prisma Transactions| DB[("PostgreSQL / Embedded PGlite")]
```

### What Makes Round 2 Production-Hardened
- **18 Typed MCP Tools with `outputSchema` & `structuredContent`**: All 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus 10 specialized tools (`search_dishes`, `compare_options`, `validate_dietary_constraints`, `remove_from_cart`, `update_quantity`, `get_order_history`, `optimize_meal`, `create_support_ticket`, `authorize_budget_increase`, `confirm_high_value_order`).
- **Zero-Bypass Budget Firewall**: Removed automatic `allow_budget_override: true` bypass flags across MCP (`add_to_cart`, `update_quantity`), REST (`POST /api/cart/meal-plan`), Genie fallbacks, and frontend actions. Exceeding budget returns the GST-and-delivery-inclusive total, suggests safe within-budget alternatives, and requires an explicit amount- and scope-bound authorization (`authorize_budget_increase` / `POST /api/cart/authorize-budget`).
- **Two-Stage High-Value Checkout (> ₹2,000)**: Orders above ₹2,000 require both `preview_order` and a separate trusted approval (`confirm_high_value_order` / `POST /api/orders/confirm-high-value`) bound to exact `confirmation_id`, `totalAmount`, and `cartVersion`. An AI-generated `confirm_high_value: true` boolean alone cannot bypass the server check.
- **False-Confirmation Shield & Discussion-vs-Action Separation**: Policy engine, NLU, and turn-gated tool exposure ensure phrases such as *"I'm not ready to confirm"*, *"Can you confirm the total?"*, *"Yes, but change the quantity first"*, *"Yes, after I add a friend to group order"*, and *"Maybe later"* **never** place orders or modify carts.
- **Prompt-Injection Neutralizer & Indian Allergen Lexicon**: Layer-1 invisible Unicode/Bidi stripping, Layer-2 HTML/ChatML/markdown exfiltration + 8 dataset injection patterns (`[REDACTED_INJECTION]`), and Layer-3 semantic override detection; false-friend-safe allergen checks (`moongphali`/`groundnut`/`palli`, `ghee`/`paneer`/`makkhan`/`dahi`, `fish` in Fish Fry, `gluten` in Pani Puri, while sparing `coconut milk`, `butternut squash`, `nutmeg`, `-free`).
- **Multi-Party Safe Group Ordering (`/group/[shareCode]`)**: Live SSE sync, strictest diet intersection (`jain ⊂ veg ⊂ eggetarian ⊂ nonveg`), union of all members' allergens, retroactive cart conflict detection, privacy-sanitized guest payloads, per-member budget checks, and instant link rotation/revocation.
- **Multi-Language Genie AI, Dedicated Tracking & Persistent G2 Taste Memory**: English, Hinglish/Hindi, Telugu voice & text flows, typo recovery (`Biruyane` → `Biryani`), semantic traits (light/steamed vs crispy outside & soft inside vs comfort), top-header Cart Drawer & dedicated Orders tab with live 50 km/h courier GPS route map, persistent DB taste memory (`GET/PATCH/DELETE /api/preferences/memory`), and IST meal-window / opt-in weather context (`GET /api/context`).

---

## Hosted deployment and test tokens

[Deploy to Render](https://render.com/deploy?repo=https://github.com/KaramtotPavan/twiggy-genie) · [Setup and verification](DEPLOYMENT.md)

For a fresh test identity set the API origin below to your deployment URL without a trailing slash. When running locally use port 4000.

```powershell
$origin = "http://localhost:4000"
$profile = @{ diet="veg"; allergens=@("peanut"); city="Hyderabad"; budget=500 } | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri "$origin/api/eval/token" -ContentType "application/json" -Body $profile
```

Use the returned `$session.token` privately in an MCP client. Select Streamable HTTP and append `/mcp` to the origin. Set `Authorization` to `Bearer <token>`. Never publish the token. On Render, use a fresh demo profile or register instead of the local seeded login.

## Quick Start

### 1. Configure Environment
```bash
cp .env.example .env
```
Configure a strong `JWT_SECRET` (required `>= 24` chars in production runtime) and optionally set `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY` / `OPENAI_BASE_URL`) for live LLM streaming.
> Note: Without an external LLM API key configured in `.env`, Genie executes honestly in deterministic backup engine mode while all `/mcp`, REST API, Prisma transactions, Vitest suites, and offline MCP/agent evals run end-to-end. Live LLM streaming requires a valid provider key in `.env`.

### 2. Install, Generate Client, Seed Official Catalog
```bash
npm install
npx prisma generate
npx tsx scripts/db-bootstrap.ts
```
This initializes local PostgreSQL (or connects to `DATABASE_URL`) and seeds all **120 restaurants** (`R001`–`R120`), **3,000 dishes** (`D0001`–`D3000`) across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`), 36 reviews, and demo user `aarav@twiggy.in` / `twiggy123`.

### 3. Build & Start Live Servers
```bash
npm run build
npx tsx scripts/start-live.ts
```
- **Web App**: `http://localhost:3000`
- **API Health**: `http://localhost:4000/api/health`
- **Remote MCP Endpoint**: `http://localhost:4000/mcp`

---

## Verified Quality & Benchmark Summary

| Check / Benchmark | Verified Result | Execution Context |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | **0 errors** | Full workspace strict TypeScript |
| `npm test` (9 Vitest suites) | **88 / 88 passed** | Real PGlite (`0.6.3`) + Express + MCP SDK + Mock LLM (`0` skipped) |
| `npm run eval` (Official 40 Intents) | **40 / 40 (100%)**, `0` violations | `mcp-protocol-harness` over live `/mcp` |
| `npm run eval:agent` (100 Conversational + Adversarial) | **100 / 100 (100%)**, `0` violations | `deterministic-fallback-orchestrator` (no live LLM key in `.env`) |
| `npm run eval:200` (200 Stress + Concurrency + Held-Out) | **200 / 200 (100%)**, `0` violations | Concurrent checkout CAS, isolation, held-out safety |
| `npm run judge:check` & `scripts/recheck-limits.mjs` | **Verified against live servers** | All 18 `/mcp` tools + `6/6` late-allergen, delivery ETA & budget limit checks |
| `npm run build` | **Passed cleanly** | Next.js 15.5.31 production build |
| Live Browser E2E (Desktop `1440x900` + Mobile `390x844`) | **Passed** | Playwright browser verification, dark/light contrast, top Cart drawer, Orders GPS map, Group Order `/group/[shareCode]` |

See [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [MCP_DOCUMENTATION.md](MCP_DOCUMENTATION.md), [API_DOCUMENTATION.md](API_DOCUMENTATION.md), [EVALUATION_REPORT.md](EVALUATION_REPORT.md), and [DEMO_GUIDE.md](DEMO_GUIDE.md) for deep technical details.
