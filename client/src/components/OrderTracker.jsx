import React from "react";
import { PackageCheck, RefreshCw, XCircle } from "lucide-react";

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function OrderTracker({ orders, onRefresh, onCancel }) {
  return (
    <div className="orders-panel">
      <div className="panel-header">
        <div className="panel-title">
          <PackageCheck size={16} /> Order Tracking
        </div>
        <button type="button" className="text-btn" onClick={onRefresh}>
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="empty-panel">
          <p>No orders yet.</p>
          <span>Placed orders will update live through delivery stages.</span>
        </div>
      ) : (
        <div className="order-list">
          {orders.map((order) => {
            const currentIdx = STAGES.indexOf(order.status);
            const isCancelled = order.status === "CANCELLED";
            const canCancel = ["PLACED", "ACCEPTED", "PREPARING"].includes(order.status);

            return (
              <div key={order.order_id} className="order-card">
                <div className="order-card-top">
                  <div>
                    <div className="order-id">{order.order_id}</div>
                    <div className="order-rest">{order.restaurant_name}</div>
                  </div>
                  <span className={`status-pill ${order.status.toLowerCase()}`}>
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>

                {!isCancelled && (
                  <div className="lifecycle-bar">
                    {STAGES.map((stage, i) => (
                      <div
                        key={stage}
                        className={`lifecycle-step ${i <= currentIdx ? "done" : ""}`}
                        title={stage}
                      />
                    ))}
                  </div>
                )}

                <div className="order-card-meta">
                  <span>₹{order.total}</span>
                  <span>ETA ~{order.eta_minutes} min</span>
                </div>

                {canCancel && (
                  <button
                    type="button"
                    className="cancel-order-btn"
                    onClick={() => onCancel(order.order_id)}
                  >
                    <XCircle size={12} /> Cancel order
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
