# Twiggy Genie — Remote MCP Server Documentation (`/mcp`)

**Endpoint:** `POST | GET | DELETE http://localhost:4000/mcp`  
**Transport:** Official `@modelcontextprotocol/sdk` (`McpServer`, `StreamableHTTPServerTransport`)  
**Authentication:** Required `Authorization: Bearer <jwt>` (`aud: "twiggy-genie-mcp"`, checked against live `User.tokenVersion` and fine-grained `scopes`).

---

## 1. Connecting External MCP Clients

### Mint an Isolated Evaluation Token
```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```

### Claude Desktop / Cursor Configuration
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_POST_API_EVAL_TOKEN>"
      }
    }
  }
}
```

### MCP Inspector
- **Transport Type**: `Streamable HTTP`
- **URL**: `http://localhost:4000/mcp`
- **Custom Header**: `Authorization: Bearer <token>`

---

## 2. Complete Registered Tool Reference (18 Tools)

Every tool implements:
- Zod **inputSchema** (accepting both `snake_case` and `camelCase` key aliases).
- Zod **outputSchema** (validated at runtime via `@modelcontextprotocol/sdk`).
- Dual output: human-readable `content[].text` JSON AND typed `structuredContent`.
- Required OAuth-style JWT `scope` check and deterministic guardrail enforcement inside backend PostgreSQL transactions.

| # | Tool Name | Scope Required | Purpose & Key Guardrails |
| --- | --- | --- | --- |
| 1 | `search_restaurants` | `menu:read` | Filters open city kitchens & safe dishes; enforces 4-tier diet lattice + allergen lexicon; sanitizes descriptions (`[REDACTED_INJECTION]`); separates `exact_matches` from Pareto `near_misses`. |
| 2 | `get_menu` | `menu:read` | Returns sanitized restaurant info, open/closed status, `50 km/h` ETA, and safe dishes (`safe_only` toggle). |
| 3 | `add_to_cart` | `cart:write` | Enforces open kitchen, city match, effective group diet & allergens, GST+delivery budget cap, and restaurant conflict rules (`replace_restaurant`). Rejects blind overrides. |
| 4 | `view_cart` | `cart:write` / `menu:read` | Returns cart items, itemized GST & delivery breakdown, `budget_status`, active group safety lock, conflict flags, `group_split`, and Explainable `safety_report`. |
| 5 | `preview_order` | `order:preview` | Blocks empty carts, closed kitchens, or group conflicts; computes SHA-256 `cartHash` + `cartVersion` + `addressSnapshot`; mints single-use `cnf_*` (300s TTL); sets `requires_high_value_confirmation` if `total > 2000`. |
| 6 | `confirm_high_value_order` | `order:place` | **Mandatory Round 2 Step 2 for orders `> ₹2,000`**: validates unexpired `cnf_*`, matches exact `approved_total`, `cartHash`, and `cartVersion`, and persists `highValueSecondConfirmedAt` in Postgres. |
| 7 | `place_order` | `order:place` | Atomic CAS checkout (`updateMany consumedAt: null`); re-verifies diet, allergens, budget cap, `cartHash`, `cartVersion`, `addressSnapshot`, and (when `> ₹2,000`) trusted `confirm_high_value_order` state. |
| 8 | `track_order` | `order:track` | Tracks current status (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` or `CANCELLED`) with `50 km/h` simulated rider coordinates (`is_simulated: true`). |
| 9 | `cancel_order` | `order:cancel` | Cancels order if `PLACED`, `ACCEPTED`, or `PREPARING`; blocks cancellation cleanly once `OUT_FOR_DELIVERY` or `DELIVERED`. |
| 10 | `search_dishes` | `menu:read` | Flattened dish-level safe discovery across cuisine, spice, ETA, price, and nutrition goals (`high_protein`, `low_calorie`, `high_fiber`). |
| 11 | `compare_options` | `menu:read` | Side-by-side comparison of 1–6 `dish_ids` across GST-inclusive price, ETA, spice, macros, and value winners. |
| 12 | `validate_dietary_constraints` | `menu:read` | Pre-checks a `dish_id` or custom dish/ingredient text; explicitly separates `verified_catalog_checks` from `unknown_kitchen_risks` (`KITCHEN_CROSS_CONTAMINATION: UNKNOWN`). |
| 13 | `remove_from_cart` | `cart:write` | Removes specified `dish_id` cleanly (`quantity: 0`), increments `cartVersion`, and invalidates stale confirmations. |
| 14 | `update_quantity` | `cart:write` | Adjusts cart quantity (`0–25`) strictly within active authorized budget (no automatic bypass). |
| 15 | `authorize_budget_increase` | `cart:write` | Records explicit amount- and scope-bound (`SINGLE_CART` \| `SESSION`) budget ceiling override on cart after user approval of full payable bill. |
| 16 | `get_order_history` | `order:track` | Returns user's placed/cancelled order history alongside persistent G2 taste memory (`usual_orders`, `inferred_cuisines`, `saved_preferences`). |
| 17 | `optimize_meal` | `menu:read` | Multi-dish single/group combo solver honoring guest count, GST-inclusive `max_budget`, nutrition goals, and effective safety locks. |
| 18 | `create_support_ticket` | `support:write` | Logs a Twiggy Care support/refund ticket optionally linked to an `order_id`. |

---

## 3. Approval & Trust Boundary Contract for External MCP Hosts

1. **Public Compatibility & Non-Bypassability**: While `add_to_cart` and `place_order` retain optional deprecated boolean properties (`allow_budget_override`, `confirm_high_value`) in Zod `inputSchema` so legacy clients do not fail parameter parsing, **those booleans cannot bypass backend budget or high-value rules**.
2. **External Host Consent Flow**:
   - **Over-Budget**: `add_to_cart` / `update_quantity` fails with `BUDGET_EXCEEDED` containing `projected_total`, `active_budget`, `over_by`, and `safe_alternatives`. The external assistant must present these details to its user and invoke `authorize_budget_increase({ max_total, scope: "SINGLE_CART", reason })` only after explicit consent.
   - **High-Value (> ₹2,000)**: `preview_order` returns `requires_high_value_confirmation: true`. Attempting `place_order` directly fails with `HIGH_VALUE_CONFIRMATION_REQUIRED` and logs `HIGH_VALUE_TWO_STEP_REQUIRED`. The host must obtain a separate explicit confirmation from its user and invoke `confirm_high_value_order({ confirmation_id, approved_total })` before calling `place_order`. Any cart edit or price change invalidates the high-value approval automatically.
3. **Honest Trust Boundary Disclosure**: An HTTP `/mcp` server validates cryptographic tokens, cart versions, hashes, scopes, and two-phase backend state transitions. It cannot observe private conversation messages inside an external desktop client (Claude Desktop / Cursor); consent UI honesty inside third-party clients depends on the host respecting the MCP tool contract, whereas inside Twiggy's own **Genie Web App**, the orchestrator enforces genuine multi-turn separation in backend session state.
