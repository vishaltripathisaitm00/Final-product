"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  MessageSquare,
  Layers,
  Bot,
  Bell,
} from "lucide-react";
import { useSystemHealth } from "@/stores/systemHealth";

interface Tab {
  href: string;
  label: string;
  icon: React.ElementType;
  badgeKey?: "criticalCount";
}

const TABS: Tab[] = [
  { href: "/dashboard",      label: "Dashboard",  icon: LayoutDashboard },
  { href: "/narada",         label: "Nārada",     icon: MessageSquare },
  { href: "/cards",          label: "Incidents",  icon: Layers, badgeKey: "criticalCount" },
  { href: "/agents",         label: "Agents",     icon: Bot },
  { href: "/notifications",  label: "Alerts",     icon: Bell },
];

/**
 * Mobile bottom navigation bar — visible on screens 600–899px (tablet portrait to small laptop).
 * Hidden on desktop (900px+) where the sidebar takes over.
 */
export function BottomTabBar() {
  const pathname = usePathname();
  const health   = useSystemHealth();

  const getBadge = (key?: Tab["badgeKey"]): number => {
    if (!key) return 0;
    const v = health[key as keyof typeof health];
    return typeof v === "number" ? v : 0;
  };

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-[var(--sov-z-overlay)] border-t bg-background/90 backdrop-blur-xl safe-area-inset-bottom
                 flex items-center justify-around px-1 pb-safe
                 sm:flex lg:hidden"
      aria-label="Mobile navigation"
      role="navigation"
    >
      {TABS.map((tab) => {
        const Icon    = tab.icon;
        const isActive = pathname.startsWith(tab.href);
        const badge   = getBadge(tab.badgeKey);

        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-label={tab.label + (badge > 0 ? `, ${badge} unread` : "")}
            aria-current={isActive ? "page" : undefined}
            className="relative flex flex-col items-center gap-0.5 py-2.5 px-3 min-w-0 flex-1 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="relative">
              <Icon
                className="size-5 transition-colors"
                style={{ color: isActive ? "var(--primary)" : "var(--muted-foreground)" }}
                aria-hidden
              />
              <AnimatePresence>
                {badge > 0 && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] rounded-full bg-destructive text-destructive-foreground text-[8px] font-bold flex items-center justify-center px-0.5 leading-none"
                    aria-hidden
                  >
                    {badge > 99 ? "99+" : badge}
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            <span
              className="text-[9px] font-medium tracking-tight transition-colors truncate w-full text-center"
              style={{ color: isActive ? "var(--primary)" : "var(--muted-foreground)" }}
            >
              {tab.label}
            </span>
            {isActive && (
              <motion.span
                layoutId="bottom-tab-indicator"
                className="absolute top-0 left-2 right-2 h-0.5 rounded-b-full"
                style={{ background: "var(--primary)" }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
