// AETHER v4 — Reusable Framer Motion variants. Spec §2.2.
import type { Variants } from "framer-motion";
import { springs } from "./springs";

// PAGE — every route/space uses this on mount/exit
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 16, filter: "blur(4px)" },
  animate: {
    opacity: 1, y: 0, filter: "blur(0px)",
    transition: { ...springs.gentle, staggerChildren: 0.05, delayChildren: 0.02 },
  },
  exit: {
    opacity: 0, y: -8, filter: "blur(2px)",
    transition: { duration: 0.18, ease: [0.4, 0, 1, 1] as [number, number, number, number] },
  },
};

// CARD — KPI tiles, bento tiles, platform cards
export const cardVariants: Variants = {
  initial: { opacity: 0, y: 20, scale: 0.97 },
  animate: { opacity: 1, y: 0,  scale: 1, transition: springs.smooth },
  hover:   { y: -3, scale: 1.012, transition: springs.snappy },
  tap:     { scale: 0.98, transition: { duration: 0.10 } },
};

// LIST ITEM — incidents, activity feed, table rows
export const listItemVariants: Variants = {
  initial: { opacity: 0, x: -12 },
  animate: { opacity: 1, x: 0,   transition: springs.smooth },
  exit:    { opacity: 0, x: 12,  transition: { duration: 0.15 } },
};

// STAGGER CONTAINER — wraps lists
export const staggerContainer: Variants = {
  animate: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

// DRAWER — right slide-in
export const drawerVariants: Variants = {
  initial: { x: "100%", opacity: 0 },
  animate: { x: 0,      opacity: 1, transition: springs.smooth },
  exit:    { x: "100%", opacity: 0, transition: { ...springs.snappy, duration: 0.22 } },
};

// MODAL — center scale + fade
export const modalVariants: Variants = {
  initial: { opacity: 0, scale: 0.94, y: 16 },
  animate: { opacity: 1, scale: 1,    y: 0,  transition: springs.bouncy },
  exit:    { opacity: 0, scale: 0.97, y: 8,  transition: { duration: 0.18 } },
};

// TOOLTIP — fast pop
export const tooltipVariants: Variants = {
  initial: { opacity: 0, scale: 0.92, y: 4 },
  animate: { opacity: 1, scale: 1,    y: 0,  transition: springs.snappy },
  exit:    { opacity: 0, scale: 0.95,         transition: { duration: 0.10 } },
};

// SIDEBAR ITEM — nav rows
export const sidebarItemVariants: Variants = {
  initial: { opacity: 0, x: -8 },
  animate: { opacity: 1, x: 0, transition: springs.smooth },
};

// BENTO TILE — overview grid (stagger 60ms per tile)
export const bentoTileVariants: Variants = {
  initial: { opacity: 0, y: 24, scale: 0.96, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0,  scale: 1,    filter: "blur(0px)", transition: springs.smooth },
};
export const bentoContainerVariants: Variants = {
  animate: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
};

// CHAT BUBBLE
export const chatBubbleVariants: Variants = {
  initial: { opacity: 0, y: 8, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1, transition: springs.snappy },
};

// SHAKE — error / invalid input
export const shakeVariants: Variants = {
  initial: { x: 0 },
  animate: { x: [0, 4, -4, 2, -2, 0], transition: { duration: 0.30 } },
};

// CHEVRON ROTATE — accordions
export const chevronVariants: Variants = {
  closed: { rotate: 0,  transition: springs.snappy },
  open:   { rotate: 90, transition: springs.snappy },
};
