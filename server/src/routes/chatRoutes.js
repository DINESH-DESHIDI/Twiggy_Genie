import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { runGenieTurn } from "../agent/genieAgent.js";
import {
  listConversations,
  getConversationMessages,
  getOrCreateConversation,
  deleteConversation,
} from "../services/conversationService.js";
import { inc } from "../lib/metrics.js";

const router = Router();
const chatLimiter = createRateLimiter({ keyPrefix: "chat", maxRequests: 60, windowMs: 60_000 });

router.use(requireAuth);

const ChatSchema = z.object({
  message: z.string().min(1).max(2000),
  conversation_id: z.string().optional(),
});

router.get("/conversations", async (req, res, next) => {
  try {
    res.json({ conversations: await listConversations({ user: req.user }) });
  } catch (err) {
    next(err);
  }
});

router.post("/conversations", async (req, res, next) => {
  try {
    const conv = await getOrCreateConversation({ user: req.user, title: req.body?.title });
    res.status(201).json({ conversation: conv });
  } catch (err) {
    next(err);
  }
});

router.get("/conversations/:conversationId", async (req, res, next) => {
  try {
    res.json(await getConversationMessages({ user: req.user, conversationId: req.params.conversationId }));
  } catch (err) {
    next(err);
  }
});

router.delete("/conversations/:conversationId", async (req, res, next) => {
  try {
    res.json(await deleteConversation({ user: req.user, conversationId: req.params.conversationId }));
  } catch (err) {
    next(err);
  }
});

// Synchronous JSON endpoint (handy for automated evals / REST clients)
router.post("/chat", chatLimiter, validateBody(ChatSchema), async (req, res, next) => {
  try {
    const result = await runGenieTurn({
      user: req.user,
      bearerToken: req.bearerToken,
      message: req.body.message,
      conversationId: req.body.conversation_id,
      requestId: req.requestId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// SSE Streaming endpoint (G1)
router.post("/chat/stream", chatLimiter, validateBody(ChatSchema), async (req, res) => {
  inc("chatStreams");
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  let closed = false;
  req.on("close", () => {
    closed = true;
  });

  const emit = (event, data) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runGenieTurn({
      user: req.user,
      bearerToken: req.bearerToken,
      message: req.body.message,
      conversationId: req.body.conversation_id,
      onEvent: emit,
      requestId: req.requestId,
    });
  } catch (err) {
    emit("error", {
      code: err?.code || "CHAT_ERROR",
      message: err?.message || "Failed to process message",
    });
  } finally {
    if (!closed && !res.writableEnded) {
      res.end();
    }
  }
});

export default router;
