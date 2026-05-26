// AETHER v4 — OracleSidebar (Claude-style history pane).
//
// Left rail inside Oracle. New-chat button at top, search input,
// conversation list grouped by recency. Hover reveals rename/delete.
// Click switches the active conversation.

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { I } from "@/lib/icons";
import { useConversations, groupConversationsByRecency } from "@/lib/conversations";
import { springs } from "@/lib/springs";

export function OracleSidebar() {
  const conversations = useConversations((s) => s.conversations);
  const activeId      = useConversations((s) => s.activeId);
  const create        = useConversations((s) => s.create);
  const setActive     = useConversations((s) => s.setActive);
  const remove        = useConversations((s) => s.remove);
  const rename        = useConversations((s) => s.rename);
  const togglePin     = useConversations((s) => s.togglePin);

  const [filter, setFilter]    = useState("");
  const [editingId, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? conversations.filter((c) =>
          c.title.toLowerCase().includes(q)
          || c.messages.some((m) => m.text.toLowerCase().includes(q)))
      : conversations;
    return groupConversationsByRecency(filtered);
  }, [conversations, filter]);

  const beginRename = (id: string, current: string) => {
    setEditing(id);
    setEditValue(current);
  };
  const commitRename = (id: string) => {
    if (editValue.trim() && editValue.trim() !== "") rename(id, editValue);
    setEditing(null);
  };

  return (
    <aside className="oracle-sidebar glass-panel">
      <header className="oracle-sidebar-head">
        <motion.button
          className="oracle-new-chat"
          onClick={() => create()}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.96 }}
          transition={springs.snappy}
          aria-label="New chat"
        >
          <I.plus width={14} height={14} /> <span>New chat</span>
          <span className="kbd ml-auto">⌘N</span>
        </motion.button>
        <div className="oracle-sidebar-search">
          <I.search width={12} height={12} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search threads"
            aria-label="Search conversations"
          />
        </div>
      </header>

      <nav className="oracle-history" aria-label="Conversation history">
        {groups.length === 0 && (
          <div className="oracle-history-empty">
            <I.oracle width={20} height={20} />
            <div>
              <div className="text-eyebrow">No conversations yet</div>
              <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>Start one with the button above.</div>
            </div>
          </div>
        )}
        {groups.map((group) => (
          <section key={group.label} className="history-group">
            <div className="history-group-label">{group.label}</div>
            <ul>
              <AnimatePresence initial={false}>
                {group.items.map((c) => {
                  const active = c.id === activeId;
                  const editing = editingId === c.id;
                  const preview = (() => {
                    for (let i = c.messages.length - 1; i >= 0; i--) {
                      const m = c.messages[i]!;
                      if (m.role === "narada") return m.text;
                    }
                    return c.messages[c.messages.length - 1]?.text ?? "";
                  })();
                  return (
                    <motion.li
                      key={c.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -10, transition: { duration: 0.15 } }}
                      transition={springs.smooth}
                      className="history-item"
                      data-active={active}
                      onMouseLeave={() => {
                        if (confirmDeleteId === c.id) {
                          setConfirmDeleteId(null);
                        }
                      }}
                    >
                      <button
                        className="history-item-btn"
                        onClick={() => setActive(c.id)}
                        aria-current={active ? "true" : undefined}
                      >
                        {editing ? (
                          <input
                            autoFocus
                            className="history-item-rename"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => commitRename(c.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename(c.id);
                              if (e.key === "Escape") setEditing(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <span className="history-item-title">
                            {c.pinned && <I.bolt width={9} height={9} style={{ color: "var(--status-warning)" }} />}
                            {c.title}
                          </span>
                        )}
                        {!editing && preview && (
                          <span className="history-item-preview">{preview.slice(0, 64)}</span>
                        )}
                      </button>
                      {!editing && (
                        <div className="history-item-actions">
                          <button
                            className="history-item-action"
                            title={c.pinned ? "Unpin" : "Pin"}
                            onClick={(e) => { e.stopPropagation(); togglePin(c.id); }}
                          >
                            <I.bolt width={11} height={11} />
                          </button>
                          <button
                            className="history-item-action"
                            title="Rename"
                            onClick={(e) => { e.stopPropagation(); beginRename(c.id, c.title); }}
                          >
                            <I.copy width={11} height={11} />
                          </button>
                          <button
                            className="history-item-action danger"
                            title={confirmDeleteId === c.id ? "Click again to confirm deletion" : "Delete thread"}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirmDeleteId === c.id) {
                                remove(c.id);
                                setConfirmDeleteId(null);
                              } else {
                                setConfirmDeleteId(c.id);
                              }
                            }}
                            style={confirmDeleteId === c.id ? { width: "auto", padding: "0 6px", fontSize: "10px" } : {}}
                          >
                            {confirmDeleteId === c.id ? (
                              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                <I.check width={11} height={11} style={{ color: "var(--status-success)" }} />
                                <span>Confirm</span>
                              </span>
                            ) : (
                              <I.close width={11} height={11} />
                            )}
                          </button>
                        </div>
                      )}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </section>
        ))}
      </nav>

      <footer className="oracle-sidebar-foot">
        <span className="text-eyebrow">{conversations.length} thread{conversations.length === 1 ? "" : "s"}</span>
      </footer>
    </aside>
  );
}
