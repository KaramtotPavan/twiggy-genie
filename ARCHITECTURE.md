# Twiggy Genie — System Architecture

## 1. End-to-End Topology & Trust Boundaries

```mermaid
flowchart TB
  subgraph UntrustedClients["Untrusted External / Browser Clients"]
    ExtMCP["External MCP Host (Claude / Cursor / Grader)"]
    Browser["Web Browser (Storefront, Genie UI, /group/shareCode)"]
  end

  subgraph NextLayer["Next.js 15 App Router (:3000)"]
    ChatAPI["/api/chat, /api/chat/status, /api/conversations, /api/voice/transcribe"]
    NextAuth["src/server/nextAuth.ts (JWT + tokenVersion Check)"]
    Orchestrator["Genie Agent (orchestrator / policyEngine / memoryManager / fallbackResponder)"]
  end

  subgraph ExpressMCP["Express 4 Backend & MCP Server (:4000)"]
    RateLimit["IP Sliding-Window Rate Limiter"]
    MCPEndpoint["/mcp (StreamableHTTPServerTransport + 18 Typed Tools)"]
    REST["/api/* REST + GET /api/events SSE"]
    Firewall["Zero-Trust Firewall (guardrails.ts + nutrition.ts + contextService.ts)"]
    Commerce["commerceService.ts (Prisma $transaction Checkout CAS + Group Logic)"]
    Sim["orderSimulator.ts (Startup Resume + 50 km/h Demo Lifecycle)"]
  end

  DB[("PostgreSQL / Embedded PGlite (.pgdata)")]

  ExtMCP -->|"Bearer JWT"| RateLimit --> MCPEndpoint
  Browser -->|"HTTPS/HTTP + Bearer JWT"| ChatAPI --> NextAuth --> Orchestrator -->|"@ai-sdk/mcp"| MCPEndpoint
  Browser -->|"REST + SSE"| RateLimit --> REST
  MCPEndpoint --> Firewall --> Commerce --> DB
  REST --> Firewall
  Sim -->|"OrderStatus SSE"| REST
  Commerce --> Sim
```

### Trust Boundaries
1. **Untrusted Catalog & External Content Plane**: `Restaurant.description` and `Dish` text from external datasets contain adversarial prompt-injection payloads (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`). Every catalog output passes through multi-layer `sanitizeUntrustedText()` inside `commerceService.ts` before returning to MCP callers, REST responses, or Genie.
2. **Untrusted Client / External LLM Plane**: External MCP hosts bypass Next.js and Genie's system prompt entirely. Consequently, every dietary rule, allergen check, closed-restaurant guard, city check, GST+delivery budget cap, high-value two-stage lock, confirmation TTL/version/hash check, and cancellation rule lives inside backend TypeScript + Prisma `$transaction`.
3. **External MCP User-Consent Boundary**: When a third-party MCP client invokes `authorize_budget_increase` or `confirm_high_value_order`, the backend records the timestamped, amount- and `cartVersion`-bound approval state in Postgres and blocks single-boolean bypasses on `place_order`. The server does not claim visibility into a third-party MCP host's private chat UI transcript; consent collection inside an external host relies on that host honoring tool descriptions before invoking approval tools. Within Twiggy's own Genie Web App & REST checkout UI, the server enforces genuine multi-turn state transitions (`policyEngine`, `memoryManager`, `highValueStage`).

---

## 2. Database Schema & Entity Relationships (`prisma/schema.prisma`)

```mermaid
erDiagram
  User ||--o| Cart : owns
  User ||--o{ Order : places
  User ||--o{ OrderConfirmation : mints
  User ||--o{ Conversation : has
  User ||--o{ GuardrailEvent : logs
  User ||--o{ SupportTicket : files
  Restaurant ||--o{ Dish : serves
  Restaurant ||--o{ RestaurantReview : receives
  Cart ||--o{ CartItem : contains
  Cart ||--o{ GroupParticipant : includes
  Order ||--o{ OrderItem : snapshots
  Conversation ||--o{ ConversationMessage : stores
```

### Key Models & Round 2 Fields
- **`User`**: Profile (`city`, `address`, `lat`, `lng`, `diet`, `allergens`, `budget`), `tokenVersion` (instant revocation/rotation), `loyaltyPoints`, sustainability flags (`preferEvDelivery`, `noCutleryDefault`, `deliveryInstructions`), and G2 `preferenceMemoryJson`.
- **`Cart`**: `cartVersion` (monotonic lock counter), `shareCode` (16-char CSPRNG hex), `hasGroupConflicts`, `redeemLoyaltyPoints`, plus scoped budget authorization columns (`authorizedBudgetCap`, `authorizedBudgetScope`, `authorizedBudgetCartVersion`, `authorizedBudgetReason`).
- **`OrderConfirmation`**: `id` (`cnf_<24_hex>`), `cartId`, `cartVersion`, `cartHash` (SHA-256), `totalAmount`, `addressSnapshot`, `policyVersion` (`1.2.0`), `requiresHighValueConfirmation`, `highValueChallengeCode`, `highValueInitialAttemptAt`, `highValueSecondConfirmedAt`, `highValueConfirmedTotal`, `highValueConfirmedCartVersion`, `authorizedBudgetCapUsed`, `expiresAt` (300s TTL), `consumedAt`.
- **`Order` & `OrderItem`**: Immutable pricing snapshot, `deliveryOtp`, eco/loyalty fields, lifecycle progression (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`, or `CANCELLED` pre-dispatch). Note: `orderSimulator.ts` exposes `resumeActiveOrderSimulations()` on server boot so in-flight active orders resume seamlessly after restarts.

---

## 3. Checkout & High-Value Security Sequence

```mermaid
sequenceDiagram
  actor U as User
  participant G as Genie / Checkout UI
  participant B as Backend (placeOrder / previewOrder)
  participant DB as PostgreSQL

  U->>G: "Review order / Checkout"
  G->>B: preview_order()
  B->>DB: Verify safety, compute SHA-256 cartHash + cartVersion
  B-->>G: confirmation_id (cnf_...), total_amount=2450, requires_high_value=true
  G-->>U: Show bill + High-Value (>₹2,000) Warning (Stop turn)

  U->>G: "Yes" (1st approval)
  G-->>U: High-Value Safeguard Check: request separate 2nd confirmation (no DB order)

  U->>G: "Yes, finalize high-value order" (2nd approval)
  G->>B: confirm_high_value_order(cnf_..., approved_total=2450)
  B->>DB: Record highValueSecondConfirmedAt + ConfirmedTotal + CartVersion
  G->>B: place_order(cnf_...)
  B->>DB: Tx verify secondConfirmed + cartVersion + cartHash + CAS consumedAt
  DB-->>B: Order PLACED
  B-->>G: Order confirmation + simulated 50 km/h delivery route
```

---

## 4. Conversation AI & Guided Fallback Pipeline

1. **Authentication (`src/server/nextAuth.ts`)**: All Next.js API routes (`/api/chat`, `/api/chat/status`, `/api/conversations*`, `/api/voice/transcribe`) verify Bearer JWT signature and live `User.tokenVersion`.
2. **Action Policy Engine (`src/server/agent/policyEngine.ts`)**: Classifies bypass attempts, hypothetical questions, deferrals/negations, qualified non-confirmations (*"Yes, but change..."*, *"Yes, after I add..."*), and explicit checkout/cancel commands before touching tools.
3. **Orchestrator (`src/server/agent/orchestrator.ts`)**: Injects user safety envelope, persistent G2 memory (`preferenceMemory`), live IST meal period & opt-in weather (`contextService.ts`), and turn-gated MCP tools (`prepareStep` removes `place_order` and `confirm_high_value_order` in the same turn as `preview_order`). Automatically fails over across configured providers (`llmProvider.ts`), falling back honestly to `fallbackResponder.ts` when no cloud/local LLM key is available.
4. **Pareto Near-Miss Solver (`commerceService.ts`)**: When `exact_matches` is empty under strict budget/ETA/cuisine constraints, returns strictly diet- and allergen-safe `near_misses` marked `requires_user_approval: true` with explicit `constraint_diff`.
