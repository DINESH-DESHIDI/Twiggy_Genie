import { User } from "../models/User.js";
import { verifyToken } from "../lib/crypto.js";
import { Errors } from "../lib/errors.js";

export async function extractUserFromBearer(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw Errors.unauthorized("Missing or malformed Authorization: Bearer <token> header");
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw Errors.unauthorized("Empty bearer token");
  }
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw Errors.unauthorized("Invalid or expired authentication token", "INVALID_TOKEN");
  }
  const user = await User.findById(payload.sub);
  if (!user) {
    throw Errors.unauthorized("User account no longer exists", "USER_NOT_FOUND");
  }
  return user;
}

export async function requireAuth(req, res, next) {
  try {
    req.user = await extractUserFromBearer(req.headers.authorization);
    req.bearerToken = req.headers.authorization.slice(7).trim();
    next();
  } catch (err) {
    next(err);
  }
}
