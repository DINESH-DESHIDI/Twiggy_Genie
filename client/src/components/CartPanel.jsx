import React from "react";
import { ShoppingBag, Clock, Minus, Plus, Trash2, ShieldCheck, AlertTriangle } from "lucide-react";

export default function CartPanel({
  cart,
  preview,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onConfirmOrder,
  busy,
}) {
  const hasItems = cart?.items && cart.items.length > 0;
  const requiresHighValue = preview?.requires_high_value_approval && !preview?.high_value_approved;

  return (
    <div className="cart-panel">
      <div className="panel-header">
        <div className="panel-title">
          <ShoppingBag size={16} /> Live Cart
        </div>
        {hasItems && (
          <button type="button" className="text-btn danger" onClick={onClearCart} disabled={busy}>
            <Trash2 size={13} /> Clear
          </button>
        )}
      </div>

      {!hasItems ? (
        <div className="empty-panel">
          <p>Your cart is empty.</p>
          <span>Ask Twiggy Genie to discover dishes and add them here.</span>
        </div>
      ) : (
        <>
          <div className="cart-restaurant">
            <strong>{cart.restaurantName}</strong>
            <span className="cart-eta">
              <Clock size={12} /> ~{cart.etaMinutes} min
            </span>
          </div>

          <div className="cart-items">
            {cart.items.map((item) => (
              <div key={item.dishId} className="cart-item">
                <div className="cart-item-info">
                  <div className="cart-item-name">
                    <span className={`diet-dot ${item.veg_type}`} title={item.veg_type} />
                    {item.name}
                  </div>
                  <div className="cart-item-price">₹{item.price} each</div>
                </div>
                <div className="qty-control">
                  <button
                    type="button"
                    onClick={() => onUpdateQty(item.dishId, item.qty - 1)}
                    disabled={busy}
                  >
                    <Minus size={12} />
                  </button>
                  <span>{item.qty}</span>
                  <button
                    type="button"
                    onClick={() => onUpdateQty(item.dishId, item.qty + 1)}
                    disabled={busy}
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="cart-totals">
            <div>
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div>
              <span>Delivery fee</span>
              <span>{cart.deliveryFee === 0 ? "FREE" : `₹${cart.deliveryFee}`}</span>
            </div>
            <div className="total-row">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
          </div>

          {cart.budget && cart.total > cart.budget && (
            <div className="warning-banner">
              <AlertTriangle size={14} /> Exceeds your ₹{cart.budget} budget.
            </div>
          )}

          {!preview ? (
            <button type="button" className="btn-primary full" onClick={() => onPreviewOrder(false)} disabled={busy}>
              Preview order
            </button>
          ) : (
            <div className="preview-box">
              <div className="preview-header">
                <ShieldCheck size={15} /> Order Preview Ready
              </div>
              <div className="preview-meta">
                Confirmation: <code>{preview.confirmation_id}</code>
              </div>
              <div className="preview-meta">Deliver to: {preview.delivery_address}</div>
              {preview.warnings?.map((w, i) => (
                <div key={i} className="warning-banner compact">
                  <AlertTriangle size={13} /> {w}
                </div>
              ))}
              {requiresHighValue ? (
                <button
                  type="button"
                  className="btn-warning full"
                  onClick={() => onPreviewOrder(true)}
                  disabled={busy}
                >
                  Approve order over ₹{preview.high_value_threshold || 2000} (₹{preview.total})
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary full"
                  onClick={() => onConfirmOrder(preview.confirmation_id)}
                  disabled={busy}
                >
                  Confirm &amp; place order · ₹{preview.total}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
