import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
        requestId: req.requestId,
      },
    });
  }

  // Mongoose duplicate key
  if (err?.code === 11000) {
    return res.status(409).json({
      error: {
        code: "DUPLICATE_RESOURCE",
        message: "Resource already exists",
        requestId: req.requestId,
      },
    });
  }

  // Malformed JSON body
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON",
        requestId: req.requestId,
      },
    });
  }

  logger.error("http.unhandled_error", {
    requestId: req.requestId,
    message: err?.message,
    stack: process.env.NODE_ENV === "development" ? err?.stack : undefined,
  });

  const status = err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
  res.status(status).json({
    error: {
      code: err?.code || "INTERNAL_ERROR",
      message: status < 500 ? err.message : "An unexpected server error occurred",
      requestId: req.requestId,
    },
  });
}
