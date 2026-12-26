import type { UIMessage } from "ai";
import { authenticateNextRequest } from "@/server/nextAuth";
import {
  orchestrateGenieChat,
  type AgentChatContextUser,
} from "@/server/agent/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 30;

function getMcpBaseUrl(): string {
  return (
    process.env.MCP_SERVER_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:4000"
  );
}

export async function POST(req: Request) {
  const auth = await authenticateNextRequest(req);
  if (!auth.ok) return auth.response;
  const { token } = auth;
  const mcpBaseUrl = getMcpBaseUrl();

  const body = (await req.json()) as {
    messages?: UIMessage[];
    conversationId?: string | null;
  };
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const conversationId =
    req.headers.get("x-conversation-id") || body.conversationId || null;

  const ctxRes = await fetch(`${mcpBaseUrl}/api/chat-context`, {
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

  const {
    user,
    participants,
    cartItemCount,
    pendingConfirmation,
    usualOrders,
    preferenceMemory,
    ambientContext,
  } = (await ctxRes.json()) as {
    user: AgentChatContextUser;
    participants: Array<{ guestName: string; diet: string; allergens: string[] }>;
    cartItemCount?: number;
    pendingConfirmation: {
      id: string;
      totalAmount?: number;
      requiresHighValueConfirmation: boolean;
      highValueSecondConfirmed?: boolean;
    } | null;
    usualOrders: Array<{
      dishId: string;
      dishName: string;
      restaurantName: string;
      lastPrice: number;
    }>;
    preferenceMemory?: Record<string, unknown>;
    ambientContext?: Record<string, unknown> | null;
  };

  return orchestrateGenieChat({
    signal: req.signal,
    messages,
    conversationId,
    languageHeader: req.headers.get("x-chat-lang"),
    mcpBaseUrl,
    token,
    user,
    participants: participants ?? [],
    cartItemCount: cartItemCount ?? 0,
    pendingConfirmation,
    usualOrders: usualOrders ?? [],
    preferenceMemory,
    ambientContext,
  });
}
