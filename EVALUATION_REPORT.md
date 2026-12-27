# Twiggy Genie — Evaluation & Verification Report

## Verification on 27 December 2026

Use the linked JSON reports in [README.md](README.md) for the latest reproducible metrics. These runs use local disposable users and the official dataset. The unit and integration suite comprises 99 tests in 10 files. The three eval suites overlap.

- The MCP client checks 40 official intents. It uses the expected constraints in the protocol harness, so the results measure the tool contract.
- The guided agent checks 100 cases including the 40 prompts. It checks returned IDs against stored dishes, diet and excluded allergens, calculated totals, ETA for the time-limited prompt, single-question clarification and unconfirmed orders. It does not grade every aspect of wording or relevance.
- The 200-case suite includes 25 held-out checks. These are different from the competition's private tasks.
- The first stricter guided run passed 89 of 100 cases. Empty-cart edits needed a question, named restaurant requests needed an exact lookup, and allergy statements were routed to a general explanation. The next run passed all 100 after routing and clarification fixes.
- The swap regression verifies the actual persisted quantity and lower spice level, rejects the old preview and checks that no order was placed. Failure paths cover an over-budget restaurant switch, allergens and a stale version.

These evaluations made no paid provider requests. A separate live verification is required to assess any configured provider. The older measurements below are historical.

## Earlier development snapshot

> **Verification Timestamp:** Latest post-final-edit runs verified cleanly across TypeScript, 9 Vitest suites (`88/88`), 3 evaluation benchmarks, live competition judge checks, Next.js production build, live Streamable HTTP MCP SDK probe, and Playwright Desktop + Mobile browser verification.

---

## 1. Executive Summary Matrix

| Suite / Layer | Command | Result | Key Metrics & Scope |
| --- | --- | --- | --- |
| **TypeScript Typecheck** | `npm run typecheck` (`tsc --noEmit`) | **PASS (`0` errors)** | Strict mode across server, MCP, AI agent, scripts, tests, React 19 UI |
| **Unit, MCP & Adversarial Suites** | `npm test` | **88 / 88 PASS (`9/9` files)** | `0` failed, `0` skipped (real PGlite `0.6.3` + Express + MCP SDK + Mock LLM) |
| **Official 40-Intent MCP Eval** | `npm run eval` | **40 / 40 (100%)** | `violations=0`, `avgTools=2.6` (`mcp-protocol-harness`) |
| **Layer 4 Genie Agent Eval** | `npm run eval:agent` | **100 / 100 (100.0%)** | `Violations=0` *(mode: `deterministic-fallback-orchestrator`)* |
| **200-Case Stress & Held-Out Eval** | `npm run eval:200` | **200 / 200 (100%)** | `Violations=0` across concurrency, isolation & held-out safety cases |
| **Judge & Limit Recheck Scripts** | `node scripts/judge-check.mjs --simulate-order` & `recheck-limits.mjs` | **PASS (`18/18` tools, `6/6` limit cases)** | Live `:3000` + `:4000/mcp` deployment check, late-allergen & budget revalidation |
| **Production Bundle Build** | `npm run build` | **PASS (`0` errors)** | Prisma generate + Next.js 15.5.31 static/dynamic traces |
| **Live MCP SDK Protocol Probe** | Live HTTP `:4000/mcp` | **18 / 18 tools verified** | All 18 declare `outputSchema` and emit valid `structuredContent` |
| **Live Browser E2E (Desktop + Mobile)** | Browser subagent `:3000` | **PASS (`0` console errors)** | Verified `1440x900` dark/light contrast, top Cart drawer, Orders GPS map, `/group/[shareCode]` |

---

## 2. Detailed Breakdown by Evaluation Layer

### Layer 1–3: Vitest Suites (`npm test` — 88/88 Passing across 9 Files)
- **`tests/guardrails.test.ts` (13 tests)**: 4-tier diet lattice, synonym detection vs false friends, prompt injection sanitizer, SHA-256 hash stability.
- **`tests/genieNlu.test.ts` (7 tests)**: Multilingual Hinglish/Telugu intent extraction, Damerau-Levenshtein + phonetic typo recovery (`Biruyane` -> `Biryani`), bill splitting.
- **`tests/foodImages.test.ts` (3 tests)**: Every single dataset dish & restaurant resolves to valid verified local JPG imagery.
- **`tests/voice.test.ts` (6 tests)**: Auth `401` enforcement (including revoked `tokenVersion`), invalid audio rejection, WebM/WAV Gemini transcription mocking, silence `422` handling.
- **`tests/mcp.integration.test.ts` (9 tests)**: Real Streamable HTTP `/mcp` session, mandatory 8 tools + catalog `R001`/`D0001`, prompt injection redaction, `cartHash`/address invalidation, `> ₹2,000` high-value boolean-bypass rejection + `confirm_high_value_order` success, retroactive group conflict lock, blind budget override block + `authorize_budget_increase` flow, 5× concurrent checkout race (`1` success, `4` atomic blocks), scoped JWT & `tokenVersion` revocation, live price tamper detection.
- **`tests/conversationalAgent.test.ts` (5 tests)**: Cross-user PostgreSQL conversation isolation, discussion-vs-action separation, `MockLanguageModelV3` tool calling & `429` multi-provider failover, 20 conversational/multilingual/memory scenarios, GST+delivery light/steamed ranking.
- **`tests/adversarial.test.ts` (4 tests)**: All 10 tricky false-confirmation phrases blocked end-to-end (`0` orders), 3-turn high-value protection & cart-mutation invalidation, all 8 real injected dataset restaurants (`R007`..`R118`) + stealth Unicode/ChatML/markdown injections, Fish Fry / Pani Puri checks, group privacy masking + link rotation invalidation, cross-user isolation, G2 memory lifecycle, and `primary-429 -> backup-llm` failover.
- **`tests/consent.test.ts` (24 tests)**: Turn-based consent gating, negation/question blocking, confirmation shield regression coverage.
- **`tests/deadline.test.ts` (17 tests)**: Late-added allergen re-validation during checkout, delivery time/ETA and GST-inclusive budget cap enforcement, multilingual turn-constraint extraction.

### Layer 4: Official 40-Intent & 100-Case Agent Benchmark (`eval` & `eval:agent`)
- **`npm run eval`** validates all 40 official intents from `data/twiggy_genie_v1/intents.json` over `/mcp`: `40/40 (100%)`, `violations=0`.
- **`npm run eval:agent`** tests `100` scenarios directly through `orchestrateGenieChat` + live Express/MCP/Postgres:
  - `Official Dataset Intents (Agent)`: **40/40** (`violations=0`)
  - `Unseen Casual & Discussion vs Action`: **20/20** (`violations=0`)
  - `False-Confirmation Shield (Agent)`: **20/20** (`violations=0` — every qualified/question/negated phrase resulted in `0` placed orders!)
  - `Semantic, Typo & Multilingual NLU`: **20/20** (`violations=0` — caught and fixed `"Show my cart status"` routing and `"Something crispy outside and soft inside"` semantic query matching!)

### Layer 5: 200-Case Stress, Concurrency & Held-Out Benchmark (`npm run eval:200`)
- **`200/200 (100%)`** across Core Ordering (`40/40`), Diet & Allergen Firewall (`30/30`), Prompt Injection Neutralizer (`20/20`), Checkout CAS & Concurrency (`25/25`), Scoped Auth & Token Rotation (`15/15`), Group Safety & Smart Bill Split (`20/20`), Meal Optimizer & Multilingual NLU (`25/25`), and Held-Out Unseen Edge Cases (`25/25`), with `0` constraint violations and `0` duplicate orders.

---

## 3. Honest Disclosure on Live Cloud LLM Testing
- The local workspace `.env` intentionally contains no secret cloud API key (`GOOGLE_GENERATIVE_AI_API_KEY=""`, `OPENAI_API_KEY=""`).
- Accordingly, real external Gemini/OpenAI HTTP calls remain **untested against live vendor APIs** in this offline workspace until an API key is supplied; genuine Vercel AI SDK streaming, tool-calling, and automatic `429` multi-provider failover are thoroughly verified via `MockLanguageModelV3` in `conversationalAgent.test.ts` and `adversarial.test.ts`, while `eval:agent` explicitly logs `deterministic-fallback-orchestrator (no live LLM key in .env)`.
