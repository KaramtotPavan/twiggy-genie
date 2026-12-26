// Single-origin production entry point. Express handles commerce and MCP
// directly, so no intermediary parses or buffers streaming bodies.
import { createServer } from "node:http";
import next from "next";
import { createApp } from "../src/server/app";
import { prisma } from "../src/server/prisma";
import { resumeActiveOrderSimulations, stopAllOrderSimulations } from "../src/server/orderSimulator";
import { closeAllMcpSessions } from "../src/server/mcpServer";
import { runSeed } from "./seed";

async function start() {
  const port = Number(process.env.PORT || 10000);
  if (!process.env.DATABASE_URL || (process.env.JWT_SECRET?.trim().length || 0) < 32)
    throw new Error("Database or signing secret missing");
  process.env.MCP_SERVER_URL = 'http://127.0.0.1:' + port;
  process.env.CORS_ALLOWED_ORIGINS ||= process.env.RENDER_EXTERNAL_URL || process.env.MCP_SERVER_URL;
  await runSeed();
  const web = next({dev:false, hostname:"0.0.0.0", port});
  await web.prepare();
  const handle = web.getRequestHandler();
  const api = createApp();
  const server = createServer((req,res) => {
    const path = (req.url || "/").split("?")[0];
    if (path === "/mcp" || (path.startsWith("/api/") && !/^\/api\/(chat|conversations|voice)(\/|$)/.test(path))) {
      api(req,res);
    } else {
      void handle(req,res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    }
  });
  await resumeActiveOrderSimulations();
  server.listen(port, "0.0.0.0", () => console.log("Twiggy ready on port",port));
  async function stop() {
    server.close();
    stopAllOrderSimulations();
    const deadline = setTimeout(() => process.exit(1), 12000);
    deadline.unref();
    await closeAllMcpSessions();
    server.closeAllConnections();
    await web.close();
    await prisma.$disconnect();
    process.exit(0);
  }
  process.once("SIGTERM",stop);
  process.once("SIGINT",stop);
}
start().catch((error) => {
  console.error("Twiggy startup failed", error?.code || error?.name);
  process.exit(1);
});
