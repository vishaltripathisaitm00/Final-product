import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

interface ApprovalPanelProps {
  question: string;
  onSubmit: (decision: "approve" | "reject" | "edit" | string) => void;
  isSubmitting?: boolean;
  autoApproveSeconds?: number;
}

export function ApprovalPanel({
  question,
  onSubmit,
  isSubmitting = false,
  autoApproveSeconds,
}: ApprovalPanelProps) {
  const [editText, setEditText] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [countdown, setCountdown] = useState(autoApproveSeconds ?? 0);
  const [isFlashing, setIsFlashing] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const submitted = useRef(false);

  // Auto-approve countdown
  useEffect(() => {
    if (!autoApproveSeconds || isEditing || isSubmitting) return;
    setCountdown(autoApproveSeconds);
    intervalRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(intervalRef.current!);
          if (!submitted.current) {
            submitted.current = true;
            onSubmit("approve");
          }
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(intervalRef.current!);
  }, [autoApproveSeconds, isEditing, isSubmitting]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = (decision: "approve" | "reject" | string) => {
    clearInterval(intervalRef.current!);
    if (decision === "approve") {
      setIsFlashing(true);
      setTimeout(() => {
        submitted.current = true;
        onSubmit(decision);
      }, 500);
    } else {
      submitted.current = true;
      onSubmit(decision);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.98 }}
      style={{
        border: "1px solid var(--sov-amber-500)",
        borderLeft: "2px solid var(--sov-amber-500)",
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-4)",
        background: "var(--sov-d1)",
        boxShadow: "0 0 24px rgba(245,158,11,0.08)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Auto-approve progress bar */}
      {autoApproveSeconds && countdown > 0 && (
        <motion.div
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: autoApproveSeconds, ease: "linear" }}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 2,
            background: "var(--sov-amber-500)",
            transformOrigin: "left",
            opacity: 0.6,
          }}
        />
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--sov-space-3)", marginBottom: "var(--sov-space-3)" }}>
        <div
          style={{
            padding: 6,
            background: "rgba(245,158,11,0.1)",
            borderRadius: "var(--sov-radius)",
            color: "var(--sov-amber-500)",
            flexShrink: 0,
          }}
        >
          <I.shield width={16} height={16} />
        </div>
        <div>
          <div className="text-micro" style={{ color: "var(--sov-amber-500)", letterSpacing: "0.12em", marginBottom: 4 }}>
            APPROVAL GATE REQUIRED
            {autoApproveSeconds && countdown > 0 ? ` — AUTO IN ${countdown}s` : ""}
          </div>
          <p style={{ fontSize: 13, color: "var(--sov-text-primary)", lineHeight: 1.5, fontWeight: 500 }}>
            {question}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)" }}>
        <AnimatePresence mode="wait">
          {isEditing ? (
            <motion.div
              key="edit"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)" }}
            >
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                placeholder="Enter modifications or specific instructions..."
                disabled={isSubmitting || isFlashing}
                rows={3}
                style={{
                  background: "var(--sov-d0)",
                  border: "1px solid var(--sov-border-active)",
                  borderRadius: "var(--sov-radius)",
                  color: "var(--sov-text-primary)",
                  fontFamily: "var(--font-sovereign-mono)",
                  fontSize: 12,
                  padding: "var(--sov-space-2) var(--sov-space-3)",
                  resize: "vertical",
                  outline: "none",
                  width: "100%",
                }}
              />
              <div style={{ display: "flex", gap: "var(--sov-space-2)", justifyContent: "flex-end" }}>
                <button
                  onClick={() => setIsEditing(false)}
                  disabled={isSubmitting || isFlashing}
                  className="sov-btn-edit"
                  style={{ fontSize: 11 }}
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleSubmit(editText)}
                  disabled={!editText.trim() || isSubmitting || isFlashing}
                  className="sov-btn-approve"
                  style={{ fontSize: 11 }}
                >
                  Submit
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="btns"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ display: "flex", flexWrap: "wrap", gap: "var(--sov-space-2)" }}
            >
              <button
                className={`sov-btn-approve ${isFlashing ? "sov-success-flash" : ""}`}
                onClick={() => handleSubmit("approve")}
                disabled={isSubmitting || isFlashing}
                aria-label="Approve healing action"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                <I.check width={12} height={12} />
                Approve
              </button>
              <button
                className="sov-btn-edit"
                onClick={() => { setIsEditing(true); clearInterval(intervalRef.current!); }}
                disabled={isSubmitting || isFlashing}
                aria-label="Modify plan before approval"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                <I.copy width={12} height={12} />
                Modify
              </button>
              <button
                className="sov-btn-reject"
                onClick={() => handleSubmit("reject")}
                disabled={isSubmitting || isFlashing}
                aria-label="Reject healing action"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                <I.close width={12} height={12} />
                Reject
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
