const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

function getToken() {
  return localStorage.getItem("twiggy_token") || "";
}

export function setToken(token) {
  if (token) localStorage.setItem("twiggy_token", token);
  else localStorage.removeItem("twiggy_token");
}

export function hasToken() {
  return Boolean(getToken());
}

async function request(path, options = {}) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  register: (payload) => request("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) => request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  getMe: () => request("/api/auth/me"),
  updateProfile: (payload) => request("/api/auth/profile", { method: "PATCH", body: JSON.stringify(payload) }),

  getCart: () => request("/api/cart"),
  updateCartItem: (dishId, quantity) =>
    request(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),
  clearCart: () => request("/api/cart", { method: "DELETE" }),

  previewOrder: (payload = {}) =>
    request("/api/orders/preview", { method: "POST", body: JSON.stringify(payload) }),
  placeOrder: (confirmation_id, idempotency_key) =>
    request("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmation_id, idempotency_key }),
    }),
  listOrders: () => request("/api/orders"),
  trackOrder: (orderId) => request(`/api/orders/${encodeURIComponent(orderId)}`),
  cancelOrder: (orderId, reason) =>
    request(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  listConversations: () => request("/api/conversations"),
  getConversation: (conversationId) => request(`/api/conversations/${encodeURIComponent(conversationId)}`),
  deleteConversation: (conversationId) =>
    request(`/api/conversations/${encodeURIComponent(conversationId)}`, { method: "DELETE" }),

  createEvalDemoUser: async (profile) => {
    const res = await request("/api/eval/token", { method: "POST", body: JSON.stringify(profile) });
    return res.token;
  },
};

/**
 * SSE streaming client for POST /api/chat/stream
 */
export async function streamChat({ message, conversationId, onEvent, signal }) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      message,
      ...(conversationId ? { conversation_id: conversationId } : {}),
    }),
    signal,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error?.message || `Streaming failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      const lines = block.split("\n");
      let eventType = "message";
      let dataStr = "";
      for (const line of lines) {
        if (line.startsWith("event:")) eventType = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        onEvent(eventType, JSON.parse(dataStr));
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}
