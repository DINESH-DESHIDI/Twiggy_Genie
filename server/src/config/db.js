import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "../lib/logger.js";

let isConnected = false;

export async function connectDB(uri = env.MONGODB_URI, retries = 5) {
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set("strictQuery", true);

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        maxPoolSize: 20,
      });
      isConnected = true;
      logger.info("db.connected", { dbName: mongoose.connection.name });
      return mongoose.connection;
    } catch (err) {
      logger.warn("db.connect_retry", { attempt, retries, error: err.message });
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** (attempt - 1), 8000)));
    }
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    isConnected = false;
    logger.info("db.disconnected");
  }
}

export function getDbHealth() {
  const states = { 0: "disconnected", 1: "connected", 2: "connecting", 3: "disconnecting" };
  return {
    state: states[mongoose.connection.readyState] || "unknown",
    ok: mongoose.connection.readyState === 1,
    name: mongoose.connection.name || null,
  };
}
