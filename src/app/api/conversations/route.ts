import { NextResponse } from "next/server";
import { authenticateNextRequest } from "@/server/nextAuth";
import {
  createUserConversation,
  listUserConversations,
} from "@/server/agent/memoryManager";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const auth = await authenticateNextRequest(req);
  if (!auth.ok) return auth.response;
  const conversations = await listUserConversations(auth.userId);
  return NextResponse.json({ conversations });
}

export async function POST(req: Request) {
  const auth = await authenticateNextRequest(req);
  if (!auth.ok) return auth.response;
  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    language?: "en" | "hi" | "te";
  };
  const created = await createUserConversation(
    auth.userId,
    body.title || "New Conversation",
    body.language === "hi" || body.language === "te" ? body.language : "en"
  );
  return NextResponse.json({ conversation: created }, { status: 201 });
}
