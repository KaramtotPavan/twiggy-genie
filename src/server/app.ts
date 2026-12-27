import express from "express";
import cors from "cors";
import { createApiRouter } from "./apiRoutes";
import { handleMcpGetOrDelete, handleMcpPost } from "./mcpServer";
import { createRateLimiter } from "./rateLimit";

function buildCorsOriginHandler():
  | boolean
  | ((origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => void) {
  const configured = (process.env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.length === 0) {
    return true;
  }
  return (origin, cb) => {
    if (!origin) return cb(null, true);
    if (
      configured.includes(origin) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
    ) {
      return cb(null, true);
    }
    return cb(new Error("CORS origin not allowed"), false);
  };
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.RENDER === "true") app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "geolocation=(self), microphone=(self)");
    if (req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.use(
    cors({
      origin: buildCorsOriginHandler(),
      credentials: true,
      exposedHeaders: [
        "Mcp-Session-Id",
        "mcp-session-id",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
        "Retry-After",
      ],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Mcp-Session-Id",
        "mcp-session-id",
        "mcp-protocol-version",
        "Last-Event-ID",
      ],
    })
  );

  app.use(express.json({ limit: "2mb" }));

  const globalRateLimiter = createRateLimiter({
    keyPrefix: "global",
    windowMs: 60_000,
    maxRequests: 300,
    loopbackMultiplier: 6,
  });
  app.use(globalRateLimiter);

  app.use("/api", createApiRouter());

  app.post("/mcp", (req, res) => {
    void handleMcpPost(req, res);
  });
  app.get("/mcp", (req, res) => {
    void handleMcpGetOrDelete(req, res);
  });
  app.delete("/mcp", (req, res) => {
    void handleMcpGetOrDelete(req, res);
  });

  return app;
}
