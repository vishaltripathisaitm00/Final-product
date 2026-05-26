/**
 * TypingIndicator — Animated typing dots for Oracle streaming.
 * Pattern: streamy/TypingIndicator.tsx.
 * Styled with HoloNova cyan glowing bouncing circles.
 */

import { motion } from "framer-motion";

export function TypingIndicator() {
  const dots = [0, 1, 2];

  return (
    <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgba(0,245,255,0.02)] border border-[rgba(0,245,255,0.1)] w-fit my-1">
      <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest mr-1">
        Narada Thinking
      </span>
      <div className="flex items-center gap-1">
        {dots.map((i) => (
          <motion.div
            key={i}
            className="w-1.5 h-1.5 rounded-full"
            style={{
              background: "var(--oracle-cyan, #00f5ff)",
              boxShadow: "0 0 6px var(--oracle-cyan)",
            }}
            animate={{
              y: [0, -5, 0],
            }}
            transition={{
              duration: 0.8,
              repeat: Infinity,
              delay: i * 0.15,
              ease: "easeInOut",
            }}
          />
        ))}
      </div>
    </div>
  );
}
