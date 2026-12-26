import { NextResponse } from "next/server";
import { authenticateNextRequest } from "@/server/nextAuth";
import {
  deleteUserConversation,
  getUserConversationWithMessages,
} from "@/server/agent/memoryManager";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateNextRequest(req);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const conversation = await getUserConversationWithMessages(auth.userId, id);
  if (!conversation) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ conversation });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateNextRequest(req);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const res = await deleteUserConversation(auth.userId, id);
  if (!res.deleted) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
