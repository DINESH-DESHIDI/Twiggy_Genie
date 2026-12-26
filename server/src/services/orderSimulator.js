import { OutboxEvent } from "../models/OutboxEvent.js";
import { Order } from "../models/Order.js";
import { logger } from "../lib/logger.js";

const STAGE_ORDER = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

let timer = null;
let running = false;

export async function processDueOutboxEvents() {
  if (running) return;
  running = true;
  try {
    const now = new Date();
    // Claim up to 20 due events
    const due = await OutboxEvent.find({
      status: "PENDING",
      eventType: "ORDER_STAGE_ADVANCE",
      processAt: { $lte: now },
    })
      .sort({ processAt: 1 })
      .limit(20);

    for (const evt of due) {
      const claimed = await OutboxEvent.findOneAndUpdate(
        { _id: evt._id, status: "PENDING" },
        { $set: { status: "PROCESSING" }, $inc: { attempts: 1 } },
        { new: true }
      );
      if (!claimed) continue;

      try {
        const order = await Order.findOne({ orderId: claimed.aggregateId });
        if (!order || order.status === "CANCELLED" || order.status === "DELIVERED") {
          claimed.status = "PROCESSED";
          await claimed.save();
          continue;
        }

        const nextStatus = claimed.payload?.nextStatus;
        const currIdx = STAGE_ORDER.indexOf(order.status);
        const nextIdx = STAGE_ORDER.indexOf(nextStatus);

        if (nextIdx > currIdx) {
          order.status = nextStatus;
          order.statusHistory.push({
            status: nextStatus,
            timestamp: new Date(),
            note: claimed.payload?.note || `Moved to ${nextStatus}`,
          });
          await order.save();
          logger.info("order.stage_advanced", { orderId: order.orderId, status: nextStatus });
        }

        claimed.status = "PROCESSED";
        await claimed.save();
      } catch (err) {
        claimed.status = claimed.attempts >= 3 ? "FAILED" : "PENDING";
        claimed.lastError = err.message;
        await claimed.save();
      }
    }
  } catch (err) {
    logger.error("outbox.worker_error", { error: err.message });
  } finally {
    running = false;
  }
}

export function startOrderSimulator(intervalMs = 2000) {
  if (timer) return;
  timer = setInterval(processDueOutboxEvents, intervalMs);
  if (timer.unref) timer.unref();
  logger.info("outbox.worker_started", { intervalMs });
}

export function stopOrderSimulator() {
  if (timer) {
    clearInterval(timer);
    timer = null;
    logger.info("outbox.worker_stopped");
  }
}
