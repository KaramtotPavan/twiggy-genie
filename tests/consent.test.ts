import { it, expect } from "vitest";
import { analyzeActionPolicy as policy } from "../src/server/agent/policyEngine";
import { limitsFor } from "../src/server/agent/constraints";
import { classifyLlmError } from "../src/server/agent/llmProvider";
import { diningContext } from "../src/server/context";

it.each([
  "Yes, but wait",
  "Can you confirm the price?",
  "not now",
  "Maybe later",
  "Confirm?",
  "No!",
  "I did not say yes",
  "What if I confirm?",
  "Yes but change quantity",
  "Don't place it",
  "haan?",
  "అవును?",
])("holds checkout for %s", (s) =>
  expect(policy(s).explicitAffirmationToPlaceOrder).toBe(false)
);

it.each([
  "yes",
  "Confirm",
  "Yes, confirm order",
  "Haan",
  "అవును, ఆర్డర్ పెట్టు",
  "हाँ",
])("recognizes %s", (s) =>
  expect(policy(s).explicitAffirmationToPlaceOrder).toBe(true)
);

it("retains restrictions across turns", () => {
  const a = limitsFor("Veg under ₹350, no peanuts without dairy in 30 minutes");
  expect(limitsFor("Make it two", a)).toMatchObject({
    max_total: 350,
    veg_only: true,
    max_eta_minutes: 30,
    exclude_allergens: ["dairy", "peanut"],
  });
  expect(limitsFor("within 30 minutes")).not.toHaveProperty("max_total");
});

it.each(["401 rejected", "429 exceeded", "timeout", "malformed"])(
  "hides provider details on %s",
  (s) =>
    expect(classifyLlmError(new Error(s + " private-value"))).not.toContain(
      "private-value"
    )
);

it("uses Indian time for meal selection", async () => {
  expect(
    (await diningContext("Mumbai", new Date("2026-01-01T02:00:00Z"))).slot
  ).toBe("Breakfast");
});
