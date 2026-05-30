'use client'

import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Zap,
  TrendingUp,
  Settings,
  LogOut,
  ChevronRight,
} from 'lucide-react'
import { useState } from 'react'

const menuItems = [
  {
    label: 'Dashboard',
    icon: LayoutDashboard,
    href: '#',
  },
  {
    label: 'Activity',
    icon: Zap,
    href: '#',
  },
  {
    label: 'Analytics',
    icon: TrendingUp,
    href: '#',
  },
]

const bottomItems = [
  {
    label: 'Settings',
    icon: Settings,
    href: '#',
  },
  {
    label: 'Logout',
    icon: LogOut,
    href: '#',
  },
]

export function PremiumSidebar() {
  const [activeItem, setActiveItem] = useState(0)
  const [hoveredItem, setHoveredItem] = useState<number | null>(null)

  return (
    <motion.aside
      initial={{ opacity: 0, x: -100 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
      className="fixed left-0 top-0 bottom-0 w-72 backdrop-blur-2xl border-r border-white/10 dark:border-white/5 pt-32 px-6 py-8 flex flex-col"
      style={{
        background: 'rgba(255, 255, 255, 0.5) dark:rgba(42, 42, 46, 0.3)',
      }}
    >
      {/* Main menu */}
      <nav className="flex-1 space-y-2">
        {menuItems.map((item, index) => (
          <motion.button
            key={item.label}
            onClick={() => setActiveItem(index)}
            onMouseEnter={() => setHoveredItem(index)}
            onMouseLeave={() => setHoveredItem(null)}
            className="w-full relative group"
            whileHover={{ x: 4 }}
            whileTap={{ scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 400 }}
          >
            {/* Active indicator */}
            {activeItem === index && (
              <motion.div
                layoutId="activeIndicator"
                className="absolute inset-0 bg-gradient-to-r from-primary/20 to-accent/20 rounded-xl"
                transition={{ type: 'spring', stiffness: 300 }}
              />
            )}

            {/* Hover glow */}
            {hoveredItem === index && (
              <motion.div
                className="absolute inset-0 bg-gradient-to-r from-primary/10 to-accent/10 rounded-xl blur"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            )}

            {/* Border */}
            <div
              className={`absolute inset-0 rounded-xl border transition-all ${
                activeItem === index
                  ? 'border-primary/50'
                  : 'border-transparent group-hover:border-primary/30'
              }`}
            />

            {/* Content */}
            <div className="relative flex items-center gap-3 px-4 py-3 z-10">
              <motion.div
                animate={activeItem === index ? { rotate: 360 } : { rotate: 0 }}
                transition={{
                  duration: activeItem === index ? 2 : 0.3,
                  repeat: activeItem === index ? Infinity : 0,
                }}
              >
                <item.icon
                  className={`w-5 h-5 transition-colors ${
                    activeItem === index ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
                  }`}
                />
              </motion.div>
              <span className="text-sm font-medium text-foreground">{item.label}</span>
              {activeItem === index && (
                <motion.div
                  layoutId="chevron"
                  className="ml-auto"
                >
                  <ChevronRight className="w-4 h-4 text-primary" />
                </motion.div>
              )}
            </div>
          </motion.button>
        ))}
      </nav>

      {/* Bottom menu */}
      <div className="space-y-2 pt-6 border-t border-white/10 dark:border-white/5">
        {bottomItems.map((item) => (
          <motion.button
            key={item.label}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all"
            whileHover={{ x: 4 }}
            whileTap={{ scale: 0.98 }}
          >
            <item.icon className="w-5 h-5" />
            <span className="text-sm font-medium">{item.label}</span>
          </motion.button>
        ))}
      </div>

      {/* User profile card */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.6 }}
        className="mt-6 p-4 rounded-xl bg-gradient-to-r from-primary/10 to-accent/10 border border-primary/20"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-accent" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">You</p>
            <p className="text-xs text-muted-foreground truncate">premium@swift.com</p>
          </div>
        </div>
      </motion.div>
    </motion.aside>
  )
}
