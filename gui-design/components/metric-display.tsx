'use client'

import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { TrendingUp, TrendingDown } from 'lucide-react'

interface MetricDisplayProps {
  label: string
  value: number | string
  unit?: string
  trend?: {
    value: number
    isPositive: boolean
  }
  delay?: number
}

export function MetricDisplay({
  label,
  value,
  unit,
  trend,
  delay = 0,
}: MetricDisplayProps) {
  const [displayValue, setDisplayValue] = useState(0)

  useEffect(() => {
    if (typeof value !== 'number') return

    const target = value
    const duration = 2000
    const start = Date.now()

    const animate = () => {
      const now = Date.now()
      const progress = Math.min((now - start) / duration, 1)
      setDisplayValue(Math.floor(target * progress))

      if (progress < 1) {
        requestAnimationFrame(animate)
      }
    }

    animate()
  }, [value])

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{
        duration: 0.6,
        delay,
        ease: [0.23, 1, 0.32, 1],
      }}
      className="relative"
    >
      <div className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
          {label}
        </p>
        <div className="flex items-baseline gap-2">
          <motion.span
            className="text-4xl sm:text-5xl font-bold text-foreground tabular-nums"
            animate={{ scale: [1, 1.05, 1] }}
            transition={{
              duration: 2.5,
              delay,
              repeat: Infinity,
              repeatDelay: 3,
            }}
          >
            {typeof value === 'number' ? displayValue.toLocaleString() : value}
          </motion.span>
          {unit && (
            <span className="text-lg sm:text-xl text-muted-foreground font-semibold">
              {unit}
            </span>
          )}
        </div>
        {trend && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: delay + 0.3, duration: 0.5 }}
            className={`flex items-center gap-1 text-sm font-semibold ${
              trend.isPositive ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {trend.isPositive ? (
              <TrendingUp className="w-4 h-4" />
            ) : (
              <TrendingDown className="w-4 h-4" />
            )}
            {trend.isPositive ? '+' : ''}
            {trend.value}%
          </motion.div>
        )}
      </div>
    </motion.div>
  )
}
