import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
];

const OrderItemSchema = new mongoose.Schema(
  {
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    qty: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
    veg_type: { type: String, required: true },
    jain_friendly: { type: Boolean, required: true },
    allergens: { type: [String], default: [] },
  },
  { _id: false }
);

const StatusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    timestamp: { type: Date, default: Date.now },
    note: { type: String, default: "" },
  },
  { _id: false }
);

const OrderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    restaurantId: { type: String, required: true },
    restaurantName: { type: String, required: true },
    items: { type: [OrderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ORDER_STATUSES, default: "PLACED", index: true },
    statusHistory: { type: [StatusHistorySchema], default: [] },
    deliveryAddress: { type: String, required: true },
    city: { type: String, required: true },
    etaMinutes: { type: Number, required: true },
    distanceKm: { type: Number, required: true },
    etaAssumedMethod: { type: String, required: true },
    estimatedDeliveryAt: { type: Date, required: true },
    confirmationId: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, default: null, index: true },
    cancelReason: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

OrderSchema.index({ userId: 1, createdAt: -1 });

export const Order = mongoose.model("Order", OrderSchema);
