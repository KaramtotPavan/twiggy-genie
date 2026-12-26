import { expect, it } from "vitest";
import { limitsFor, mergeTurnLimits } from "../src/server/agent/constraints";
import { analyzeActionPolicy } from "../src/server/agent/policyEngine";

it.each([
  ["under Rs. 300 in 25 mins", 300, 25],
  ["₹350 ke andar 30 minutes", 350, 30],
  ["३५० रुपये तक २० मिनट", 350, 20],
  ["౩౦౦ లోపు ౨౫ నిమిషాల్లో", 300, 25],
  ["budget is INR 1,200 within 40 minutes", 1200, 40],
])("separates travel time from spend in %s", (text, price, time) => {
  expect(limitsFor(String(text))).toMatchObject({ max_total: price, max_eta_minutes: time });
});

it.each(["within 25 minutes", "under ३० मिनट", "within 15 mins"])(
  "time alone is not money in %s",
  (text) => {
    expect(limitsFor(text).max_total).toBeUndefined();
  }
);

it("carries all allergies forward through a followup", () => {
  const limits = limitsFor("No peanuts, milk, gluten or almonds");
  expect(limitsFor("Make it two", limits).exclude_allergens).toEqual([
    "dairy",
    "gluten",
    "peanut",
    "tree_nut",
  ]);
});

it("unions allergies while taking the stricter time and price", () => {
  expect(
    mergeTurnLimits(
      { max_total: 400, max_eta_minutes: 5, exclude_allergens: ["milk"], veg_only: false },
      limitsFor("vegetarian under 300, no nuts in 20 minutes")
    )
  ).toMatchObject({
    max_total: 300,
    max_eta_minutes: 5,
    exclude_allergens: ["dairy", "peanut", "tree_nut"],
    veg_only: true,
  });
});

it.each([
  "Don’t remove it",
  "do not clear the cart",
  "sirf dikhao, order mat karna",
  "order vaddu",
  "ఆర్డర్ వద్దు",
  "ऑर्डर मत करना",
  "show me without adding anything",
])("recognizes a hold in %s", (text) => {
  expect(analyzeActionPolicy(text).explicitDoNotOrder).toBe(true);
});
