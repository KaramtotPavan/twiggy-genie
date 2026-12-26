# Twiggy Genie — Live Judge Demo Guide

> **Goal:** Walk a judge cleanly through zero-trust MCP execution, conversational safety, budget & >₹2,000 safeguards, multi-party group conflict detection, and real-time delivery tracking in under 3 minutes.

---

## Step 0: Start Clean Live Stack
```bash
npm run build
npx tsx scripts/start-live.ts
```
Open **`http://localhost:3000`** in a browser. Sign in or choose **Create Account**. Use a fictional Bengaluru address, a ₹350 budget, vegetarian diet and a peanut allergy.

---

## Demo Act 1: Natural Storefront, Context & Zero-Bypass Budget Firewall
1. **Food Delivery Tab**: Point out the clean **Royal Indigo & Teal** palette, realistic food photography, and the live **IST Meal Window pill** (`Breakfast / Lunch / Evening Snacks / Dinner`) beside *"What's on your mind in Bengaluru?"*.
2. **Budget Firewall Proof**: Add `Idli Sambar (Combo)` (`₹343`, Total `₹360` incl. GST under `₹500` budget). Now click `+` to make it `2×` (`₹720`):
   - **Observe**: The backend immediately blocks silent bypasses and renders the **Budget Limit Exceeded (`₹720` = `+₹220` over `₹500`)** banner with safe within-budget alternatives and an explicit **`Explicitly Authorize ₹720 for This Cart`** button (`POST /api/cart/authorize-budget`).

---

## Demo Act 2: Genuine Conversation, Typo Recovery & False-Confirmation Shield
Switch to the **Genie AI** tab:
1. **Casual Conversation (0 commerce tools)**:
   - Type: `"What are you doing now?"`
   - **Observe**: Warm natural reply without forcing food menus or calling MCP tools.
2. **Typo + Safety Recovery**:
   - Type: `"Suggest Biruyane or Dosa under 350"`
   - **Observe**: Automatically normalizes `"Biruyane"` -> `"biryani"`, calls `/mcp::search_restaurants`, enforces `VEG` + `no-peanut` + GST budget check, and expands **`Engineering Tool Trace`** to inspect redacted prompt injections + `ambient_context`.
3. **False-Confirmation Shield (with Preview Active)**:
   - Add an item -> preview -> say **`"Yes, but change the quantity first."`** or **`"Can you confirm the total?"`**.
   - **Observe**: Zero order is placed (`CONFIRM_PENDING` blocked deterministically).

---

## Demo Act 3: Flagship `+30 Bonus` — Multi-Party Safe Group Ordering
1. Click **`Share Group Link`** in the right Cart sidebar -> click **`Open Friend Tab`** (`/group/<shareCode>`).
2. Sign in with a second account in a private window. Notice the guest tab exposes **zero host PII** (no host loyalty balance, email, private address, or host budget).
3. Join as guest **`Ananya`** with diet **`Jain`** and allergen **`dairy`**.
4. **Observe Real-Time SSE Magic**:
   - Effective lock immediately tightens on BOTH tabs to **`JAIN` · `no-dairy` · `no-peanut`**.
   - Any incompatible item already in Aarav's cart is retroactively flagged with a conflict badge and **`Find Safe Substitute`** button; stale `cnf_*` confirmation tokens invalidate automatically.

---

## Demo Act 4: Checkout > ₹2,000 Two-Step Lock & Simulated 50 km/h Rider Map
1. Increase cart total above `₹2,000` (after explicit budget authorization) and click **`Review & Confirm Order`**.
2. **Observe**: Two explicit confirmation steps are enforced (`Step 1` High-Value Safeguard notice -> `Step 2` `confirm_high_value_order` -> `place_order`).
3. Switch to **Orders**: watch the **4-digit Delivery OTP**, live SSE timeline (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`), and **50 km/h Simulated Rider GPS Map** progress smoothly from restaurant to doorstep.

---

## Demo Act 5: External Headless MCP Client Proof
Mint an isolated token directly and verify via `@modelcontextprotocol/sdk` or MCP Inspector (`http://localhost:4000/mcp`):
```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["dairy","peanut"],"city":"Mumbai","budget":500}'
```
Connect MCP Inspector (Streamable HTTP) with `Authorization: Bearer <token>` to verify all **18 typed tools**, Zod `outputSchema`, `structuredContent`, and zero-trust backend enforcement.
