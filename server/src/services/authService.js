import crypto from "crypto";
import { User } from "../models/User.js";
import { hashPassword, verifyPassword, signToken } from "../lib/crypto.js";
import { normalizeAllergenList, normalizeDiet } from "../lib/guardrails.js";
import { Errors } from "../lib/errors.js";

export async function registerUser({ email, password, name, diet, allergens, city, budget, addressText, lat, lng }) {
  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    throw Errors.conflict("An account with this email already exists", "EMAIL_EXISTS");
  }

  const user = await User.create({
    email: email.toLowerCase().trim(),
    passwordHash: await hashPassword(password),
    name: name?.trim() || email.split("@")[0],
    diet: normalizeDiet(diet),
    allergens: normalizeAllergenList(allergens || []),
    city: city?.trim() || "Bengaluru",
    budget: budget ?? 500,
    addressText: addressText?.trim() || `${city?.trim() || "Bengaluru"} City Center`,
    lat: typeof lat === "number" ? lat : null,
    lng: typeof lng === "number" ? lng : null,
    addresses: addressText
      ? [{ label: "Home", line: addressText.trim(), city: city?.trim() || "Bengaluru", lat: lat ?? null, lng: lng ?? null, isDefault: true }]
      : [],
  });

  const token = signToken(user);
  return { token, user: user.toSafeProfile() };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    throw Errors.unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    throw Errors.unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }
  const token = signToken(user);
  return { token, user: user.toSafeProfile() };
}

/**
 * Exact evaluator contract: POST /api/eval/token
 * Creates a fresh isolated user with exact supplied profile values and returns a bearer token.
 */
export async function createEvalToken({ diet, allergens, city, budget, addressText, lat, lng }) {
  const uniqueId = crypto.randomBytes(6).toString("hex");
  const email = `eval-${uniqueId}@twiggy.local`;
  const user = await User.create({
    email,
    passwordHash: await hashPassword(crypto.randomBytes(16).toString("hex")),
    name: `Eval User (${diet || "veg"} - ${city || "Bengaluru"})`,
    isEvalUser: true,
    diet: normalizeDiet(diet || "veg"),
    allergens: normalizeAllergenList(allergens || []),
    city: city?.trim() || "Bengaluru",
    budget: typeof budget === "number" && budget >= 0 ? budget : 500,
    addressText: addressText?.trim() || `${city?.trim() || "Bengaluru"} Center`,
    lat: typeof lat === "number" ? lat : null,
    lng: typeof lng === "number" ? lng : null,
  });

  const token = signToken(user);
  return { token, user: user.toSafeProfile() };
}

export async function updateUserProfile(user, updates) {
  const allowed = {};
  if (updates.name !== undefined) allowed.name = updates.name.trim();
  if (updates.diet !== undefined) allowed.diet = normalizeDiet(updates.diet);
  if (updates.allergens !== undefined) allowed.allergens = normalizeAllergenList(updates.allergens);
  if (updates.city !== undefined) allowed.city = updates.city.trim();
  if (updates.budget !== undefined) allowed.budget = Number(updates.budget);
  if (updates.addressText !== undefined) allowed.addressText = updates.addressText.trim();
  if (updates.lat !== undefined) allowed.lat = updates.lat;
  if (updates.lng !== undefined) allowed.lng = updates.lng;
  if (Array.isArray(updates.addresses)) allowed.addresses = updates.addresses;

  Object.assign(user, allowed);
  await user.save();
  return user.toSafeProfile();
}
