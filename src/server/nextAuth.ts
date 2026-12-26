import { NextResponse } from "next/server";
import { extractBearerToken, verifyAuthToken, type JwtPayload } from "./auth";
import { prisma } from "./prisma";

export type NextAuthResult =
  | { ok: true; userId: string; payload: JwtPayload; token: string }
  | { ok: false; response: NextResponse };

export async function authenticateNextRequest(req: Request): Promise<NextAuthResult> {
  const token = extractBearerToken(req.headers.get("authorization"));
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "UNAUTHORIZED", message: "Missing Authorization bearer token" },
        { status: 401 }
      ),
    };
  }

  let payload: JwtPayload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "UNAUTHORIZED", message: "Invalid or expired bearer token" },
        { status: 401 }
      ),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, tokenVersion: true },
  });
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "UNAUTHORIZED", message: "Token user not found" },
        { status: 401 }
      ),
    };
  }

  if ((payload.tokenVersion ?? 0) !== user.tokenVersion) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "TOKEN_REVOKED",
          message: "Token has been rotated or revoked. Sign in again or use your new token.",
        },
        { status: 401 }
      ),
    };
  }

  return { ok: true, userId: user.id, payload, token };
}
