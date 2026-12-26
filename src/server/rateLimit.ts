import type { NextFunction, Request, Response } from "express";

interface WindowBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, WindowBucket>();

function extractClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function isLoopback(ip: string): boolean {
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    ip.startsWith("127.")
  );
}

export interface RateLimitOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  loopbackMultiplier?: number;
}

export function createRateLimiter(options: RateLimitOptions) {
  const multiplier = options.loopbackMultiplier ?? 5;

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = extractClientIp(req);
    const limit = isLoopback(ip)
      ? options.maxRequests * multiplier
      : options.maxRequests;
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader("X-RateLimit-Limit", String(limit));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, limit - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, limit - existing.count);
    res.setHeader("X-RateLimit-Limit", String(limit));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (existing.count > limit) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: "RATE_LIMIT_EXCEEDED",
        message: `Too many requests on ${options.keyPrefix}. Retry in ${retryAfterSec}s.`,
        retry_after_seconds: retryAfterSec,
      });
      return;
    }

    next();
  };
}

export function resetRateLimitBuckets(): void {
  buckets.clear();
}
