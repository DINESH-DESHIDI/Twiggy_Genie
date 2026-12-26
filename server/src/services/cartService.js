import { Cart } from "../models/Cart.js";
import { Restaurant } from "../models/Restaurant.js";
import { Dish } from "../models/Dish.js";
import { AuditLog } from "../models/AuditLog.js";
import { OrderConfirmation } from "../models/OrderConfirmation.js";
import { calculateDeliveryEta, calculateDeliveryFee } from "../lib/geo.js";
import { validateDishForUser, validateRestaurantOpen } from "../lib/guardrails.js";
import { Errors } from "../lib/errors.js";
import { inc } from "../lib/metrics.js";
import { env } from "../config/env.js";

async function recordAudit(userId, action, outcome, reason, metadata = {}, requestId = null) {
  try {
    await AuditLog.create({ requestId, userId, action, outcome, reason, metadata });
  } catch {
    // Audit logging must not crash primary flows
  }
}

export function computeCartTotals(cart, restaurant, user) {
  const items = cart?.items || [];
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const deliveryFee = calculateDeliveryFee(subtotal);
  const total = subtotal + deliveryFee;
  const maxPrep = items.length > 0 ? Math.max(...items.map((i) => i.prep_minutes || 15)) : 0;
  const eta =
    restaurant && items.length > 0
      ? calculateDeliveryEta({ restaurant, user, prepMinutes: maxPrep })
      : { etaMinutes: 0, distanceKm: 0, travelMinutes: 0, prepMinutes: 0, method: "empty_cart" };

  return {
    restaurantId: cart?.restaurantId || null,
    restaurantName: cart?.restaurantName || null,
    items,
    itemCount: items.reduce((sum, i) => sum + i.qty, 0),
    subtotal,
    deliveryFee,
    total,
    etaMinutes: eta.etaMinutes,
    distanceKm: eta.distanceKm,
    etaMethod: eta.method,
    budget: user?.budget ?? null,
    withinBudget: user?.budget ? total <= user.budget : true,
    exceedsHighValueThreshold: total > env.HIGH_VALUE_THRESHOLD_INR,
    highValueThreshold: env.HIGH_VALUE_THRESHOLD_INR,
    version: cart?.version || 1,
  };
}

// Clear pending previews whenever the cart changes so stale IDs can't be placed
async function invalidatePendingConfirmations(userId) {
  await OrderConfirmation.updateMany(
    { userId, status: "PENDING" },
    { $set: { status: "INVALIDATED" } }
  );
}

export async function viewCart({ user }) {
  const cart = await Cart.findOne({ userId: user._id }).lean();
  if (!cart || cart.items.length === 0) {
    return computeCartTotals({ items: [], version: cart?.version || 1 }, null, user);
  }
  const restaurant = await Restaurant.findOne({ id: cart.restaurantId }).lean();
  return computeCartTotals(cart, restaurant, user);
}

export async function addToCart({ user, dish_id, quantity = 1, replace_restaurant = false, requestId = null }) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    throw Errors.badRequest("Quantity must be an integer between 1 and 50", "INVALID_QUANTITY");
  }

  const dishId = String(dish_id || "").trim().toUpperCase();
  const dish = await Dish.findOne({ id: dishId }).lean();
  if (!dish) {
    throw Errors.notFound(`Dish "${dish_id}" not found`, "DISH_NOT_FOUND");
  }

  const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).lean();
  const openCheck = validateRestaurantOpen(restaurant);
  if (!openCheck.ok) {
    inc("guardrailDenials");
    await recordAudit(user._id, "add_to_cart", "DENY", openCheck.reason, { dishId, restaurantId: dish.restaurant_id }, requestId);
    throw Errors.unprocessable(openCheck.reason, openCheck.code);
  }

  // Enforce diet and allergen rules against the live dish record
  const safety = validateDishForUser(user, dish);
  if (!safety.ok) {
    inc("guardrailDenials");
    if (safety.code === "ALLERGEN_VIOLATION") inc("allergenDenials");
    if (safety.code === "DIET_VIOLATION") inc("dietDenials");
    await recordAudit(user._id, "add_to_cart", "DENY", safety.reason, { dishId, code: safety.code, conflicts: safety.conflicts }, requestId);
    throw Errors.unprocessable(safety.reason, safety.code, { conflicts: safety.conflicts || [] });
  }

  let cart = await Cart.findOne({ userId: user._id });
  if (!cart) {
    cart = new Cart({ userId: user._id, items: [], version: 1 });
  }

  // Single-restaurant cart rule
  if (cart.restaurantId && cart.restaurantId !== restaurant.id && cart.items.length > 0) {
    if (!replace_restaurant) {
      throw Errors.conflict(
        `Your cart already contains items from "${cart.restaurantName}" (${cart.restaurantId}). Clear cart or pass replace_restaurant=true to switch to "${restaurant.name}".`,
        "CART_RESTAURANT_MISMATCH"
      );
    }
    cart.items = [];
  }

  cart.restaurantId = restaurant.id;
  cart.restaurantName = restaurant.name;

  const existing = cart.items.find((i) => i.dishId === dish.id);
  if (existing) {
    existing.qty += qty;
    existing.price = dish.price; // Always authoritative backend price
  } else {
    cart.items.push({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      qty,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      prep_minutes: dish.prep_minutes,
    });
  }

  cart.version += 1;
  await cart.save();
  await invalidatePendingConfirmations(user._id);

  await recordAudit(user._id, "add_to_cart", "ALLOW", "Item added to cart", { dishId: dish.id, qty, restaurantId: restaurant.id }, requestId);
  return computeCartTotals(cart.toObject(), restaurant, user);
}

export async function updateCartItemQty({ user, dish_id, quantity }) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 0 || qty > 50) {
    throw Errors.badRequest("Quantity must be an integer between 0 and 50", "INVALID_QUANTITY");
  }

  const cart = await Cart.findOne({ userId: user._id });
  if (!cart || cart.items.length === 0) {
    throw Errors.notFound("Cart is empty", "EMPTY_CART");
  }

  const dishId = String(dish_id || "").trim().toUpperCase();
  const idx = cart.items.findIndex((i) => i.dishId === dishId);
  if (idx === -1) {
    throw Errors.notFound(`Dish "${dish_id}" is not in your cart`, "ITEM_NOT_IN_CART");
  }

  if (qty === 0) {
    cart.items.splice(idx, 1);
  } else {
    cart.items[idx].qty = qty;
  }

  if (cart.items.length === 0) {
    cart.restaurantId = null;
    cart.restaurantName = null;
  }

  cart.version += 1;
  await cart.save();
  await invalidatePendingConfirmations(user._id);

  const restaurant = cart.restaurantId ? await Restaurant.findOne({ id: cart.restaurantId }).lean() : null;
  return computeCartTotals(cart.toObject(), restaurant, user);
}

export async function clearCart({ user }) {
  const cart = await Cart.findOne({ userId: user._id });
  if (cart) {
    cart.items = [];
    cart.restaurantId = null;
    cart.restaurantName = null;
    cart.version += 1;
    await cart.save();
  }
  await invalidatePendingConfirmations(user._id);
  return computeCartTotals({ items: [], version: cart?.version || 1 }, null, user);
}
