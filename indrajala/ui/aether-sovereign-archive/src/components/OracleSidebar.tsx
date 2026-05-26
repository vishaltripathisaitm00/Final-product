import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { I } from "@/lib/icons";
import { useConversations, groupConversationsByRecency } from "@/lib/conversations";

// Custom authentic Hamburger menu icon SVG
function HamburgerIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={18} height={18} {...props}>
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

// Custom clean thin Plus sign SVG
function PlusIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={18} height={18} {...props}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

// Custom clean chat bubble SVG
function ChatBubbleIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} {...props}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function OracleSidebar() {
  const conversations = useConversations((s) => s.conversations);
  const activeId      = useConversations((s) => s.activeId);
  const create        = useConversations((s) => s.create);
  const setActive     = useConversations((s) => s.setActive);
  const remove        = useConversations((s) => s.remove);
  const rename        = useConversations((s) => s.rename);

  const [filter, setFilter] = useState("");
  const [editingId, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Collapsing sidebar controls
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  const isExpanded = isHovered || isPinned;

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? conversations.filter((c) =>
          c.title.toLowerCase().includes(q) ||
          c.messages.some((m) => m.text.toLowerCase().includes(q))
        )
      : conversations;
    return groupConversationsByRecency(filtered);
  }, [conversations, filter]);

  const beginRename = (id: string, current: string) => {
    setEditing(id);
    setEditValue(current);
  };
  
  const commitRename = (id: string) => {
    if (editValue.trim()) rename(id, editValue.trim());
    setEditing(null);
  };

  return (
    <motion.aside
      className="oracle-sidebar h-full flex flex-col border-r transition-colors duration-200 overflow-hidden select-none"
      style={{
        width: isExpanded ? 280 : 68,
        borderColor: "var(--oracle-border)",
        backgroundColor: "var(--oracle-surface)",
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setConfirmDeleteId(null);
      }}
      aria-label="Oracle conversation history"
    >
      {/* ── Top Header Hamburger Row ── */}
      <div className="flex items-center h-14 px-4 flex-shrink-0">
        <button
          onClick={() => setIsPinned(!isPinned)}
          className="p-2 rounded-full hover:bg-[var(--oracle-surface-alt)] text-[var(--oracle-text)] transition-colors flex items-center justify-center"
          title={isPinned ? "Collapse panel" : "Expand panel"}
        >
          <HamburgerIcon className="opacity-80" />
        </button>
      </div>

      {/* ── New Chat Button Area ── */}
      <div className="px-3 py-1 flex-shrink-0 flex justify-center">
        {isExpanded ? (
          <button
            onClick={() => create()}
            className="flex items-center gap-3 w-full h-10 px-4 rounded-full transition-all text-xs font-semibold select-none shadow-sm text-[var(--oracle-text)] border border-[var(--oracle-border)]"
            style={{
              backgroundColor: "var(--oracle-new-chat-bg)",
            }}
            title="New Chat"
          >
            <PlusIcon className="text-[var(--oracle-text)] flex-shrink-0" />
            <span className="text-zinc-600 dark:text-zinc-300 font-medium text-[13px] tracking-wide select-none">
              New chat
            </span>
          </button>
        ) : (
          <button
            onClick={() => create()}
            className="w-10 h-10 rounded-full flex items-center justify-center transition-all text-[var(--oracle-text)] border border-[var(--oracle-border)]"
            style={{
              backgroundColor: "var(--oracle-new-chat-bg)",
            }}
            title="New Chat"
          >
            <PlusIcon className="text-[var(--oracle-text)]" />
          </button>
        )}
      </div>

      {/* ── Search Bar Area ── */}
      <div className="px-3 pt-3 pb-1 flex-shrink-0">
        <AnimatePresence>
          {isExpanded ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 36 }}
              exit={{ opacity: 0, height: 0 }}
              className="flex items-center gap-2 px-3 rounded-xl bg-[var(--oracle-surface-alt)] border border-[var(--oracle-border)] text-xs h-9 text-[var(--oracle-text-dim)]"
            >
              <I.search width={13} height={13} className="flex-shrink-0 opacity-70" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search history"
                className="bg-transparent border-none outline-none w-full text-[12px] text-[var(--oracle-text)] placeholder-zinc-500 font-sans"
              />
            </motion.div>
          ) : (
            <div className="flex justify-center">
              <button
                onClick={() => setIsHovered(true)}
                className="p-2 rounded-full hover:bg-[var(--oracle-surface-alt)] text-[var(--oracle-text-dim)] transition-colors"
                title="Search history"
              >
                <I.search width={14} height={14} />
              </button>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Recent Conversation History List ── */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden p-2 space-y-4 scrollbar-none mt-2">
        {groups.length === 0 && isExpanded && (
          <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
            <ChatBubbleIcon width={16} height={16} className="text-zinc-400 opacity-60" />
            <div className="text-[11px] font-medium text-[var(--oracle-text-dim)]">No history found</div>
          </div>
        )}

        {groups.map((group) => (
          <section key={group.label} className="space-y-1">
            {isExpanded && (
              <div className="px-3 text-[11px] font-semibold text-[var(--oracle-text-dim)] opacity-90 pt-1 pb-0.5 font-sans">
                {group.label}
              </div>
            )}

            <ul className="space-y-0.5">
              <AnimatePresence initial={false}>
                {group.items.map((c) => {
                  const active = c.id === activeId;
                  const editing = editingId === c.id;
                  
                  return (
                    <motion.li
                      key={c.id}
                      layout
                      className={`relative group rounded-full flex items-center h-9 cursor-pointer transition-all ${
                        active
                          ? "bg-[var(--oracle-surface-alt)] text-[var(--oracle-text)]"
                          : "bg-transparent text-[var(--oracle-text-dim)] hover:bg-[var(--oracle-surface-alt)]/80 hover:text-[var(--oracle-text)]"
                      }`}
                    >
                      <button
                        onClick={() => setActive(c.id)}
                        className="flex items-center gap-3 w-full h-full text-left px-3.5 outline-none truncate"
                      >
                        <div className="flex-shrink-0 w-3.5 h-3.5 flex items-center justify-center">
                          <ChatBubbleIcon
                            width={13}
                            height={13}
                            className={active ? "text-[var(--oracle-cyan)]" : "text-zinc-500"}
                          />
                        </div>

                        {isExpanded && (
                          <div className="flex-1 truncate text-[12px] leading-tight font-sans">
                            {editing ? (
                              <input
                                autoFocus
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onBlur={() => commitRename(c.id)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitRename(c.id);
                                  if (e.key === "Escape") setEditing(null);
                                }}
                                className="bg-[var(--oracle-surface)] border border-[var(--oracle-border)] rounded px-2 py-0.5 w-full text-[11px] outline-none text-[var(--oracle-text)]"
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              <span className={active ? "font-medium" : ""}>{c.title}</span>
                            )}
                          </div>
                        )}
                      </button>

                      {/* Action triggers */}
                      {isExpanded && !editing && (
                        <div className="absolute right-2.5 top-1.5 hidden group-hover:flex items-center gap-1 bg-[var(--oracle-surface-alt)] pl-2 rounded-full">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              beginRename(c.id, c.title);
                            }}
                            className="p-1 rounded-full hover:bg-[var(--oracle-surface)] text-[var(--oracle-text-dim)] hover:text-[var(--oracle-cyan)] transition-colors"
                            title="Rename"
                          >
                            <I.copy width={10} height={10} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirmDeleteId === c.id) {
                                remove(c.id);
                                setConfirmDeleteId(null);
                              } else {
                                setConfirmDeleteId(c.id);
                              }
                            }}
                            className="p-1 rounded-full hover:bg-[var(--oracle-surface)] text-[var(--oracle-text-dim)] hover:text-[var(--oracle-red)] transition-colors"
                            title={confirmDeleteId === c.id ? "Click to delete" : "Delete"}
                          >
                            {confirmDeleteId === c.id ? (
                              <I.check width={10} height={10} className="text-[var(--oracle-red)] font-bold animate-pulse" />
                            ) : (
                              <I.close width={10} height={10} />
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

      {/* Footer statistics */}
      {isExpanded && (
        <footer className="p-3 border-t border-[var(--oracle-border)] text-center text-[10px] font-sans font-medium text-[var(--oracle-text-dim)] uppercase opacity-80 flex-shrink-0">
          <span>{conversations.length} Thread{conversations.length === 1 ? "" : "s"}</span>
        </footer>
      )}
    </motion.aside>
  );
}
