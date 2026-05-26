import { motion } from "framer-motion";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="sov-empty-state"
    >
      {icon && (
        <span className="sov-empty-icon" aria-hidden>
          {icon}
        </span>
      )}
      <p className="sov-empty-title">{title}</p>
      {description && <p className="sov-empty-desc">{description}</p>}
      {action && (
        <button
          onClick={action.onClick}
          style={{
            marginTop: "var(--sov-space-2)",
            padding: "6px 16px",
            borderRadius: "var(--sov-radius)",
            background: "var(--sov-cyan-500)",
            color: "var(--sov-text-inverse)",
            border: "none",
            cursor: "pointer",
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            transition: "background 150ms",
          }}
          onMouseOver={(e) => (e.currentTarget.style.background = "var(--sov-cyan-400)")}
          onMouseOut={(e) => (e.currentTarget.style.background = "var(--sov-cyan-500)")}
        >
          {action.label}
        </button>
      )}
    </motion.div>
  );
}
