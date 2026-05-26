import { motion } from "framer-motion";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = "Something went wrong", message, onRetry }: ErrorStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="sov-error-state"
    >
      <span
        style={{
          fontSize: 16,
          color: "var(--sov-error)",
          flexShrink: 0,
          marginTop: 1,
        }}
        aria-hidden
      >
        ✕
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: "var(--sov-error)",
            fontFamily: "var(--font-sovereign-heading)",
            marginBottom: 2,
          }}
        >
          {title}
        </p>
        <p
          style={{
            fontSize: 11,
            color: "var(--sov-text-muted)",
            fontFamily: "var(--font-sovereign-mono)",
            lineHeight: 1.5,
          }}
        >
          {message}
        </p>
        {onRetry && (
          <button
            onClick={onRetry}
            style={{
              marginTop: "var(--sov-space-2)",
              padding: "4px 12px",
              borderRadius: "var(--sov-radius)",
              background: "transparent",
              border: "1px solid var(--sov-error)",
              color: "var(--sov-error)",
              cursor: "pointer",
              fontFamily: "var(--font-sovereign-mono)",
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              transition: "background 150ms",
            }}
            onMouseOver={(e) => (e.currentTarget.style.background = "rgba(248,113,113,0.12)")}
            onMouseOut={(e) => (e.currentTarget.style.background = "transparent")}
          >
            Retry
          </button>
        )}
      </div>
    </motion.div>
  );
}
