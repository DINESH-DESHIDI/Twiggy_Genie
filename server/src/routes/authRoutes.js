import { Router } from "express";
import { z } from "zod";
import { registerUser, loginUser, updateUserProfile } from "../services/authService.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const authLimiter = createRateLimiter({ keyPrefix: "auth", maxRequests: 40, windowMs: 60_000 });

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  name: z.string().min(1).max(80).optional(),
  diet: z.enum(["veg", "nonveg", "jain", "eggetarian"]).optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().min(1).max(60).optional(),
  budget: z.number().nonnegative().max(100000).optional(),
  addressText: z.string().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const ProfileUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  diet: z.enum(["veg", "nonveg", "jain", "eggetarian"]).optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().min(1).max(60).optional(),
  budget: z.number().nonnegative().max(100000).optional(),
  addressText: z.string().max(300).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  addresses: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        line: z.string().min(1).max(300),
        city: z.string().min(1).max(60),
        lat: z.number().nullable().optional(),
        lng: z.number().nullable().optional(),
        isDefault: z.boolean().optional(),
      })
    )
    .optional(),
});

router.post("/register", authLimiter, validateBody(RegisterSchema), async (req, res, next) => {
  try {
    const data = await registerUser(req.body);
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

router.post("/login", authLimiter, validateBody(LoginSchema), async (req, res, next) => {
  try {
    const data = await loginUser(req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user.toSafeProfile() });
});

router.patch("/profile", requireAuth, validateBody(ProfileUpdateSchema), async (req, res, next) => {
  try {
    const profile = await updateUserProfile(req.user, req.body);
    res.json({ user: profile });
  } catch (err) {
    next(err);
  }
});

export default router;
