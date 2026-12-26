import { NextResponse } from "next/server";
import { extractBearerToken, verifyAuthToken } from "@/server/auth";
import {
  createUserConversation,
  listUserConversations,
} from "@/server/agent/memoryManager";

export const runtime = "nodejs";

function authenticate(req: Request): string | null {
  const token = extractBearerToken(req.headers.get("authorization"));
  if (!token) return null;
  try {
    const payload = verifyAuthToken(token);
    return payload.userId;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const userId = authenticate(req);
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const conversations = await listUserConversations(userId);
  return NextResponse.json({ conversations });
}

export async function POST(req: Request) {
  const userId = authenticate(req);
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    language?: "en" | "hi" | "te";
  };
  const created = await createUserConversation(
    userId,
    body.title || "New Conversation",
    body.language === "hi" || body.language === "te" ? body.language : "en"
  );
  return NextResponse.json({ conversation: created }, { status: 201 });
}
