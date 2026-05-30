'use client'

import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Activity,
  TrendingUp,
  FileText,
  Trello,
  CheckCircle2,
  Code,
  BarChart3,
  Zap,
  Settings,
  Command,
  Users,
} from 'lucide-react'

const menuItems = [
  { label: 'Command Center', icon: Command },
  { label: 'Control Center', icon: Zap },
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Nârada AI', icon: TrendingUp },
  { label: 'Live Activity', icon: Activity },
  { label: 'Insights', icon: BarChart3 },
]

const operationsItems = [
  { label: 'Cards', icon: FileText },
  { label: 'Kanban', icon: Trello },
  { label: 'Approvals', icon: CheckCircle2 },
  { label: 'Sandbox', icon: Code },
]

const infrastructureItems = [
  { label: 'Platforms', icon: Users },
  { label: 'Metrics Console', icon: BarChart3 },
]

interface SidebarProps {
  isOpen?: boolean
}

export function Sidebar({ isOpen = true }: SidebarProps) {
  const menuVariants = {
    hidden: { opacity: 0, x: -20 },
    visible: (i: number) => ({
      opacity: 1,
      x: 0,
      transition: { delay: i * 0.05 },
    }),
  }

  const renderMenuItems = (items: typeof menuItems, section: string) => (
    <div className="space-y-1">
      {items.map((item, i) => {
        const Icon = item.icon
        const isActive = item.label === 'Dashboard'
        return (
          <motion.button
            key={item.label}
            custom={i}
            variants={menuVariants}
            initial="hidden"
            animate="visible"
            whileHover={{ x: 4 }}
            whileTap={{ scale: 0.95 }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-300 ${
              isActive
                ? 'bg-gradient-to-r from-primary/30 to-accent/20 text-primary dark:text-primary border border-primary/40 dark:border-primary/50'
                : 'text-muted-foreground hover:text-foreground hover:bg-secondary/20 dark:hover:bg-secondary/30'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{item.label}</span>
            {isActive && (
              <motion.div
                layoutId="activeIndicator"
                className="ml-auto w-2 h-2 rounded-full bg-primary"
              />
            )}
          </motion.button>
        )
      })}
    </div>
  )

  return (
    <motion.div
      initial={{ x: -300 }}
      animate={{ x: 0 }}
      transition={{ duration: 0.5 }}
      className="w-56 bg-sidebar/30 dark:bg-sidebar/20 backdrop-blur-md border-r border-sidebar-border/50 dark:border-sidebar-border h-full flex flex-col overflow-y-auto fixed left-0 top-0 bottom-0"
    >
      {/* Header */}
      <div className="p-6 border-b border-sidebar-border/30 dark:border-sidebar-border/40">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="flex items-center gap-2"
        >
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center">
            <Zap className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <p className="font-bold text-foreground">INDRAJÂLA</p>
            <p className="text-xs text-muted-foreground">Control Panel</p>
          </div>
        </motion.div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-6 space-y-8">
        {/* Main Menu */}
        {renderMenuItems(menuItems, 'main')}

        {/* Operations Section */}
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-4 mb-3">
            Operations
          </p>
          {renderMenuItems(operationsItems, 'operations')}
        </div>

        {/* Infrastructure Section */}
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-4 mb-3">
            Infrastructure
          </p>
          {renderMenuItems(infrastructureItems, 'infrastructure')}
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-sidebar-border/30 dark:border-sidebar-border/40 flex items-center gap-3">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
          className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center flex-shrink-0"
        >
          <span className="text-xs font-bold text-primary-foreground">N</span>
        </motion.div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground truncate">Operator</p>
          <p className="text-xs text-muted-foreground truncate">operator@indrajala.dev</p>
        </div>
      </div>
    </motion.div>
  )
}
