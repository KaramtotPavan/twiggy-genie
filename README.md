# Twiggy Genie

**India AI Open · Round 2 · AI Engineer**

[Open the live app](https://twiggy-genie-nine-peach.vercel.app/) · [API health](https://twiggy-genie-ofxv.onrender.com/api/health) · [Chat engine status](https://twiggy-genie-nine-peach.vercel.app/api/chat/status) · [GitHub Actions](https://github.com/KaramtotPavan/twiggy-genie/actions/workflows/ci.yml)

Order food from Genie or an external MCP client. Both use the same authenticated ordering tools. The commerce service checks diet, allergens and budget when items enter the cart and verifies approval at checkout.

The official catalogue contains **120 restaurants and 3,000 dishes** across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune. Orders and rider movement are simulated.

## Try the demo

1. Open the [web app](https://twiggy-genie-nine-peach.vercel.app/) and sign in or choose **Create Account**. For testing, use a fictional delivery address in Bengaluru, select vegetarian, set a ₹350 budget and check peanut.
2. Open **Genie AI** and ask “Show me spicy vegetarian options under ₹300 with no peanuts.” Inspect the suggestions, tool calls and cart.
3. Choose a suitable result and ask “Add the first one.” Try “Make it two” to check how the total changes against the budget.
4. Ask to preview the order. Review the items, fees and total. Say “yes” only if you want to place a simulated order, then open **Orders** to track it.

**Hosted mode** — The demo currently runs the deterministic guided engine. Live model streaming requires a provider key on Render. The [status endpoint](https://twiggy-genie-nine-peach.vercel.app/api/chat/status) reports the active configuration.

The free Render service can sleep when idle. If the first sign-in returns a gateway error, wait for [API health](https://twiggy-genie-ofxv.onrender.com/api/health) to report `ok`, then retry sign-in. Check order history before retrying any interrupted checkout.

## Connect an MCP client

| Setting | Value |
| --- | --- |
| Transport | Streamable HTTP |
| MCP endpoint | `https://twiggy-genie-ofxv.onrender.com/mcp` |
| Fresh test identity | `POST https://twiggy-genie-ofxv.onrender.com/api/eval/token` |
| Request header | `Authorization: Bearer <token>` |

The evaluation endpoint is for automated tests and external MCP clients. Each token request creates a new isolated test user. Keep the same token throughout a scenario so the cart, preview and order belong to the same user. Supported diets are `veg`, `jain`, `eggetarian` and `nonveg`.

### PowerShell

```powershell
$origin = "https://twiggy-genie-ofxv.onrender.com"
$profile = @{ diet="veg"; allergens=@("peanut"); city="Hyderabad"; budget=500 } | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri "$origin/api/eval/token" -ContentType "application/json" -Body $profile
```

Use the value of `$session.token` in the client's bearer-token field. If the client takes a raw header, include the `Bearer ` prefix once.

### Bash with curl and jq

```bash
origin="https://twiggy-genie-ofxv.onrender.com"
token=$(curl -fsS "$origin/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}' |
  jq -er '.token')
```

Use `$token` privately. Keep tokens out of screenshots, logs and commits. For local testing, change the origin to `http://localhost:4000` and connect to `http://localhost:4000/mcp`.

### Tool reference

The server exposes 18 tools. See the [MCP contract](MCP_DOCUMENTATION.md) for arguments and output formats.

| Stage | Required tools |
| --- | --- |
| Discover | `search_restaurants`, `get_menu` |
| Build a cart | `add_to_cart`, `view_cart` |
| Review and confirm | `preview_order`, `place_order` |
| Manage an order | `track_order`, `cancel_order` |

Additional tools cover discovery (`search_dishes`, `compare_options`, `optimize_meal`), safety (`validate_dietary_constraints`, `authorize_budget_increase`, `confirm_high_value_order`), edits (`remove_from_cart`, `update_quantity`), history (`get_order_history`) and support (`create_support_ticket`).

## How ordering works

```mermaid
flowchart TD
  Web["Next.js on Vercel"] -->|Chat| Genie["Genie on Render"]
  Web -->|REST and SSE| API["Express commerce API"]
  Genie -->|Authenticated tool calls| MCP["Streamable HTTP /mcp"]
  Client["External MCP client"] -->|Bearer token| MCP
  MCP --> Rules["Commerce and checkout checks"]
  API --> Rules
  Rules -->|Prisma transactions| DB[("PostgreSQL")]
```

- **Diet and allergies** — The server checks dish data against the profile. Group carts combine members' allergens and apply the strictest diet. Catalogue data cannot establish kitchen cross-contact safety.
- **Budget** — The total includes GST and delivery. A budget increase requires approval for the amount and scope.
- **Checkout** — `preview_order` issues a short-lived `confirmation_id` for the user and cart version. After an edit, preview again. `place_order` rejects missing, expired, stale or reused confirmations. Totals above ₹2,000 require separate high-value approval.
- **Untrusted data** — Restaurant descriptions are treated as data. Text filtering and server-side authorization limit what injected instructions can do.
- **Conversation** — Genie supports follow-up edits, English, Hinglish and Telugu, voice controls, preference memory and time-of-day suggestions. Invitees sign in before joining shared carts. Order updates use server-sent events.

## Evaluation results

These are the committed **26 December 2026** results. Each row links to its underlying report. The suites overlap and measure different behaviours.

| Run | Passed | Recorded violations | Mean tool calls | Mean latency | p95 latency | Model cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [40 official intents via MCP](eval-results.json) | 40/40 | 0 | 2.60 | 202 ms | 401 ms | $0 |
| [Guided conversation checks](eval-agent-results.json) | 100/100 | 0 | — | 84 ms | 181 ms | — |
| [Stress and held-out checks](eval-200-results.json) | 200/200 | 0 | — | — | 243 ms | — |

The official run used a scripted MCP client that reads expected constraints to construct and check tool calls. It made no paid model calls. The guided suite includes checks for a nonempty reply and the absence of unintended orders. Those checks can pass even when a recommendation is irrelevant. The stress suite includes 25 held-out cases. A dash means the report omits that metric.

These results cover the repository's assertions. Live-model quality, public deployment latency and competition hidden tests require separate evaluation.

## Run locally

Use Node.js 22 and npm. For the embedded PGlite setup below, leave port 5432 free. If you already run PostgreSQL, use a dedicated empty development database. Set `DATABASE_URL` in `.env` and run `npm run db:push` between `npm run db:generate` and the bootstrap command.

```bash
git clone https://github.com/KaramtotPavan/twiggy-genie.git
cd twiggy-genie
npm ci
cp .env.example .env
```

In PowerShell, use `Copy-Item .env.example .env` for the copy step. Set `JWT_SECRET` to a fresh random secret of at least 32 characters in `.env`. For live model access, configure `GOOGLE_GENERATIVE_AI_API_KEY` or `OPENAI_API_KEY` and any required model or base URL settings. Keep secrets server-side.

```bash
npm run db:generate
npx tsx scripts/db-bootstrap.ts
npm run build
npm run live
```

Open [localhost:3000](http://localhost:3000) and check [API health](http://localhost:4000/api/health). Create an account or sign in. The browser no longer generates evaluator accounts. A verified browser session lasts up to 14 days. Returning users on the same browser can reopen the app without re-entering their password. Signing out clears the browser cookie and reloads other open tabs. A new browser or an expired session requires sign-in.

### Reproduce the checks

Keep the local servers running. In another terminal, use the same development database. Leave model credentials unset to reproduce the offline evaluation mode. The evaluation scripts write result files and create test data.

```bash
npm run typecheck
npm test
npm run eval
npm run eval:agent
npm run eval:200
npm run judge:check
node scripts/recheck-limits.mjs
```

The judge check uses the MCP SDK with disposable identities and exercises simulated checkout, replay rejection, tracking and cancellation. See the [CI workflow](.github/workflows/ci.yml) for the PostgreSQL 16 test setup.

## Documentation

[Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [REST API](API_DOCUMENTATION.md) · [MCP tools](MCP_DOCUMENTATION.md) · [Evaluation details](EVALUATION_REPORT.md) · [Demo guide](DEMO_GUIDE.md) · [Deployment](DEPLOYMENT.md)
