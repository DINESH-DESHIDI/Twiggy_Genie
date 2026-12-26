import mongoose from "mongoose";

// Outbox events for async order status updates
const OutboxEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, index: true },
    aggregateType: { type: String, required: true, default: "Order" },
    aggregateId: { type: String, required: true, index: true },
    eventType: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "PROCESSED", "FAILED"],
      default: "PENDING",
      index: true,
    },
    processAt: { type: Date, required: true, index: true },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

OutboxEventSchema.index({ status: 1, processAt: 1 });

export const OutboxEvent = mongoose.model("OutboxEvent", OutboxEventSchema);
