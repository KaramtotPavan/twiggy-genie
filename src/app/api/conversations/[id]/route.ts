import { NextResponse } from "next/server";
import { extractBearerToken, verifyAuthToken } from "@/server/auth";
import {
  deleteUserConversation,
  getUserConversationWithMessages,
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

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = authenticate(req);
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const { id } = await context.params;
  const conversation = await getUserConversationWithMessages(userId, id);
  if (!conversation) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ conversation });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = authenticate(req);
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const { id } = await context.params;
  const res = await deleteUserConversation(userId, id);
  if (!res.deleted) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
