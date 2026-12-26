import React, { useEffect, useRef, useState } from "react";
import { Send, CheckCircle2, XCircle, Loader2, Sparkles, ShieldAlert } from "lucide-react";

const SUGGESTED_PROMPTS = [
  "Order something spicy under ₹300 that arrives quickly",
  "Show me top-rated vegetarian biryani options",
  "I want a light Jain meal",
  "Show my cart",
];

function ToolTraceList({ traces }) {
  if (!traces || traces.length === 0) return null;
  return (
    <div className="tool-trace-list">
      {traces.map((t, i) => (
        <div key={`${t.tool}-${i}`} className={`tool-trace ${t.status}`}>
          {t.status === "running" && <Loader2 size={13} className="spin" />}
          {t.status === "success" && <CheckCircle2 size={13} />}
          {t.status === "error" && <XCircle size={13} />}
          <span className="tool-name">{t.tool}</span>
          {t.summary && <span className="tool-summary">{t.summary}</span>}
          {t.durationMs > 0 && <span className="tool-ms">{t.durationMs}ms</span>}
        </div>
      ))}
    </div>
  );
}

export default function ChatPanel({ user, messages, isStreaming, error, onSend }) {
  const [input, setInput] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    onSend(trimmed);
  };

  return (
    <section className="chat-panel">
      <div className="chat-scroll">
        {messages.length === 0 ? (
          <div className="welcome-view">
            <div className="welcome-badge">
              <Sparkles size={20} />
            </div>
            <h2>What are you craving today?</h2>
            <p>
              I search real menus across <strong>{user?.city}</strong>, strictly protect your{" "}
              <strong>{user?.diet}</strong> diet
              {user?.allergens?.length > 0 && (
                <>
                  {" "}
                  and <strong>{user.allergens.join(", ")}</strong> allergy
                </>
              )}
              , and preview every order before you confirm.
            </p>
            <div className="prompt-grid">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="prompt-card"
                  onClick={() => onSend(prompt)}
                  disabled={isStreaming}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="message-list">
            {messages.map((msg, idx) => (
              <div key={msg._id || idx} className={`message-row ${msg.role}`}>
                <div className={`message-bubble ${msg.role}`}>
                  {msg.role === "assistant" && msg.toolTraces?.length > 0 && (
                    <ToolTraceList traces={msg.toolTraces} />
                  )}
                  <div className="message-text">
                    {msg.content || (isStreaming && idx === messages.length - 1 ? "Thinking..." : "")}
                  </div>
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {error && (
        <div className="chat-error">
          <ShieldAlert size={15} /> {error}
        </div>
      )}

      <form className="chat-composer" onSubmit={handleSubmit}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask for spicy veg food under ₹300, swap a dish, or say 'place the order'..."
          disabled={isStreaming}
        />
        <button type="submit" className="btn-primary send-btn" disabled={isStreaming || !input.trim()}>
          {isStreaming ? <Loader2 size={17} className="spin" /> : <Send size={17} />}
        </button>
      </form>
    </section>
  );
}
