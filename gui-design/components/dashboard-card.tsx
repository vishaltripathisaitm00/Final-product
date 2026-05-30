'use client'

import { motion } from 'framer-motion'
import { ReactNode } from 'react'

interface DashboardCardProps {
  title: string
  subtitle?: string
  children?: ReactNode
  icon?: ReactNode
  delay?: number
}

export function DashboardCard({
  title,
  subtitle,
  children,
  icon,
  delay = 0,
}: DashboardCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
      whileHover={{ y: -5, scale: 1.02 }}
      className="group relative"
    >
      {/* Animated gradient border effect */}
      <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-transparent via-primary/20 to-transparent opacity-0 group-hover:opacity-100 blur transition-all duration-500" />

      {/* Main card */}
      <div className="relative backdrop-blur-md bg-card/60 dark:bg-card/40 border border-primary/20 dark:border-primary/30 rounded-2xl p-6 transition-all duration-300 hover:border-primary/40 dark:hover:border-primary/50">
        {/* Gradient top accent */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary/0 via-primary/50 to-accent/0 rounded-t-2xl" />

        {/* Content */}
        <div className="space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                {icon && (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
                  >
                    {icon}
                  </motion.div>
                )}
                <h3 className="text-lg font-semibold text-foreground">{title}</h3>
              </div>
              {subtitle && (
                <p className="text-sm text-muted-foreground">{subtitle}</p>
              )}
            </div>
          </div>

          {children && (
            <div className="text-foreground/90">{children}</div>
          )}
        </div>

        {/* Animated corner accent */}
        <motion.div
          className="absolute bottom-0 right-0 w-24 h-24 bg-gradient-to-br from-accent/0 to-accent/10 rounded-tl-full opacity-0 group-hover:opacity-100"
          animate={{ scale: [1, 1.2, 1] }}
          transition={{ duration: 4, repeat: Infinity }}
        />
      </div>
    </motion.div>
  )
}
