import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import type { DietType } from "@prisma/client";

const JWT_SECRET =
  process.env.JWT_SECRET || "twiggy-genie-local-dev-secret-change-in-production-2026";

export const MCP_AUDIENCE = "twiggy-genie-mcp";

export const DEFAULT_MCP_SCOPES = [
  "menu:read",
  "cart:write",
  "order:preview",
  "order:place",
  "order:track",
  "order:cancel",
  "support:write",
] as const;

export const MCP_SCOPES = DEFAULT_MCP_SCOPES;

export type McpScope = (typeof DEFAULT_MCP_SCOPES)[number];

export interface JwtPayload {
  userId: string;
  email: string;
  isEvalUser?: boolean;
  tokenVersion?: number;
  scopes?: string[];
  jti?: string;
}

export class ValidationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, code = "VALIDATION_ERROR", statusCode = 400) {
    super(message);
    this.name = "ValidationError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function normalizeDietInput(input?: string | null): DietType {
  const normalized = (input ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");

  if (normalized === "jain") return "jain";
  if (normalized === "veg" || normalized === "vegetarian" || normalized === "pureveg") {
    return "veg";
  }
  if (normalized === "eggetarian" || normalized === "egg" || normalized === "eggonly") {
    return "eggetarian";
  }
  if (
    normalized === "nonveg" ||
    normalized === "nonvegetarian" ||
    normalized === "all"
  ) {
    return "nonveg";
  }

  throw new ValidationError(
    `Unsupported diet "${input}". Expected one of: jain, veg, eggetarian, nonveg (or non-veg).`,
    "INVALID_DIET",
    400
  );
}

export function signAuthToken(
  payload: JwtPayload,
  expiresIn: jwt.SignOptions["expiresIn"] = "14d"
): string {
  const tokenPayload: JwtPayload & { aud: string } = {
    userId: payload.userId,
    email: payload.email,
    isEvalUser: Boolean(payload.isEvalUser),
    tokenVersion: payload.tokenVersion ?? 0,
    scopes:
      payload.scopes && payload.scopes.length > 0
        ? payload.scopes
        : [...DEFAULT_MCP_SCOPES],
    aud: MCP_AUDIENCE,
    jti: payload.jti ?? crypto.randomUUID(),
  };
  return jwt.sign(tokenPayload, JWT_SECRET, { expiresIn });
}

export function verifyAuthToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, JWT_SECRET);
  if (typeof decoded === "string" || !decoded.userId) {
    throw new ValidationError("Invalid authentication token", "UNAUTHORIZED", 401);
  }
  if (decoded.aud && decoded.aud !== MCP_AUDIENCE) {
    throw new ValidationError("Invalid token audience", "INVALID_AUDIENCE", 401);
  }
  return {
    userId: String(decoded.userId),
    email: String(decoded.email ?? ""),
    isEvalUser: Boolean(decoded.isEvalUser),
    tokenVersion: typeof decoded.tokenVersion === "number" ? decoded.tokenVersion : 0,
    scopes: Array.isArray(decoded.scopes)
      ? decoded.scopes.map((s) => String(s))
      : [...DEFAULT_MCP_SCOPES],
    jti: typeof decoded.jti === "string" ? decoded.jti : undefined,
  };
}

export function hasScope(payload: JwtPayload | undefined, scope: McpScope): boolean {
  if (!payload || !payload.scopes || payload.scopes.length === 0) return true;
  return payload.scopes.includes(scope);
}

export function maskToken(token: string): string {
  if (!token) return "";
  if (token.length <= 20) return `${token.slice(0, 4)}••••••••`;
  return `${token.slice(0, 12)}••••••••••••••••${token.slice(-8)}`;
}

export function extractBearerToken(headerValue?: string | null): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function comparePassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
