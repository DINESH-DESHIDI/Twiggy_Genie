import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { generateConversationId } from "../lib/crypto.js";
import { Errors } from "../lib/errors.js";

export async function getOrCreateConversation({ user, conversationId, title }) {
  if (conversationId) {
    const existing = await Conversation.findOne({ conversationId, userId: user._id });
    if (existing) return existing;
    throw Errors.notFound("Conversation not found", "CONVERSATION_NOT_FOUND");
  }
  return Conversation.create({
    conversationId: generateConversationId(),
    userId: user._id,
    title: title ? String(title).slice(0, 60) : "New Food Chat",
  });
}

export async function listConversations({ user }) {
  return Conversation.find({ userId: user._id }).sort({ updatedAt: -1 }).limit(30).lean();
}

export async function getConversationMessages({ user, conversationId, limit = 50 }) {
  const conv = await Conversation.findOne({ conversationId, userId: user._id }).lean();
  if (!conv) throw Errors.notFound("Conversation not found", "CONVERSATION_NOT_FOUND");
  const messages = await Message.find({ conversationId, userId: user._id })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();
  return { conversation: conv, messages };
}

export async function appendMessage({ user, conversationId, role, content, toolTraces = [], orderPreview = null, orderStatus = null }) {
  const msg = await Message.create({
    conversationId,
    userId: user._id,
    role,
    content,
    toolTraces,
    orderPreview,
    orderStatus,
  });
  await Conversation.updateOne({ conversationId, userId: user._id }, { $set: { updatedAt: new Date() } });
  return msg;
}

export async function deleteConversation({ user, conversationId }) {
  const conv = await Conversation.findOneAndDelete({ conversationId, userId: user._id });
  if (!conv) throw Errors.notFound("Conversation not found", "CONVERSATION_NOT_FOUND");
  await Message.deleteMany({ conversationId, userId: user._id });
  return { deleted: true, conversationId };
}
