import { Cart } from "../models/Cart.js";
import { Restaurant } from "../models/Restaurant.js";
import { Dish } from "../models/Dish.js";
import { OrderConfirmation } from "../models/OrderConfirmation.js";
import { AuditLog } from "../models/AuditLog.js";
import { computeCartTotals } from "./cartService.js";
import { computeCartSnapshotHash, generateConfirmationId } from "../lib/crypto.js";
import { validateDishForUser, validateRestaurantOpen } from "../lib/guardrails.js";
import { Errors } from "../lib/errors.js";
import { inc } from "../lib/metrics.js";
import { env } from "../config/env.js";

/**
 * Revalidates cart against authoritative DB state and creates a short-lived,
 * cryptographically secure OrderConfirmation bound to the user + cart snapshot.
 */
export async function previewOrder({ user, delivery_address, high_value_approved = false, requestId = null }) {
  const cart = await Cart.findOne({ userId: user._id }).lean();
  if (!cart || cart.items.length === 0) {
    throw Errors.badRequest("Your cart is empty. Add items before previewing an order.", "EMPTY_CART");
  }

  const restaurant = await Restaurant.findOne({ id: cart.restaurantId }).lean();
  const openCheck = validateRestaurantOpen(restaurant);
  if (!openCheck.ok) {
    inc("guardrailDenials");
    throw Errors.unprocessable(openCheck.reason, openCheck.code);
  }

  // Revalidate every dish from authoritative Dish collection (never trust cached cart prices/allergens)
  const freshItems = [];
  for (const cartItem of cart.items) {
    const dish = await Dish.findOne({ id: cartItem.dishId }).lean();
    if (!dish) {
      throw Errors.unprocessable(`Dish "${cartItem.dishId}" is no longer available`, "DISH_UNAVAILABLE");
    }
    const safety = validateDishForUser(user, dish);
    if (!safety.ok) {
      inc("guardrailDenials");
      if (safety.code === "ALLERGEN_VIOLATION") inc("allergenDenials");
      if (safety.code === "DIET_VIOLATION") inc("dietDenials");
      await AuditLog.create({
        requestId,
        userId: user._id,
        action: "preview_order",
        outcome: "DENY",
        reason: safety.reason,
        metadata: { dishId: dish.id, code: safety.code },
      });
      throw Errors.unprocessable(safety.reason, safety.code, { conflicts: safety.conflicts || [] });
    }
    freshItems.push({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      qty: cartItem.qty,
      lineTotal: dish.price * cartItem.qty,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      prep_minutes: dish.prep_minutes,
    });
  }

  const summary = computeCartTotals({ ...cart, items: freshItems }, restaurant, user);
  const deliveryAddress = (delivery_address || user.addressText || `${user.city} Center`).trim();
  const requiresHighValueApproval = summary.total > env.HIGH_VALUE_THRESHOLD_INR;

  // Invalidate previous pending confirmations for this user
  await OrderConfirmation.updateMany({ userId: user._id, status: "PENDING" }, { $set: { status: "INVALIDATED" } });

  const confirmationId = generateConfirmationId();
  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_SECONDS * 1000);
  const snapshotHash = computeCartSnapshotHash({
    restaurantId: restaurant.id,
    items: freshItems,
    total: summary.total,
    deliveryAddress,
  });

  await OrderConfirmation.create({
    confirmationId,
    userId: user._id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    cartVersion: cart.version,
    cartSnapshotHash: snapshotHash,
    items: freshItems,
    subtotal: summary.subtotal,
    deliveryFee: summary.deliveryFee,
    total: summary.total,
    etaMinutes: summary.etaMinutes,
    distanceKm: summary.distanceKm,
    etaAssumedMethod: summary.etaMethod,
    deliveryAddress,
    requiresHighValueApproval,
    highValueApproved: requiresHighValueApproval ? Boolean(high_value_approved) : true,
    status: "PENDING",
    expiresAt,
  });

  const warnings = [];
  if (user.budget && summary.total > user.budget) {
    warnings.push(`Order total (₹${summary.total}) exceeds your profile budget (₹${user.budget}).`);
  }
  if (requiresHighValueApproval && !high_value_approved) {
    warnings.push(
      `Order total (₹${summary.total}) exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Additional explicit user approval is required before placing this order.`
    );
  }

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: env.CONFIRMATION_TTL_SECONDS,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    items: freshItems,
    subtotal: summary.subtotal,
    delivery_fee: summary.deliveryFee,
    total: summary.total,
    eta_minutes: summary.etaMinutes,
    distance_km: summary.distanceKm,
    eta_method: summary.etaMethod,
    delivery_address: deliveryAddress,
    budget: user.budget ?? null,
    within_budget: summary.withinBudget,
    requires_high_value_approval: requiresHighValueApproval,
    high_value_approved: requiresHighValueApproval ? Boolean(high_value_approved) : true,
    warnings,
    next_step:
      requiresHighValueApproval && !high_value_approved
        ? `Ask the user to explicitly approve this high-value order (₹${summary.total} > ₹${env.HIGH_VALUE_THRESHOLD_INR}), then call preview_order with high_value_approved=true to generate a fresh approved confirmation ID before calling place_order.`
        : "Show this preview to the user and ask for explicit confirmation before calling place_order with confirmation_id.",
  };
}
