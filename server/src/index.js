import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { logger } from "./lib/logger.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { handleMcpRequest } from "./mcp/server.js";
import { startOrderSimulator, stopOrderSimulator } from "./services/orderSimulator.js";

import healthRoutes from "./routes/healthRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import evalRoutes from "./routes/evalRoutes.js";
import commerceRoutes from "./routes/commerceRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(",").map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(requestIdMiddleware);
  app.use(createRateLimiter({ keyPrefix: "global" }));

  // Health, readiness & observability
  app.use("/", healthRoutes);

  // Exact evaluator token endpoint
  app.use("/api/eval", evalRoutes);

  // Auth & profile
  app.use("/api/auth", authRoutes);

  // Commerce REST API
  app.use("/api", commerceRoutes);

  // Chat & SSE streaming
  app.use("/api", chatRoutes);

  // Remote MCP Streamable HTTP endpoint (supports POST, GET, DELETE per spec)
  app.all("/mcp", handleMcpRequest);

  // 404 fallback
  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: `Route ${req.method} ${req.originalUrl} not found`,
      },
    });
  });

  app.use(errorHandler);
  return app;
}

async function start() {
  await connectDB();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info("server.started", {
      port: env.PORT,
      mcpEndpoint: `http://localhost:${env.PORT}/mcp`,
      model: env.GEMINI_MODEL,
    });
  });

  startOrderSimulator(2000);

  const shutdown = async (signal) => {
    logger.info("server.shutdown", { signal });
    stopOrderSimulator();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

if (process.argv[1] && process.argv[1].endsWith("index.js")) {
  start().catch((err) => {
    logger.error("server.start_failed", { error: err.message });
    process.exit(1);
  });
}
