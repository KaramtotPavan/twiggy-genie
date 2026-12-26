import { NextResponse } from "next/server";
import { getLlmStatus, verifyLlmProviderHealth } from "@/server/agent/llmProvider";
import { authenticateNextRequest } from "@/server/nextAuth";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getLlmStatus());
}

export async function POST(req: Request) {
  const auth = await authenticateNextRequest(req);
  if (!auth.ok) return auth.response;
  const verifiedStatus = await verifyLlmProviderHealth();
  return NextResponse.json(verifiedStatus);
}
