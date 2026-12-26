import "dotenv/config";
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

async function main() {
  let localPg: LocalPgHandle | null = null;
  const dbUrl = process.env.DATABASE_URL || "";
  const isLocal = dbUrl.includes("127.0.0.1:5432") || dbUrl.includes("localhost:5432");

  if (isLocal && !(await isPortOpen("127.0.0.1", 5432))) {
    localPg = await startLocalPostgres(5432);
  }

  const children: ChildProcess[] = [];

  const spawnNpm = (scriptName: string) => {
    const child = spawn("npm", ["run", scriptName], {
      stdio: "inherit",
      shell: true,
      env: process.env,
    });
    children.push(child);
    return child;
  };

  spawnNpm("dev:server");
  spawnNpm("dev:web");

  const shutdown = async () => {
    for (const child of children) {
      child.kill("SIGTERM");
    }
    if (localPg) {
      await localPg.stop();
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[dev] Failed:", err);
  process.exit(1);
});
