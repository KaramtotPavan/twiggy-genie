import "dotenv/config";
import { createApp } from "./app";
import { closeAllMcpSessions } from "./mcpServer";
import { stopAllOrderSimulations } from "./orderSimulator";
import { prisma } from "./prisma";

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

const server = app.listen(PORT, () => {
  console.log(`[twiggy-server] Commerce API & MCP Server listening on http://localhost:${PORT}`);
  console.log(`[twiggy-server] MCP endpoint: http://localhost:${PORT}/mcp`);
});

async function shutdown() {
  console.log("[twiggy-server] Shutting down...");
  stopAllOrderSimulations();
  await closeAllMcpSessions();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
