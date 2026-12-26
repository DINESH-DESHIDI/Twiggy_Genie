import { Cart } from "../models/Cart.js";
import { Restaurant } from "../models/Restaurant.js";
import { Dish } from "../models/Dish.js";
import { Order } from "../models/Order.js";
import { OrderConfirmation } from "../models/OrderConfirmation.js";
import { OutboxEvent } from "../models/OutboxEvent.js";
import { IdempotencyRecord } from "../models/IdempotencyRecord.js";
import { AuditLog } from "../models/AuditLog.js";
import { computeCartTotals } from "./cartService.js";
import { computeCartSnapshotHash, generateEventId, generateOrderId } from "../lib/crypto.js";
import { validateDishForUser, validateRestaurantOpen } from "../lib/guardrails.js";
import { Errors } from "../lib/errors.js";
import { inc } from "../lib/metrics.js";
import { env } from "../config/env.js";

const CANCELLABLE_STATUSES = new Set(["PLACED", "ACCEPTED", "PREPARING"]);
const LIFECYCLE_STAGES = [
  { status: "ACCEPTED", note: "Restaurant accepted your order" },
  { status: "PREPARING", note: "Kitchen started preparing your food" },
  { status: "OUT_FOR_DELIVERY", note: "Delivery partner picked up your order" },
  { status: "DELIVERED", note: "Order delivered. Enjoy your meal!" },
];

export async function placeOrder({ user, confirmation_id, idempotency_key = null, requestId = null }) {
  if (!confirmation_id || typeof confirmation_id !== "string") {
    inc("confirmationDenials");
    throw Errors.badRequest("A valid confirmation_id from preview_order is required to place an order.", "MISSING_CONFIRMATION_ID");
  }

  // Idempotency key check — safe retries never create duplicate orders
  if (idempotency_key) {
    const existing = await IdempotencyRecord.findOne({
      userId: user._id,
      operation: "place_order",
      key: idempotency_key,
    }).lean();
    if (existing) {
      return { ...existing.response, idempotent_replay: true };
    }
  }

  const conf = await OrderConfirmation.findOne({ confirmationId: confirmation_id.trim() });
  if (!conf) {
    inc("confirmationDenials");
    throw Errors.badRequest("Invalid confirmation ID. Please call preview_order first.", "INVALID_CONFIRMATION_ID");
  }

  // Cross-user isolation
  if (conf.userId.toString() !== user._id.toString()) {
    inc("confirmationDenials");
    await AuditLog.create({
      requestId,
      userId: user._id,
      action: "place_order",
      outcome: "DENY",
      reason: "Attempted to use another user's confirmation ID",
      metadata: { confirmationId: conf.confirmationId },
    });
    throw Errors.forbidden("This confirmation ID does not belong to your account.", "CONFIRMATION_OWNERSHIP_MISMATCH");
  }

  if (conf.status === "CONSUMED") {
    inc("confirmationDenials");
    throw Errors.conflict("This confirmation ID has already been used.", "CONFIRMATION_REUSED");
  }

  if (conf.status === "INVALIDATED") {
    inc("confirmationDenials");
    throw Errors.conflict("Your cart changed after this preview. Please call preview_order again.", "CONFIRMATION_INVALIDATED");
  }

  if (conf.status === "EXPIRED" || conf.expiresAt.getTime() < Date.now()) {
    conf.status = "EXPIRED";
    await conf.save();
    inc("confirmationDenials");
    throw Errors.conflict("This confirmation ID has expired. Please call preview_order again.", "CONFIRMATION_EXPIRED");
  }

  // High-value (> ₹2,000) additional explicit approval check
  if (conf.requiresHighValueApproval && !conf.highValueApproved) {
    inc("confirmationDenials");
    throw Errors.unprocessable(
      `Order total (₹${conf.total}) exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Generate a fresh confirmation via preview_order with high_value_approved=true after explicit user approval.`,
      "HIGH_VALUE_APPROVAL_REQUIRED"
    );
  }

  // Verify live cart still matches exact confirmed snapshot (TOCTOU protection)
  const cart = await Cart.findOne({ userId: user._id }).lean();
  if (!cart || cart.items.length === 0) {
    throw Errors.badRequest("Your cart is empty.", "EMPTY_CART");
  }

  const restaurant = await Restaurant.findOne({ id: cart.restaurantId }).lean();
  const openCheck = validateRestaurantOpen(restaurant);
  if (!openCheck.ok) {
    inc("guardrailDenials");
    throw Errors.unprocessable(openCheck.reason, openCheck.code);
  }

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
      throw Errors.unprocessable(safety.reason, safety.code);
    }
    freshItems.push({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      qty: cartItem.qty,
      lineTotal: dish.price * cartItem.qty,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      allergens: dish.allergens,
      prep_minutes: dish.prep_minutes,
    });
  }

  const summary = computeCartTotals({ ...cart, items: freshItems }, restaurant, user);
  const currentHash = computeCartSnapshotHash({
    restaurantId: restaurant.id,
    items: freshItems,
    total: summary.total,
    deliveryAddress: conf.deliveryAddress,
  });

  if (currentHash !== conf.cartSnapshotHash || cart.version !== conf.cartVersion) {
    conf.status = "INVALIDATED";
    await conf.save();
    inc("confirmationDenials");
    throw Errors.conflict(
      "Cart contents or prices changed after preview. Please call preview_order again.",
      "CART_SNAPSHOT_MISMATCH"
    );
  }

  // Atomic conditional consume to prevent concurrent double-submit race conditions
  const consumed = await OrderConfirmation.findOneAndUpdate(
    { _id: conf._id, status: "PENDING" },
    { $set: { status: "CONSUMED", consumedAt: new Date() } },
    { new: true }
  );
  if (!consumed) {
    inc("confirmationDenials");
    throw Errors.conflict("Confirmation ID was already consumed by a concurrent request.", "CONFIRMATION_REUSED");
  }

  const orderId = generateOrderId();
  const now = new Date();
  const estimatedDeliveryAt = new Date(now.getTime() + summary.etaMinutes * 60_000);

  const order = await Order.create({
    orderId,
    userId: user._id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    items: freshItems.map(({ prep_minutes, ...rest }) => rest),
    subtotal: summary.subtotal,
    deliveryFee: summary.deliveryFee,
    total: summary.total,
    status: "PLACED",
    statusHistory: [{ status: "PLACED", timestamp: now, note: "Order placed successfully" }],
    deliveryAddress: conf.deliveryAddress,
    city: user.city || restaurant.city,
    etaMinutes: summary.etaMinutes,
    distanceKm: summary.distanceKm,
    etaAssumedMethod: summary.etaMethod,
    estimatedDeliveryAt,
    confirmationId: conf.confirmationId,
    idempotencyKey: idempotency_key || null,
  });

  consumed.orderId = orderId;
  await consumed.save();

  // Clear user's cart
  await Cart.updateOne(
    { userId: user._id },
    { $set: { items: [], restaurantId: null, restaurantName: null }, $inc: { version: 1 } }
  );

  // Schedule Transactional Outbox events for reliable delivery lifecycle progression
  const outboxDocs = LIFECYCLE_STAGES.map((stage, idx) => ({
    eventId: generateEventId(),
    aggregateType: "Order",
    aggregateId: orderId,
    eventType: "ORDER_STAGE_ADVANCE",
    payload: { nextStatus: stage.status, note: stage.note },
    status: "PENDING",
    processAt: new Date(now.getTime() + env.ORDER_STAGE_INTERVAL_MS * (idx + 1)),
  }));
  await OutboxEvent.insertMany(outboxDocs);

  inc("ordersPlaced");
  await AuditLog.create({
    requestId,
    userId: user._id,
    action: "place_order",
    outcome: "ALLOW",
    reason: "Order placed with verified confirmation",
    metadata: { orderId, total: order.total, restaurantId: restaurant.id },
  });

  const response = formatOrder(order);

  if (idempotency_key) {
    await IdempotencyRecord.updateOne(
      { userId: user._id, operation: "place_order", key: idempotency_key },
      {
        $setOnInsert: {
          statusCode: 201,
          response,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      },
      { upsert: true }
    );
  }

  return response;
}

export async function trackOrder({ user, order_id }) {
  if (!order_id) {
    throw Errors.badRequest("order_id is required", "MISSING_ORDER_ID");
  }
  const order = await Order.findOne({ orderId: String(order_id).trim().toUpperCase() }).lean();
  if (!order) {
    throw Errors.notFound(`Order "${order_id}" not found`, "ORDER_NOT_FOUND");
  }
  if (order.userId.toString() !== user._id.toString()) {
    throw Errors.forbidden("You do not have access to this order.", "ORDER_ACCESS_DENIED");
  }
  return formatOrder(order);
}

export async function listOrders({ user, limit = 20 }) {
  const orders = await Order.find({ userId: user._id }).sort({ createdAt: -1 }).limit(Math.min(limit, 50)).lean();
  return orders.map(formatOrder);
}

export async function cancelOrder({ user, order_id, reason = "Cancelled by user", requestId = null }) {
  if (!order_id) {
    throw Errors.badRequest("order_id is required", "MISSING_ORDER_ID");
  }
  const order = await Order.findOne({ orderId: String(order_id).trim().toUpperCase() });
  if (!order) {
    throw Errors.notFound(`Order "${order_id}" not found`, "ORDER_NOT_FOUND");
  }
  if (order.userId.toString() !== user._id.toString()) {
    throw Errors.forbidden("You do not have access to this order.", "ORDER_ACCESS_DENIED");
  }
  if (order.status === "CANCELLED") {
    throw Errors.conflict("Order is already cancelled.", "ORDER_ALREADY_CANCELLED");
  }
  if (!CANCELLABLE_STATUSES.has(order.status)) {
    throw Errors.conflict(
      `Order cannot be cancelled while in "${order.status}" status.`,
      "ORDER_NOT_CANCELLABLE"
    );
  }

  order.status = "CANCELLED";
  order.cancelReason = reason;
  order.cancelledAt = new Date();
  order.statusHistory.push({ status: "CANCELLED", timestamp: new Date(), note: reason });
  await order.save();

  // Cancel any pending outbox lifecycle transitions
  await OutboxEvent.updateMany(
    { aggregateId: order.orderId, status: "PENDING" },
    { $set: { status: "PROCESSED", lastError: "Order cancelled" } }
  );

  inc("ordersCancelled");
  await AuditLog.create({
    requestId,
    userId: user._id,
    action: "cancel_order",
    outcome: "ALLOW",
    reason,
    metadata: { orderId: order.orderId },
  });

  return formatOrder(order);
}

export function formatOrder(order) {
  return {
    order_id: order.orderId,
    restaurant_id: order.restaurantId,
    restaurant_name: order.restaurantName,
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total: order.total,
    status: order.status,
    status_history: order.statusHistory,
    delivery_address: order.deliveryAddress,
    city: order.city,
    eta_minutes: order.etaMinutes,
    distance_km: order.distanceKm,
    eta_method: order.etaAssumedMethod,
    estimated_delivery_at: order.estimatedDeliveryAt,
    cancel_reason: order.cancelReason,
    cancelled_at: order.cancelledAt,
    created_at: order.createdAt,
  };
}
