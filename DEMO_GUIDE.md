# Twiggy Genie — Live Judge Demo Guide

> **Goal:** Walk a judge cleanly through zero-trust MCP execution, conversational safety, budget & >₹2,000 safeguards, multi-party group conflict detection, and real-time delivery tracking in under 3 minutes.

---

## Walkthrough answers

**Why does the server own the confirmation ID?** The preview binds the user, cart version, total and expiry. The server checks those values and consumes approval during checkout. A message from the model cannot revive a stale preview.

**When does Genie ask a question?** An empty cart gives “make it two” no target. Genie asks which dish to use. An explicit swap with one matching line can proceed after a menu lookup and safety checks. A successful edit still requires a new preview and approval.

**What failed during testing?** The original swap returned a list of milder dishes while leaving the spicy item in the cart. The updated flow checks the cart version, replaces the line in one transaction, and previews it again. The regression test reads back the quantity, spice level and total, and checks that the previous confirmation fails.

**How do you know the AI is live?** Check the current provider status and inspect the actual tool activity. Report guided test scores separately from live model performance.

## Step 0: Start Clean Live Stack
```bash
npm run build
npx tsx scripts/start-live.ts
```
Open **`http://localhost:3000`** in a browser. Sign in or choose **Create Account**. Use a fictional Bengaluru address, a ₹500 budget, vegetarian diet and a peanut allergy.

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
   - Expand **Genie activity** and review the search and safety checks that ran. Compare the displayed dishes with your saved preferences.
3. **False-Confirmation Shield (with Preview Active)**:
   - Add an item -> preview -> say **`"Yes, but change the quantity first."`** or **`"Can you confirm the total?"`**.
   - **Observe**: Zero order is placed (`CONFIRM_PENDING` blocked deterministically).

---

## Demo Act 3: Flagship `+30 Bonus` — Multi-Party Safe Group Ordering
1. Open **Group Order**, create an invite and copy its link.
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
