import { Errors } from "../lib/errors.js";

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(
        Errors.badRequest("Validation failed", "VALIDATION_ERROR", result.error.flatten().fieldErrors)
      );
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return next(
        Errors.badRequest("Invalid query parameters", "VALIDATION_ERROR", result.error.flatten().fieldErrors)
      );
    }
    req.validatedQuery = result.data;
    next();
  };
}
