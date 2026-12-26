import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { startLocalPostgres, type LocalPgHandle } from "./local-pg";

function isPortOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.setTimeout(800, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForHttp(url: string, timeoutMs = 25000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  let localPg: LocalPgHandle | null = null;
  const dbUrl = process.env.DATABASE_URL || "";
  const isLocal = dbUrl.includes("127.0.0.1:5432") || dbUrl.includes("localhost:5432");

  if (isLocal && !(await isPortOpen("127.0.0.1", 5432))) {
    localPg = await startLocalPostgres(5432);
  }

  const children: ChildProcess[] = [];

  const binExt = process.platform === "win32" ? ".cmd" : "";
  const localTsx = path.resolve(process.cwd(), "node_modules", ".bin", `tsx${binExt}`);
  const localNext = path.resolve(process.cwd(), "node_modules", ".bin", `next${binExt}`);
  const apiBin = fs.existsSync(localTsx) ? `"${localTsx}"` : "npx tsx";
  const nextBin = fs.existsSync(localNext) ? `"${localNext}"` : "npx next";

  const apiProc = spawn(apiBin, ["src/server/index.ts"], {
    stdio: "inherit",
    shell: true,
    env: process.env,
  });
  children.push(apiProc);

  const webProc = spawn(nextBin, ["start", "-p", "3000"], {
    stdio: "inherit",
    shell: true,
    env: process.env,
  });
  children.push(webProc);

  const [apiOk, webOk] = await Promise.all([
    waitForHttp("http://127.0.0.1:4000/api/health"),
    waitForHttp("http://127.0.0.1:3000/"),
  ]);

  if (apiOk && webOk) {
    console.log("[live] READY -> Web: http://localhost:3000 | API: http://localhost:4000/api/health | MCP: http://localhost:4000/mcp");
  } else {
    console.error(`[live] Startup check incomplete (apiOk=${apiOk}, webOk=${webOk})`);
  }

  const shutdown = async () => {
    for (const child of children) {
      if (child.pid) {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      }
    }
    if (localPg) {
      await localPg.stop();
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((err) => {
  console.error("[live] Failed:", err);
  process.exit(1);
});
