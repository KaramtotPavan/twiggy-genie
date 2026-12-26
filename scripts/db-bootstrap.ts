import "dotenv/config";
import net from "node:net";
import { execSync } from "node:child_process";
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
    socket.setTimeout(1000, () => {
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
  } else if (!isLocal) {
    console.log("[db-bootstrap] Pushing Prisma schema to remote PostgreSQL...");
    execSync("npx prisma db push --accept-data-loss", {
      stdio: "inherit",
      env: process.env,
    });
  }

  try {
    const { runSeed } = await import("./seed");
    await runSeed();

    const { prisma } = await import("../src/server/prisma");
    const [restCount, dishCount, userCount] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
      prisma.user.count(),
    ]);
    console.log(
      `[db-bootstrap] Verified counts -> restaurants: ${restCount}, dishes: ${dishCount}, users: ${userCount}`
    );
    await prisma.$disconnect();
  } finally {
    if (localPg) {
      await localPg.stop();
    }
  }
}

main().catch((err) => {
  console.error("[db-bootstrap] Failed:", err);
  process.exit(1);
});
