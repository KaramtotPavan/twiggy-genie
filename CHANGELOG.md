# Twiggy Genie — Changelog

## Round 2 Security, Checkout, AI & UI Release

### Security & Checkout Hardening
- **Zero-Bypass Budget Firewall**: Removed blind `allow_budget_override: true` across `commerceService.ts`, `mcpServer.ts` (`update_quantity`), `apiRoutes.ts`, `fallbackResponder.ts`, and `page.tsx`; added amount- and scope-bound `authorize_budget_increase` / `POST /api/cart/authorize-budget` plus per-guest limit checks (`GUEST_BUDGET_EXCEEDED`).
- **Two-Stage High-Value (> ₹2,000) Protection**: Added trusted DB verification state (`highValueInitialAttemptAt`, `highValueSecondConfirmedAt`, `highValueConfirmedTotal`, `highValueConfirmedCartVersion`) via `confirm_high_value_order` / `POST /api/orders/confirm-high-value`; blocked AI-boolean-only `place_order` bypasses; ensured cart/price edits invalidate prior high-value approvals.
- **Auth, Revocation & Rate Limits**: Enforced strong `JWT_SECRET` in production runtime (`auth.ts`), unified `authenticateNextRequest()` with live `tokenVersion` checks across all Next.js routes including `POST /api/chat/status` (`nextAuth.ts`), added sliding-window IP rate limiting (`rateLimit.ts`), and hardened CORS & HTTP headers (`app.ts`).
- **Order Recovery**: Added `resumeActiveOrderSimulations()` in `orderSimulator.ts` and `src/server/index.ts`.
- **Group Link Privacy & Rotation**: Redacted host loyalty, private instructions, and budget ceilings in `getGroupCartByShareCode`; expanded `shareCode` to 16-char CSPRNG hex; added `POST /api/group-cart/rotate` and `DELETE /api/group-cart/share`.

### MCP Protocol & Guardrails
- **18 Structured Tools (`mcpServer.ts`)**: Added Zod `outputSchema` and `structuredContent` across all 18 MCP tools plus `authorize_budget_increase` and `confirm_high_value_order`.
- **3-Layer Sanitizer & Indian Lexicon (`guardrails.ts`)**: Stripped zero-width/bidi Unicode characters, HTML comments, ChatML tags, markdown exfil URLs, and semantic injection phrases; expanded Indian allergen synonyms and removed `"pani puri"` false-friend exemption.

### Conversational Intelligence & Context
- **False-Confirmation Shield (`policyEngine.ts`, `genieNlu.ts`, `memoryManager.ts`, `orchestrator.ts`)**: Eliminated false orders across deferrals, clarifications, pricing questions, and qualified phrases (*"Yes, but change..."*, *"Yes, after I add..."*); prevented same-turn `preview_order -> place_order`; resolved `"Show my cart status"` vs `TRACK_ORDER` collision and semantic `"crispy outside & soft inside"` query matching.
- **G2 Preference Memory & Ambient Context (`contextService.ts`, `commerceService.ts`, `apiRoutes.ts`)**: Added persistent DB preference memory (`User.preferenceMemoryJson`, `/api/preferences/memory`) and live IST meal-slot + opt-in weather context (`/api/context`).

### UI/UX & Verification
- **Contrast & Mobile Polish (`globals.css`, `page.tsx`)**: Fixed dark-mode text contrast for `.text-indigo-950`, `.text-slate-950`, and `.text-amber-*`; standardized cuisine tile dimensions (`w-[92px]`); prevented mobile cart price wrapping; added `IntersectionObserver` auto-hide for mobile sticky bar & Genie FAB over cart summary; verified desktop & mobile screenshots cleanly.
- **Expanded Verification & CI**: Added `tests/adversarial.test.ts`, `scripts/run-agent-evals.ts` (`npm run eval:agent`), `.github/workflows/ci.yml`, `Dockerfile`, `.dockerignore`, and full 10-document suite.
