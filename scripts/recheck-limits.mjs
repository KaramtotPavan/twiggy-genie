import assert from "node:assert/strict";
import { session, web } from "./probe.mjs";

const status = await fetch(web + "/api/chat/status");
assert.ok(status.ok);
if ((await status.json()).configured && process.env.ALLOW_MODEL_COST !== "yes") {
  throw Error("Live mode requires ALLOW_MODEL_COST=yes");
}

for (const [dish_id, text, reason] of [
  ["D0003", "No gluten, milk or peanuts", "TURN_RESTRICTION"],
  ["D0001", "Jain food only", "TURN_RESTRICTION"],
  ["D0001", "Under Rs. 200", "HARD_LIMIT"],
  ["D0001", "Within 5 minutes", "ETA_LIMIT"],
  ["D0001", "२०० रुपये तक", "HARD_LIMIT"],
  ["D0001", "౨౦౦ లోపు", "HARD_LIMIT"],
]) {
  const { request, turn } = await session({
    diet: "veg",
    city: "Bengaluru",
    allergens: [],
    budget: 1000,
  });
  assert.equal((await request("cart/items", { dish_id, quantity: 1 })).http, 200);
  assert((await turn("Preview cart")).calls.some((c) => c.output?.confirmation_id));
  await turn(text);
  const review = await turn("Preview cart");
  const preview = review.calls.find((c) => c.name === "preview_order");
  assert.equal(preview?.output?.error_code, reason, text + " " + review.answer);
  assert(!preview.output.confirmation_id);
  await turn("Yes");
  assert.equal((await request("orders")).orders.length, 0);
  assert.equal((await request("cart")).items[0]?.dish_id, dish_id);
  console.log("Passed", text, reason);
}
