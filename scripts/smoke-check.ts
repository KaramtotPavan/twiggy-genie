import "dotenv/config";
import path from "node:path";
import { spawn } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const WORKDIR = path.resolve(process.cwd());

async function waitForUrl(url: string, timeoutMs = 25000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const pgProc = spawn("npx", ["tsx", "scripts/local-pg.ts"], {
    cwd: WORKDIR,
    shell: true,
    stdio: "pipe",
  });
  await new Promise((r) => setTimeout(r, 3500));

  const apiProc = spawn("npx", ["tsx", "src/server/index.ts"], {
    cwd: WORKDIR,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const webProc = spawn("npx", ["next", "start", "-p", "3000"], {
    cwd: WORKDIR,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  apiProc.stderr.on("data", (d) => process.stderr.write(`[api-err] ${d}`));
  webProc.stderr.on("data", (d) => process.stderr.write(`[web-err] ${d}`));
  webProc.stdout.on("data", (d) => process.stdout.write(`[web-out] ${d}`));

  try {
    await waitForUrl("http://127.0.0.1:4000/api/health", 25000);
    await waitForUrl("http://127.0.0.1:3000/", 25000);

    const health = await (await fetch("http://127.0.0.1:4000/api/health")).json();
    console.log("[smoke] Health:", JSON.stringify(health));

    const tokenRes = await fetch("http://127.0.0.1:4000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 350,
      }),
    });
    const tokenJson = (await tokenRes.json()) as { token: string };
    console.log("[smoke] Eval token minted:", Boolean(tokenJson.token));

    const client = new Client({ name: "smoke-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://127.0.0.1:4000/mcp"),
      { requestInit: { headers: { Authorization: `Bearer ${tokenJson.token}` } } }
    );
    await client.connect(transport);
    const tools = await client.listTools();
    console.log("[smoke] MCP tools:", tools.tools.map((t) => t.name).join(", "));
    await transport.close();
    await client.close();

    const homeRes = await fetch("http://127.0.0.1:3000/");
    console.log("[smoke] Next.js / status:", homeRes.status);

    const chatRes = await fetch("http://127.0.0.1:3000/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenJson.token}`,
      },
      body: JSON.stringify({
        messages: [
          {
            id: "m1",
            role: "user",
            parts: [
              {
                type: "text",
                text: "order something spicy under 300 in 30 minutes",
              },
            ],
          },
        ],
      }),
    });
    const chatBody = await chatRes.text();
    console.log(
      "[smoke] Next.js /api/chat status:",
      chatRes.status,
      "stream bytes:",
      chatBody.length
    );
    if (!chatRes.ok || !chatBody.includes("search_restaurants")) {
      throw new Error(`Chat endpoint failed smoke check: ${chatBody}`);
    }
  } finally {
    for (const proc of [webProc, apiProc, pgProc]) {
      if (proc.pid) {
        spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
      }
    }
  }
}

main()
  .then(() => {
    console.log("[smoke] All live checks PASSED!");
    process.exit(0);
  })
  .catch((err) => {
    console.error("[smoke] FAILED:", err);
    process.exit(1);
  });
