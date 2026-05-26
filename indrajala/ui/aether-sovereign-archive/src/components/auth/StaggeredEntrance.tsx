import React from "react";
import { motion, Variants } from "framer-motion";

interface StaggeredEntranceProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

const containerVariants: Variants = {
  hidden: {},
  visible: (delay: number) => ({
    transition: {
      staggerChildren: 0.08,
      delayChildren: delay,
    },
  }),
};

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 110,
      damping: 20,
    },
  },
};

export function StaggeredEntrance({ children, className = "", delay = 0.15 }: StaggeredEntranceProps) {
  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      custom={delay}
      className={`w-full flex flex-col items-center ${className}`}
    >
      {React.Children.map(children, (child) => {
        if (!child) return null;
        return (
          <motion.div variants={itemVariants} className="w-full flex justify-center">
            {child}
          </motion.div>
        );
      })}
    </motion.div>
  );
}
