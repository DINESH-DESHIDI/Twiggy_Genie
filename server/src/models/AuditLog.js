import mongoose from "mongoose";

// Records allow/deny events for cart, guardrail, and order checks
const AuditLogSchema = new mongoose.Schema(
  {
    requestId: { type: String, default: null, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    action: { type: String, required: true, index: true },
    outcome: { type: String, enum: ["ALLOW", "DENY", "ERROR"], required: true, index: true },
    reason: { type: String, default: "" },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

AuditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.model("AuditLog", AuditLogSchema);
