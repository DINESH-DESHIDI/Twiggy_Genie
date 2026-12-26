import mongoose from "mongoose";

// Stores idempotency keys so retried place_order calls don't duplicate orders
const IdempotencyRecordSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    operation: { type: String, required: true },
    statusCode: { type: Number, required: true },
    response: { type: mongoose.Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true }
);

IdempotencyRecordSchema.index({ userId: 1, operation: 1, key: 1 }, { unique: true });

export const IdempotencyRecord = mongoose.model("IdempotencyRecord", IdempotencyRecordSchema);
