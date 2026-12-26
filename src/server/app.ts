import express from "express";
import cors from "cors";
import { createApiRouter } from "./apiRoutes";
import { handleMcpGetOrDelete, handleMcpPost } from "./mcpServer";

export function createApp() {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.use(
    cors({
      origin: true,
      credentials: true,
      exposedHeaders: ["Mcp-Session-Id", "mcp-session-id"],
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
