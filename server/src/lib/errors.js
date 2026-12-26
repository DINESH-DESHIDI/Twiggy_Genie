export class AppError extends Error {
  constructor(message, { statusCode = 400, code = "BAD_REQUEST", details = null } = {}) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  badRequest: (msg, code = "BAD_REQUEST", details = null) => new AppError(msg, { statusCode: 400, code, details }),
  unauthorized: (msg = "Authentication required", code = "UNAUTHORIZED") => new AppError(msg, { statusCode: 401, code }),
  forbidden: (msg = "Access denied", code = "FORBIDDEN") => new AppError(msg, { statusCode: 403, code }),
  notFound: (msg = "Resource not found", code = "NOT_FOUND") => new AppError(msg, { statusCode: 404, code }),
  conflict: (msg, code = "CONFLICT", details = null) => new AppError(msg, { statusCode: 409, code, details }),
  unprocessable: (msg, code = "GUARDRAIL_VIOLATION", details = null) => new AppError(msg, { statusCode: 422, code, details }),
};
