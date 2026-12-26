import { NextResponse } from "next/server";
import { getLlmStatus, verifyLlmProviderHealth } from "@/server/agent/llmProvider";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getLlmStatus());
}

export async function POST() {
  const verifiedStatus = await verifyLlmProviderHealth();
  return NextResponse.json(verifiedStatus);
}
