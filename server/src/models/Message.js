import mongoose from "mongoose";

const ToolTraceSchema = new mongoose.Schema(
  {
    tool: { type: String, required: true },
    status: { type: String, enum: ["running", "success", "error"], required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    summary: { type: String, default: "" },
    durationMs: { type: Number, default: 0 },
  },
  { _id: false }
);

const MessageSchema = new mongoose.Schema(
  {
    conversationId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    toolTraces: { type: [ToolTraceSchema], default: [] },
    orderPreview: { type: mongoose.Schema.Types.Mixed, default: null },
    orderStatus: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

MessageSchema.index({ conversationId: 1, createdAt: 1 });

export const Message = mongoose.model("Message", MessageSchema);
