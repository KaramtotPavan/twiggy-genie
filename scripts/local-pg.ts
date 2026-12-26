import path from "node:path";
import fs from "node:fs";
import { execSync } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

export interface LocalPgHandle {
  db: PGlite;
  stop: () => Promise<void>;
}

export async function ensurePgliteSchema(db: PGlite): Promise<void> {
  const check = await db.query<{ exists: string | null }>(
    `SELECT to_regclass('public."User"') AS exists`
  );
  if (check.rows[0]?.exists) {
    // Ensure newer tables & columns exist if upgrading an existing local .pgdata volume
    await db.exec(`
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "loyaltyPoints" INTEGER NOT NULL DEFAULT 120;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "preferEvDelivery" BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "noCutleryDefault" BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deliveryInstructions" TEXT NOT NULL DEFAULT 'Leave at door';
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "preferenceMemoryJson" JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE "Cart" ADD COLUMN IF NOT EXISTS "cartVersion" INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE "Cart" ADD COLUMN IF NOT EXISTS "redeemLoyaltyPoints" BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE "Cart" ADD COLUMN IF NOT EXISTS "authorizedBudgetCap" INTEGER;
      ALTER TABLE "Cart" ADD COLUMN IF NOT EXISTS "authorizedBudgetScope" TEXT;
      ALTER TABLE "Cart" ADD COLUMN IF NOT EXISTS "authorizedBudgetCartVersion" INTEGER;
      ALTER TABLE "Cart" ADD COLUMN IF NOT EXISTS "authorizedBudgetReason" TEXT;
      ALTER TABLE "GroupParticipant" ADD COLUMN IF NOT EXISTS "budget" INTEGER;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "cartId" TEXT;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "cartVersion" INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "totalAmountPaise" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "pointsRedeemed" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "loyaltyDiscount" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'INR';
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "addressSnapshot" TEXT NOT NULL DEFAULT '';
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "policyVersion" TEXT NOT NULL DEFAULT '1.2.0';
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "highValueChallengeCode" TEXT;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "highValueInitialAttemptAt" TIMESTAMP(3);
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "highValueSecondConfirmedAt" TIMESTAMP(3);
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "highValueConfirmedTotal" INTEGER;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "highValueConfirmedCartVersion" INTEGER;
      ALTER TABLE "OrderConfirmation" ADD COLUMN IF NOT EXISTS "authorizedBudgetCapUsed" INTEGER;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "deliveryOtp" TEXT NOT NULL DEFAULT '4829';
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "policyVersion" TEXT NOT NULL DEFAULT '1.2.0';
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "pointsEarned" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "pointsRedeemed" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "loyaltyDiscount" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "co2SavedGrams" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "isEvDelivery" BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "noCutlery" BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "deliveryInstructions" TEXT NOT NULL DEFAULT 'Leave at door';
      CREATE TABLE IF NOT EXISTS "SupportTicket" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "orderId" TEXT,
        "category" TEXT NOT NULL,
        "message" TEXT NOT NULL,
        "resolution" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'OPEN',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE TABLE IF NOT EXISTS "RestaurantReview" (
        "id" TEXT NOT NULL,
        "restaurantId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "orderId" TEXT,
        "userName" TEXT NOT NULL,
        "rating" INTEGER NOT NULL,
        "comment" TEXT NOT NULL,
        "tags" TEXT[],
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "RestaurantReview_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "RestaurantReview_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "RestaurantReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE TABLE IF NOT EXISTS "Conversation" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "title" TEXT NOT NULL DEFAULT 'New Conversation',
        "language" TEXT NOT NULL DEFAULT 'en',
        "topic" TEXT,
        "memoryJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");
      CREATE TABLE IF NOT EXISTS "ConversationMessage" (
        "id" TEXT NOT NULL,
        "conversationId" TEXT NOT NULL,
        "role" TEXT NOT NULL,
        "text" TEXT NOT NULL,
        "partsJson" JSONB,
        "mode" TEXT NOT NULL DEFAULT 'llm',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "ConversationMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "ConversationMessage_conversationId_createdAt_idx" ON "ConversationMessage"("conversationId", "createdAt");
    `);
    return;
  }

  console.log("[local-pg] Applying Prisma PostgreSQL schema DDL...");
  const localPrisma = path.resolve(
    process.cwd(),
    "node_modules",
    ".bin",
    process.platform === "win32" ? "prisma.cmd" : "prisma"
  );
  const prismaCmd = fs.existsSync(localPrisma) ? `"${localPrisma}"` : "npx prisma";
  const ddl = execSync(
    `${prismaCmd} migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`,
    { encoding: "utf-8", env: process.env }
  );
  await db.exec(ddl);
}

export async function startLocalPostgres(
  port = 5432,
  dataDir = path.resolve(process.cwd(), ".pgdata")
): Promise<LocalPgHandle> {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  await ensurePgliteSchema(db);

  const server = new PGLiteSocketServer({
    db,
    port,
    host: "127.0.0.1",
    maxConnections: 25,
  });

  await server.start();
  console.log(`[local-pg] PostgreSQL TCP server listening on 127.0.0.1:${port} (${dataDir})`);

  return {
    db,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}

if (require.main === module) {
  let handle: LocalPgHandle | null = null;
  startLocalPostgres()
    .then((h) => {
      handle = h;
    })
    .catch((err) => {
      console.error("[local-pg] Failed to start:", err);
      process.exit(1);
    });

  const shutdown = async () => {
    if (handle) {
      await handle.stop();
    }
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
