import { Router } from "express";
import { z } from "zod";
import { createEvalToken } from "../services/authService.js";
import { validateBody } from "../middleware/validate.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const evalLimiter = createRateLimiter({ keyPrefix: "eval", maxRequests: 120, windowMs: 60_000 });

const EvalTokenSchema = z.object({
  diet: z.enum(["veg", "nonveg", "jain", "eggetarian"]).optional().default("veg"),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().min(1).max(60).optional().default("Bengaluru"),
  budget: z.number().nonnegative().max(100000).optional().default(500),
  addressText: z.string().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

// Exact evaluator contract: POST /api/eval/token -> { "token": "..." }
router.post("/token", evalLimiter, validateBody(EvalTokenSchema), async (req, res, next) => {
  try {
    const { token } = await createEvalToken(req.body);
    res.status(200).json({ token });
  } catch (err) {
    next(err);
  }
});

export default router;
