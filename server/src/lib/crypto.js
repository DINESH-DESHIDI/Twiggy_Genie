import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export async function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      isEvalUser: Boolean(user.isEvalUser),
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

// Cryptographically secure confirmation ID (never guessable or LLM-invented)
export function generateConfirmationId() {
  return "conf_" + crypto.randomBytes(18).toString("base64url");
}

export function generateOrderId() {
  return "ORD-" + crypto.randomBytes(5).toString("hex").toUpperCase();
}

export function generateEventId() {
  return "evt_" + crypto.randomBytes(12).toString("hex");
}

export function generateConversationId() {
  return "conv_" + crypto.randomBytes(10).toString("hex");
}

// Canonical SHA-256 hash of cart snapshot to detect ANY mutation between preview and place
export function computeCartSnapshotHash({ restaurantId, items, total, deliveryAddress }) {
  const normalizedItems = [...items]
    .map((item) => ({
      dishId: String(item.dishId),
      qty: Number(item.qty),
      price: Number(item.price),
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));

  const payload = JSON.stringify({
    restaurantId: String(restaurantId || ""),
    items: normalizedItems,
    total: Number(total),
    deliveryAddress: String(deliveryAddress || "").trim().toLowerCase(),
  });

  return crypto.createHash("sha256").update(payload).digest("hex");
}
