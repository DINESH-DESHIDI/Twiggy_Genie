import crypto from "crypto";
import { logger } from "../lib/logger.js";
import { inc, recordLatency } from "../lib/metrics.js";

export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers["x-request-id"];
  req.requestId = typeof incoming === "string" && incoming.length <= 64 ? incoming : "req_" + crypto.randomBytes(6).toString("hex");
  res.setHeader("X-Request-Id", req.requestId);

  const start = Date.now();
  inc("requestsTotal");

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    recordLatency(durationMs);
    if (res.statusCode >= 500) inc("requestsError");

    if (!req.path.startsWith("/health")) {
      logger.info("http.request", {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs,
        userId: req.user?._id?.toString() || null,
      });
    }
  });

  next();
}
