# Twiggy Genie — REST & SSE API Documentation

Base URL (Express Commerce API): `http://localhost:4000/api`  
Base URL (Next.js App Routes): `http://localhost:3000/api`

---

## 1. Authentication & Security Endpoints

### `POST /api/eval/token` *(Rate-limited)*
Mints an isolated evaluation user in PostgreSQL and returns a signed JWT (`aud: "twiggy-genie-mcp"`).
- **Body**: `{ "diet": "veg" | "jain" | "eggetarian" | "nonveg" | "non-veg", "allergens": string[], "city": string, "budget": number, "name"?: string, "scopes"?: string[] }`
- **Response (`200`)**: `{ token, masked_token, scopes, audience, expires_in, user }`

### `POST /api/auth/register` & `POST /api/auth/login` *(Rate-limited)*
Registration (`201`) requires a name, email, password of at least eight characters and delivery address of at least five characters. Login (`200`) requires email and password. Use the returned token as a bearer credential. The separate evaluator contract is unchanged.

### `GET /api/profile` & `PATCH /api/profile` *(Bearer Auth)*
Reads or updates user `name`, `city`, `address`, `lat`, `lng`, `diet`, `allergens`, and `budget`.
- Updating `address` invalidates pending `OrderConfirmation` rows (`ADDRESS_CHANGED`).
- Updating `city`, `diet`, `allergens`, or `budget` also resets any `SINGLE_CART` budget authorization and re-runs retroactive group conflict checks (`syncCartAfterProfileChange`).

### `POST /api/token/rotate` & `POST /api/token/revoke` *(Bearer Auth)*
Increments `User.tokenVersion` to immediately invalidate all prior JWTs across REST, `/mcp`, and Next.js API routes.

---

## 2. Catalog, Context & Preference Memory Endpoints

- **`GET /api/restaurants`** *(Bearer Auth)*: Query parameters `query`, `cuisine`, `veg_only`, `jain_only`, `max_price`, `min_rating`, `max_eta_minutes`, `spice_level`, `nutrition_goal`, `max_calories`, `min_protein_g`, `include_closed`, `limit`. Enforces strict group + user safety locks, sanitizes descriptions, and returns `{ user_safety_context, exact_matches_count, exact_matches, near_misses, ambient_context, guardrail_summary }`.
- **`GET /api/restaurants/lookup?q=...`** *(Bearer Auth)*: Resolves restaurant ID (`R001`) or partial name.
- **`GET /api/restaurants/:id/menu`** *(Bearer Auth)*: Returns sanitized metadata, ETA (`50 km/h` formula), and diet/allergen filtered dishes (`safe_only=true|false`).
- **`GET /api/dishes/:id/substitutes`** *(Bearer Auth)*: Returns diet- and allergen-safe substitutes inside the active cart restaurant (or city).
- **`GET /api/restaurants/:id/reviews` & `POST /api/restaurants/:id/reviews`** *(Bearer Auth)*: Read or submit verified reviews (`+15` loyalty points).
- **`GET /api/context`** *(Bearer Auth)*: Returns IST clock (`HH:mm IST`), meal slot (`Breakfast`, `Lunch`, `Evening Snacks`, `Dinner`, `Late Night`), and honest weather status (`ENABLE_LIVE_WEATHER`).
- **`GET /api/preferences/memory`, `PATCH /api/preferences/memory`, `DELETE /api/preferences/memory`** *(Bearer Auth)*: Read, update, or wipe persisted G2 taste preferences (`preferred_cuisines`, `preferred_spice`, `avoid_ingredients`, `disliked_dishes`, `dietary_notes`, `favorite_meal_slots`, `typical_budget`) alongside `usual_orders` and `inferred_cuisines`.
- **`GET /api/preferences/usual`** *(Bearer Auth)*: Backwards-compatible alias for `getPreferenceMemory()`.

---

## 3. Cart, Budget Firewall, Optimizer & Group Ordering

- **`GET /api/cart`** *(Bearer Auth)*: Full cart state, GST + delivery pricing, `budget_status` (`budget`, `effective_budget`, `authorized_cap`, `authorized_scope`, `over_budget_by`), `group_split`, `nutrition_summary`, and `safety_report`.
- **`POST /api/cart/items`** *(Bearer Auth)*: `{ dish_id, quantity, replace_restaurant?, notes? }`. Enforces closed store, city match, effective diet, allergen lexicon, and active budget cap (`BUDGET_EXCEEDED` returns `safe_alternatives` & `projected_total` without allowing blind override flags).
- **`DELETE /api/cart/items/:dishId?added_by=...`** *(Bearer Auth)*: Removes item (`quantity=0`) and increments `cartVersion`.
- **`POST /api/cart/authorize-budget`** *(Bearer Auth)*: `{ max_total: number, scope?: "SINGLE_CART" | "SESSION", reason?: string }`. Explicitly authorizes an amount- and scope-bound budget cap on the active cart and records an audit event (`BUDGET_AUTHORIZED`).
- **`PATCH /api/cart/preferences`** *(Bearer Auth)*: Persist `prefer_ev_delivery`, `no_cutlery_default`, `delivery_instructions`, `redeem_loyalty_points`.
- **`POST /api/meal-plan` & `POST /api/cart/meal-plan`** *(Bearer Auth)*: Deterministic multi-dish optimization (`guest_count`, `max_budget`, `cuisine`, `nutrition_goal`, `max_eta_minutes`) and safe cart application within budget.

### Shared Group Ordering (`/api/group-cart/*`)

Open an invite after signing in. Each member uses their own bearer token. The server derives the participant label from the authenticated account and invite. Members can tighten their profile restrictions when joining. Only the host can check out the shared cart.

- **`POST /api/group-cart/share`** *(Bearer Auth)*: Creates/returns a 16-char CSPRNG `share_code`.
- **`POST /api/group-cart/rotate`** *(Bearer Auth)*: Generates a fresh `share_code`, immediately invalidating previous links.
- **`DELETE /api/group-cart/share`** *(Bearer Auth)*: Revokes active group invite link (`shareCode = null`).
- **`GET /api/group-cart/:shareCode`** *(Bearer auth and rate limit)*: Returns privacy-sanitized shared cart (host loyalty balance, host budget ceiling, email, and delivery instructions are stripped/masked).
- **`POST /api/group-cart/:shareCode/join`** *(Bearer auth and rate limit)*: Adds guest `{ guestName, diet, allergens, budget? }`, tightens safety envelope, retroactively flags conflicting items (`GROUP_RETROACTIVE_CONFLICT`), invalidates pending confirmations, and broadcasts SSE events.
- **`POST /api/group-cart/:shareCode/items`** *(Bearer auth and rate limit)*: Adds safe guest item subject to strictest group safety lock, host budget ceiling, and guest's personal `budget` cap (`GUEST_BUDGET_EXCEEDED`).

---

## 4. Two-Stage Checkout, Orders, Tracking, Audits & Support

- **`POST /api/orders/preview`** *(Bearer Auth)*: Validates cart, safety, open kitchen, computes SHA-256 `cartHash` + `cartVersion`, and mints `cnf_*` (`expiresAt = +300s`).
- **`POST /api/orders/confirm-high-value`** *(Bearer Auth)*: `{ confirmation_id, approved_total? }`. Required separate second confirmation step when `total_amount > 2000`; binds `highValueSecondConfirmedAt`, `highValueConfirmedTotal`, and `highValueConfirmedCartVersion`.
- **`POST /api/orders/place`** *(Bearer Auth)*: `{ confirmation_id }`. Atomic CAS checkout inside `prisma.$transaction`. Rejects unconfirmed `> ₹2,000` orders even if `confirm_high_value: true` is passed without trusted DB state.
- **`GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`** *(Bearer Auth)*: Lists, tracks (with `delivery_partner` `50 km/h` simulator coordinates & checkpoints), or cancels (`PLACED`, `ACCEPTED`, `PREPARING` allowed; `OUT_FOR_DELIVERY` & `DELIVERED` blocked).
- **`GET /api/guardrails` & `POST /api/guardrails/audit`** *(Bearer Auth)*: Reads audit log or records in-chat policy bypass attempts.
- **`GET /api/support/tickets` & `POST /api/support/tickets`** *(Bearer Auth)*: Lists or creates Twiggy Care tickets with order-linked smart resolution.
- **`GET /api/events`** *(Bearer Auth / `?token=`)*: Native HTTP SSE push (`CONNECTED`, `CART_UPDATED`, `GROUP_JOINED`, `GROUP_CONFLICT_DETECTED`, `ORDER_STATUS_CHANGED`, `RIDER_LOCATION_UPDATED`, `GUARDRAIL_EVENT`).

---

## 5. Next.js Web Routes (`:3000/api/*`, Authenticated via `authenticateNextRequest`)

- **`POST /api/chat`**: Streams AI / Guided Fallback responses using Vercel AI SDK UIMessageStream protocol over Streamable HTTP `/mcp`.
- **`GET /api/chat/status` & `POST /api/chat/status`**: Requires valid Bearer JWT (`tokenVersion` checked); reports/probes live LLM connectivity cleanly.
- **`GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/[id]`, `DELETE /api/conversations/[id]`**: Strictly user-isolated persistent conversation threads and memory snapshots.
- **`GET /api/voice/transcribe` & `POST /api/voice/transcribe`**: Requires valid Bearer JWT; transcribes WebM/WAV audio using Gemini when `GOOGLE_GENERATIVE_AI_API_KEY` is configured (`503` otherwise; Web Speech API remains available client-side).
