# Twiggy Genie

**India AI Open · Round 2 · AI Engineer**

[Open the live app](https://twiggy-genie-nine-peach.vercel.app/) · [API health](https://twiggy-genie-ofxv.onrender.com/api/health) · [Chat engine status](https://twiggy-genie-nine-peach.vercel.app/api/chat/status) · [GitHub Actions](https://github.com/KaramtotPavan/twiggy-genie/actions/workflows/ci.yml)

Order food from Genie or an external MCP client. Both use the same authenticated ordering tools. The commerce service checks diet, allergens and budget when items enter the cart and verifies approval at checkout.

The official catalogue contains **120 restaurants and 3,000 dishes** across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune. Orders and rider movement are simulated.

## Try the demo

1. Open the [web app](https://twiggy-genie-nine-peach.vercel.app/) and sign in or choose **Create Account**. For testing, use a fictional delivery address in Bengaluru, select vegetarian, set a ₹350 budget and check peanut.
2. Open **Genie AI** and ask “Show me spicy vegetarian options under ₹300 with no peanuts.” Inspect the filtered suggestions, menu allergen labels and cart.
3. Choose a suitable result and ask “Add the first one.” Try “Make it two” to check how the total changes against the budget.
4. Ask to preview the order. Review the items, fees and total. Say “yes” only if you want to place a simulated order, then open **Orders** to track it.

**Hosted mode** — Genie uses Gemini when configured on Render and switches to guided ordering if no provider is available. A configured key alone does not prove that a model request succeeded. The [status endpoint](https://twiggy-genie-nine-peach.vercel.app/api/chat/status) reports the active configuration.

The free Render service can sleep when idle. If the first sign-in returns a gateway error, wait for [API health](https://twiggy-genie-ofxv.onrender.com/api/health) to report `ok`, then retry sign-in. Check order history before retrying any interrupted checkout.

### Voice and in-app help

- Open the floating Genie bubble or the **Genie AI** tab. Ask “How do I check my cart?” for directions or “Open my cart” to go there. **App help** shows shortcuts to profile, support, menus, group ordering, voice and orders.
- Ask “How do I create a group order link?” for instructions. “Create a group order link” explicitly requests an invite through the authenticated group API. The current link is read from your cart and kept out of saved chat text.
- Tap the mic, speak, pause as needed and tap again to finish. Review the draft before sending. The full chat optionally supports sending on an explicit stop. If the browser ends dictation unexpectedly, check the draft and tap again to continue.
- Choose **Telugu (ABC)** or ask “Suggest biryani and guide me in Telugu” for conversational Telugu in Latin letters. Turn on the speaker to choose an installed voice. Available languages and voice quality depend on the browser and device. Browser recognition or the audio transcription fallback can use network services.

### Try edits and group ordering

- Open **Genie activity** under a reply to see which operations ran and whether they completed. Private tool payloads stay out of this panel.
- Try “Show spicy paneer under ₹500”, “Add the first one”, then “Swap the paneer for something less spicy”. Review the updated cart before confirming. If no suitable replacement exists the original item stays in the cart.
- Open **Group Order**, create a link and share it privately. A friend signs in and joins in a separate browser. Revoke the link after the demo.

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

### Connect Claude Desktop on Windows or macOS

The desktop adapter connects Claude's local stdio interface to Twiggy's hosted Streamable HTTP server. It creates a fresh simulated Chennai profile on first use (vegetarian, peanut excluded, ₹500). Each adapter process keeps its own session in memory. Restarting it creates another demo user. Your existing browser login is separate.

1. Install Claude Desktop, Git and Node.js 24 LTS. Fully quit Claude Desktop.
2. From the current repository root, run the commands below. Keep the project in this location because Claude launches the script by absolute path.

```sh
npm ci
node scripts/install-claude.mjs
```

3. Wait for [API health](https://twiggy-genie-ofxv.onrender.com/api/health) to report `ok`. Reopen Claude Desktop and look for **twiggy** in its tools. Keep approval prompts enabled.
4. Ask “Use Twiggy to find vegetarian masala dosa in Chennai under ₹500 without peanuts. Check the listed allergens. Show me options and wait.” Then ask “Add the first option and preview the full bill. Do not place an order.” Only approve a simulated order after reviewing the preview.

The installer preserves unrelated settings, backs up an existing nonempty configuration, and refuses to overwrite a different `twiggy` entry. To disconnect, quit Claude and remove just `mcpServers.twiggy` in its configuration. The adapter also accepts an optional `TWIGGY_MCP_TOKEN` from a private process environment. Never commit a token or paste one into chat. Only use a token belonging to the intended test account.

### Check the client connection

With Node 24.22.1 or newer in the 24.x line, run the same adapter independently from the repository root.

```sh
npx --yes @modelcontextprotocol/inspector@2.21.0 --cli --method tools/list node scripts/claude-twiggy.mjs
```

For a direct connection, launch `npx --yes @modelcontextprotocol/inspector@2.21.0 --web` locally. Use the Streamable HTTP endpoint above, set the bearer header privately and list tools. Start with `view_cart`. Do not publish your Inspector settings or raw responses.

**Verification on 27 December 2026** — Inspector CLI 2.21.0 discovered 18 tools with input and output schemas on Render and called all 18 with a disposable profile. The desktop adapter was separately tested through Inspector using a temporary Claude-format configuration. It listed 18 tools and returned 12 dosa results. Inspector reported zero schema portability errors and 42 warnings across 14 tools. The verification environment required forwarding its HTTPS proxy and CA settings to the stdio subprocess. On managed networks check the subprocess network settings if discovery fails. Claude Desktop itself and ChatGPT were not tested.

| Hosted check | Observed outcome |
| --- | --- |
| Peanut-tagged D0010 and two portions of D0001 with a ₹500 cap | `ALLERGEN_BLOCKED` and `BUDGET_EXCEEDED` |
| Checkout without a preview ID | `MISSING_CONFIRMATION_ID` |
| One D0001 with a valid preview | Simulated placement, tracking, cancellation and history calls succeeded |
| Six D0001 after a test budget increase | `HIGH_VALUE_CONFIRMATION_REQUIRED` until the separate approval call. Removed the items without placing this order. |

The SDK check also verified that a second user could neither see the first cart nor use its preview ID. Reproduce that subset with the following PowerShell commands. The test creates disposable users and does not require a model key.

```powershell
$env:TEST_API = "https://twiggy-genie-ofxv.onrender.com"
$env:TEST_WEB = "https://twiggy-genie-nine-peach.vercel.app"
node scripts/judge-check.mjs
```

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

### Checkout from Genie

With items in the cart, ask **Review my order**. Verify the quantities, total, fees and address. Reply **Yes, place my order** in the same chat. A question such as **Can you place my order?** displays a bill without submitting it. Above ₹2,000, review the extra prompt and confirm again. An order ID means the simulated order succeeded. The app does not charge a payment method.

The web proxy forwards the conversation ID and language along with the bearer token. The server validates conversation ownership and matches the last recorded preview before calling MCP. A preview from a different chat cannot authorize this one. If you switch conversations, ask for a fresh review.

## Evaluation results

These are the committed **27 December 2026** results. Each row links to its underlying report. The suites overlap and measure different behaviours.

| Run | Passed | Recorded violations | Mean tool calls | Mean latency | p95 latency | Model cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [40 official intents via MCP](eval-results.json) | 40/40 | 0 | 2.60 | 513 ms | 1371 ms | $0 |
| [Guided conversation checks](eval-agent-results.json) | 100/100 | 0 | — | 305 ms | 836 ms | $0 |
| [Stress and held-out checks](eval-200-results.json) | 200/200 | 0 | — | — | 986 ms | — |

The official run used a scripted MCP client that reads expected constraints to construct and check tool calls. It made no paid model calls. The guided suite checks returned dish IDs against the catalog, diet, allergens, price and stated 30-minute limit. It checks for clarification without writes and rejects unconfirmed orders. This does not measure every aspect of relevance or natural language quality. The stress suite includes 25 held-out cases. A dash means the report omits that metric.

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

Keep the local servers running. In another terminal, use the same development database. Leave model credentials unset for offline tests. Paid agent and MCP evaluations require explicit ALLOW_MODEL_COST=yes. For the MCP live model run set EVAL_INPUT_USD_PER_MILLION and EVAL_OUTPUT_USD_PER_MILLION to the selected model’s token rates. The resulting estimate excludes other fees. The evaluation scripts write result files and create test data.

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
