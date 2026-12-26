import type { UIMessage } from "ai";
import { extractBearerToken, verifyAuthToken } from "@/server/auth";
import {
  orchestrateGenieChat,
  type AgentChatContextUser,
} from "@/server/agent/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 30;

const MCP_BASE_URL =
  process.env.MCP_SERVER_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:4000";

export async function POST(req: Request) {
  const token = extractBearerToken(req.headers.get("authorization"));
  if (!token) {
    return new Response(
      JSON.stringify({
        error: "UNAUTHORIZED",
        message: "Missing Authorization bearer token",
      }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    verifyAuthToken(token);
  } catch {
    return new Response(
      JSON.stringify({ error: "UNAUTHORIZED", message: "Invalid bearer token" }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }

  const body = (await req.json()) as {
    messages?: UIMessage[];
    conversationId?: string | null;
  };
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const conversationId =
    req.headers.get("x-conversation-id") || body.conversationId || null;

  const ctxRes = await fetch(`${MCP_BASE_URL}/api/chat-context`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!ctxRes.ok) {
    return new Response(
      JSON.stringify({
        error: "USER_NOT_FOUND",
        message: "Unable to load user context",
      }),
      { status: ctxRes.status, headers: { "Content-Type": "application/json" } }
    );
  }

  const { user, participants, cartItemCount, pendingConfirmation, usualOrders } =
    (await ctxRes.json()) as {
      user: AgentChatContextUser;
      participants: Array<{ guestName: string; diet: string; allergens: string[] }>;
      cartItemCount?: number;
      pendingConfirmation: {
        id: string;
        requiresHighValueConfirmation: boolean;
      } | null;
      usualOrders: Array<{
        dishId: string;
        dishName: string;
        restaurantName: string;
        lastPrice: number;
      }>;
    };

  return orchestrateGenieChat({
    messages,
    conversationId,
    languageHeader: req.headers.get("x-chat-lang"),
    mcpBaseUrl: MCP_BASE_URL,
    token,
    user,
    participants: participants ?? [],
    cartItemCount: cartItemCount ?? 0,
    pendingConfirmation,
    usualOrders: usualOrders ?? [],
  });
}
