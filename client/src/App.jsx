import React, { useCallback, useEffect, useState } from "react";
import { Menu, Sparkles, ShieldCheck } from "lucide-react";
import { api, hasToken, setToken, streamChat } from "./api.js";
import AuthScreen from "./components/AuthScreen.jsx";
import Sidebar from "./components/Sidebar.jsx";
import ChatPanel from "./components/ChatPanel.jsx";
import CartPanel from "./components/CartPanel.jsx";
import OrderTracker from "./components/OrderTracker.jsx";
import ProfileModal from "./components/ProfileModal.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [cart, setCart] = useState(null);
  const [preview, setPreview] = useState(null);
  const [orders, setOrders] = useState([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    const [convRes, cartRes, ordersRes] = await Promise.all([
      api.listConversations(),
      api.getCart(),
      api.listOrders(),
    ]);
    setConversations(convRes.conversations || []);
    setCart(cartRes);
    setOrders(ordersRes.orders || []);
  }, []);

  useEffect(() => {
    if (!hasToken()) {
      setBooting(false);
      return;
    }
    api
      .getMe()
      .then(async ({ user: u }) => {
        setUser(u);
        await loadWorkspace();
      })
      .catch(() => {
        setToken("");
      })
      .finally(() => setBooting(false));
  }, [loadWorkspace]);

  // Poll orders periodically when an active order is in progress
  useEffect(() => {
    if (!user) return;
    const hasActive = orders.some((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
    if (!hasActive) return;
    const id = setInterval(async () => {
      try {
        const res = await api.listOrders();
        setOrders(res.orders || []);
      } catch {
        // Ignore transient poll errors
      }
    }, 4000);
    return () => clearInterval(id);
  }, [user, orders]);

  const handleAuthenticated = async (u) => {
    setUser(u);
    await loadWorkspace();
  };

  const handleLogout = () => {
    setToken("");
    setUser(null);
    setConversations([]);
    setActiveConversationId(null);
    setMessages([]);
    setCart(null);
    setPreview(null);
    setOrders([]);
  };

  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setChatError("");
    setSidebarOpen(false);
  };

  const handleSelectConversation = async (id) => {
    try {
      const res = await api.getConversation(id);
      setActiveConversationId(id);
      setMessages(res.messages || []);
      setChatError("");
      setSidebarOpen(false);
    } catch (err) {
      setChatError(err.message);
    }
  };

  const handleDeleteConversation = async (id) => {
    await api.deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.conversationId !== id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setMessages([]);
    }
  };

  const handleSend = async (text) => {
    setChatError("");
    setIsStreaming(true);

    const userMsg = { role: "user", content: text };
    const assistantMsg = { role: "assistant", content: "", toolTraces: [] };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    let currentConvId = activeConversationId;

    try {
      await streamChat({
        message: text,
        conversationId: currentConvId,
        onEvent: (event, data) => {
          if (event === "message_start") {
            currentConvId = data.conversation_id;
            setActiveConversationId(data.conversation_id);
          } else if (event === "tool_start") {
            setMessages((prev) => {
              const next = [...prev];
              const last = { ...next[next.length - 1] };
              last.toolTraces = [
                ...(last.toolTraces || []),
                { tool: data.tool, status: "running", args: data.args, summary: "" },
              ];
              next[next.length - 1] = last;
              return next;
            });
          } else if (event === "tool_result") {
            setMessages((prev) => {
              const next = [...prev];
              const last = { ...next[next.length - 1] };
              const traces = [...(last.toolTraces || [])];
              const idx = traces.findIndex((t) => t.tool === data.tool && t.status === "running");
              const updated = {
                tool: data.tool,
                status: data.status,
                summary: data.summary,
                durationMs: data.duration_ms,
              };
              if (idx >= 0) traces[idx] = updated;
              else traces.push(updated);
              last.toolTraces = traces;
              next[next.length - 1] = last;
              return next;
            });
          } else if (event === "assistant_delta") {
            setMessages((prev) => {
              const next = [...prev];
              const last = { ...next[next.length - 1] };
              last.content = (last.content || "") + data.text;
              next[next.length - 1] = last;
              return next;
            });
          } else if (event === "cart_updated") {
            setCart(data);
            setPreview(null);
          } else if (event === "order_preview") {
            setPreview(data);
          } else if (event === "order_status") {
            api.listOrders().then((r) => setOrders(r.orders || [])).catch(() => {});
          } else if (event === "error") {
            setChatError(data.message || "Something went wrong");
          }
        },
      });

      const convRes = await api.listConversations();
      setConversations(convRes.conversations || []);
    } catch (err) {
      setChatError(err.message);
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === "assistant" && !last.content) {
          next[next.length - 1] = {
            ...last,
            content: "Sorry, I hit an error handling that request. Please try again.",
          };
        }
        return next;
      });
    } finally {
      setIsStreaming(false);
    }
  };

  const handleUpdateQty = async (dishId, qty) => {
    setBusy(true);
    try {
      const updated = await api.updateCartItem(dishId, qty);
      setCart(updated);
      setPreview(null);
    } catch (err) {
      setChatError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleClearCart = async () => {
    setBusy(true);
    try {
      const updated = await api.clearCart();
      setCart(updated);
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewOrder = async (highValueApproved = false) => {
    setBusy(true);
    setChatError("");
    try {
      const p = await api.previewOrder({ high_value_approved: highValueApproved });
      setPreview(p);
    } catch (err) {
      setChatError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOrder = async (confirmationId) => {
    setBusy(true);
    setChatError("");
    try {
      const idempKey = `ui_${confirmationId}`;
      const order = await api.placeOrder(confirmationId, idempKey);
      setPreview(null);
      setCart({ restaurantId: null, restaurantName: null, items: [], itemCount: 0, subtotal: 0, deliveryFee: 0, total: 0 });
      setOrders((prev) => [order, ...prev]);
    } catch (err) {
      setChatError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshOrders = async () => {
    const res = await api.listOrders();
    setOrders(res.orders || []);
  };

  const handleCancelOrder = async (orderId) => {
    try {
      await api.cancelOrder(orderId, "Cancelled from tracking panel");
      await handleRefreshOrders();
    } catch (err) {
      setChatError(err.message);
    }
  };

  const handleSaveProfile = async (updates) => {
    const { user: updated } = await api.updateProfile(updates);
    setUser(updated);
    const updatedCart = await api.getCart();
    setCart(updatedCart);
    setPreview(null);
  };

  if (booting) {
    return (
      <div className="boot-screen">
        <div className="brand-mark large">
          <Sparkles size={22} />
        </div>
        <span>Loading Twiggy Genie…</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="app-layout">
      <Sidebar
        user={user}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenProfile={() => setShowProfile(true)}
        onLogout={handleLogout}
        open={sidebarOpen}
      />

      <main className="main-area">
        <header className="topbar">
          <button type="button" className="icon-btn mobile-only" onClick={() => setSidebarOpen((o) => !o)}>
            <Menu size={20} />
          </button>
          <div className="topbar-title">
            <span className="topbar-name">Twiggy Genie</span>
            <span className="guardrail-badge">
              <ShieldCheck size={13} /> {user.diet}
              {user.allergens?.length > 0 ? ` · no ${user.allergens.join("/")}` : ""}
            </span>
          </div>
          <div className="topbar-right">
            <span className="city-pill">{user.city}</span>
          </div>
        </header>

        <div className="workspace-grid">
          <ChatPanel
            user={user}
            messages={messages}
            isStreaming={isStreaming}
            error={chatError}
            onSend={handleSend}
          />

          <aside className="right-rail">
            <CartPanel
              cart={cart}
              preview={preview}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onPreviewOrder={handlePreviewOrder}
              onConfirmOrder={handleConfirmOrder}
              busy={busy}
            />
            <OrderTracker
              orders={orders}
              onRefresh={handleRefreshOrders}
              onCancel={handleCancelOrder}
            />
          </aside>
        </div>
      </main>

      {showProfile && (
        <ProfileModal user={user} onSave={handleSaveProfile} onClose={() => setShowProfile(false)} />
      )}
    </div>
  );
}
