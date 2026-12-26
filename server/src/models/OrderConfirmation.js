import mongoose from "mongoose";

const OrderConfirmationSchema = new mongoose.Schema(
  {
    confirmationId: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    restaurantId: { type: String, required: true },
    restaurantName: { type: String, required: true },
    cartVersion: { type: Number, required: true },
    cartSnapshotHash: { type: String, required: true },
    items: { type: [mongoose.Schema.Types.Mixed], required: true },
    subtotal: { type: Number, required: true },
    deliveryFee: { type: Number, required: true },
    total: { type: Number, required: true },
    etaMinutes: { type: Number, required: true },
    distanceKm: { type: Number, required: true },
    etaAssumedMethod: { type: String, required: true },
    deliveryAddress: { type: String, required: true },
    requiresHighValueApproval: { type: Boolean, default: false },
    highValueApproved: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["PENDING", "CONSUMED", "EXPIRED", "INVALIDATED"],
      default: "PENDING",
      index: true,
    },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    orderId: { type: String, default: null },
  },
  { timestamps: true }
);

// Keep expired confirmations for explicit "expired" error reporting for 1 hour after expiry
OrderConfirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const OrderConfirmation = mongoose.model("OrderConfirmation", OrderConfirmationSchema);
