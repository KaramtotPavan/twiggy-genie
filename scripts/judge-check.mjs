// Exercise only disposable eval identities. Never accept a real user's token.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { session, api, web } from "./probe.mjs";

const deadline = setTimeout(() => {
  console.error("Timeout after 90s");
  process.exit(1);
}, 90000);
const started = Date.now();
const clients = [];
const required = [
  "search_restaurants",
  "get_menu",
  "view_cart",
  "add_to_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
];

function origin(url) {
  const u = new URL(url);
  assert(
    u.origin === url &&
      (u.protocol === "https:" ||
        (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))),
    "Use an HTTPS origin or local HTTP without trailing slash"
  );
}

async function user() {
  const s = await session({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  const client = new Client({ name: "twiggy-judge-check", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("/mcp", api), {
    requestInit: {
      headers: { Authorization: s.h.authorization },
      redirect: "error",
    },
  });
  await client.connect(transport);
  clients.push({ client, transport });
  const call = async (name, args = {}, expectError = false) => {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(Boolean(r.isError), expectError, name + " returned unexpected status");
    if (expectError) return;
    assert(r.structuredContent, name + " missing structuredContent");
    return r.structuredContent;
  };
  return { client, call, s };
}

try {
  origin(web);
  origin(api);
  assert((await fetch(web)).ok, "Web app unavailable");
  assert((await fetch(api + "/api/health")).ok, "API unavailable");
  assert.equal(
    (
      await fetch(api + "/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
    401
  );

  const a = await user(),
    b = await user();
  const { tools } = await a.client.listTools();
  for (const name of required) {
    const t = tools.find((t) => t.name === name);
    assert(t?.inputSchema?.type === "object" && t?.outputSchema?.type === "object", name + " schema");
  }
  console.log("Bearer authentication and schemas passed.", tools.length, "tools.");

  const search = await a.call("search_restaurants", { veg_only: true, max_total: 500 });
  assert(search.exact_matches.length);
  const menu = await a.call("get_menu", { restaurant_id: "R001" });
  assert(menu.dishes.some((d) => d.dish_id === "D0001"));
  await a.call("add_to_cart", { dish_id: "D0001", quantity: 1 });
  assert.equal((await b.call("view_cart")).items.length, 0);

  const preview = await a.call("preview_order");
  assert(preview.total_amount <= 500 && preview.confirmation_id);
  const proof = { confirmation_id: preview.confirmation_id };
  await b.call("place_order", proof, true);
  await a.call("place_order", {}, true);
  assert.equal((await a.s.request("orders")).orders.length, 0);
  console.log("Discovery, cart isolation, preview and invalid approvals passed.");

  if (process.argv.includes("--simulate-order")) {
    const order = await a.call("place_order", proof);
    assert.equal(order.total_amount, preview.total_amount);
    await a.call("place_order", proof, true);
    const id = { order_id: order.order_id };
    assert.equal((await a.call("track_order", id)).order_id, order.order_id);
    await b.call("track_order", id, true);
    assert.equal((await a.call("cancel_order", id)).status, "CANCELLED");
    console.log("Simulated checkout, replay rejection, tracking and cancellation passed.");
  }

  const status = await fetch(web + "/api/chat/status");
  assert(status.ok);
  const live = (await status.json()).configured;
  if (process.argv.includes("--require-live")) {
    assert(
      live && process.env.ALLOW_MODEL_COST === "yes",
      "A configured provider and ALLOW_MODEL_COST=yes are required"
    );
    const t = await b.s.turn(
      "Search Bengaluru for vegetarian dosa under ₹500. Only show options, no changes."
    );
    assert(
      t.mode === "llm" &&
        t.answer &&
        t.calls.some((c) => c.output?.exact_matches?.length || c.output?.dishes?.length),
      "No live grounded search observed"
    );
    assert.equal((await b.call("view_cart")).items.length, 0);
    assert.equal((await b.s.request("orders")).orders.length, 0);
    console.log("Live provider read-only search passed.");
  } else {
    console.log("Live provider skipped.", live ? "Configured but unverified." : "Guided mode.");
  }
  console.log("Completed in", Date.now() - started, "ms.");
} catch (e) {
  console.error(
    "Check failed.",
    e instanceof assert.AssertionError ? e.message.split("\n")[0] : e.name
  );
  process.exitCode = 1;
} finally {
  await Promise.allSettled(
    clients.map(async ({ client, transport }) => {
      try {
        await transport.terminateSession();
      } finally {
        await client.close();
      }
    })
  );
  clearTimeout(deadline);
}
