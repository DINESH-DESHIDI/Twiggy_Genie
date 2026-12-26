import React from "react";
import { Plus, MessageSquare, Trash2, Sparkles, LogOut, SlidersHorizontal, MapPin } from "lucide-react";

export default function Sidebar({
  user,
  conversations,
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onOpenProfile,
  onLogout,
  open,
}) {
  return (
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="sidebar-brand">
        <div className="brand-mark">
          <Sparkles size={18} />
        </div>
        <div>
          <div className="brand-title">Twiggy Genie</div>
          <div className="brand-sub">AI Food Assistant</div>
        </div>
      </div>

      <button type="button" className="btn-primary full new-chat-btn" onClick={onNewChat}>
        <Plus size={16} /> New conversation
      </button>

      <div className="sidebar-section-label">Recent chats</div>
      <div className="conversation-list">
        {conversations.length === 0 ? (
          <div className="sidebar-empty">No conversations yet. Start ordering!</div>
        ) : (
          conversations.map((c) => (
            <div
              key={c.conversationId}
              className={`conversation-item ${c.conversationId === activeConversationId ? "active" : ""}`}
              onClick={() => onSelectConversation(c.conversationId)}
            >
              <MessageSquare size={14} className="conv-icon" />
              <span className="conv-title">{c.title}</span>
              <button
                type="button"
                className="icon-btn subtle"
                title="Delete conversation"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteConversation(c.conversationId);
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <div className="profile-card" onClick={onOpenProfile}>
          <div className="profile-avatar">{(user?.name || "U")[0].toUpperCase()}</div>
          <div className="profile-info">
            <div className="profile-name">{user?.name}</div>
            <div className="profile-meta">
              <MapPin size={11} /> {user?.city} · {user?.diet} · ₹{user?.budget}
            </div>
            {user?.allergens?.length > 0 && (
              <div className="profile-allergens">No {user.allergens.join(", ")}</div>
            )}
          </div>
          <SlidersHorizontal size={14} className="profile-edit-icon" />
        </div>

        <button type="button" className="logout-btn" onClick={onLogout}>
          <LogOut size={14} /> Log out
        </button>
      </div>
    </aside>
  );
}
