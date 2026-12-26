import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env (d:\Twiggy_Genie\.env) and allow server/.env override
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env"), override: false });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/twiggy_genie"),
  JWT_SECRET: z.string().min(16).default("twiggy-genie-dev-jwt-secret-change-in-production-2026"),
  JWT_EXPIRES_IN: z.string().default("24h"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  MCP_SERVER_URL: z.string().url().default("http://127.0.0.1:4000/mcp"),
  CONFIRMATION_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  HIGH_VALUE_THRESHOLD_INR: z.coerce.number().positive().default(2000),
  ORDER_STAGE_INTERVAL_MS: z.coerce.number().int().positive().default(8000),
  DELIVERY_SPEED_KMPH: z.coerce.number().positive().default(25),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
