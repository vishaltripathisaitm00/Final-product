'use client'

import { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { useInView } from 'react-intersection-observer'

interface PremiumPanelProps {
  title: string
  subtitle?: string
  children: ReactNode
  icon?: ReactNode
  delay?: number
  className?: string
  gradient?: boolean
}

export function PremiumPanel({
  title,
  subtitle,
  children,
  icon,
  delay = 0,
  className = '',
  gradient = false,
}: PremiumPanelProps) {
  const { ref, inView } = useInView({
    triggerOnce: true,
    threshold: 0.1,
  })

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 40 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 40 }}
      transition={{
        duration: 0.8,
        delay,
        ease: [0.23, 1, 0.320, 1],
      }}
      whileHover={{
        y: -8,
        transition: { duration: 0.3 },
      }}
      className={`group relative overflow-hidden rounded-3xl backdrop-blur-xl transition-all duration-500 ${className}`}
      style={{
        background: gradient
          ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.15) 0%, rgba(255, 255, 255, 0.08) 100%)'
          : 'rgba(255, 255, 255, 0.1)',
      }}
    >
      {/* Animated gradient border */}
      <div
        className="absolute inset-0 rounded-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
        style={{
          background: 'linear-gradient(90deg, transparent, rgba(0, 113, 227, 0.3), transparent)',
          animation: 'borderAnimation 3s ease-in-out infinite',
        }}
      />

      {/* Premium border */}
      <div className="absolute inset-0 rounded-3xl border border-white/10 dark:border-white/5 pointer-events-none" />

      {/* Glow effect on hover */}
      <div className="absolute -inset-1 rounded-3xl bg-gradient-to-r from-primary/20 to-accent/20 blur-xl opacity-0 group-hover:opacity-100 transition-all duration-500 -z-10" />

      {/* Content */}
      <div className="relative p-8 sm:p-10">
        {/* Header with icon */}
        <div className="flex items-start justify-between mb-8">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              {icon && (
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{
                    duration: 20,
                    repeat: Infinity,
                    ease: 'linear',
                  }}
                  className="text-primary dark:text-primary"
                >
                  {icon}
                </motion.div>
              )}
              <h3 className="text-2xl sm:text-3xl font-bold text-foreground">
                {title}
              </h3>
            </div>
            {subtitle && (
              <p className="text-sm sm:text-base text-muted-foreground">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Main content */}
        <div className="space-y-6">{children}</div>

        {/* Floating accent */}
        <motion.div
          animate={{
            y: [0, -10, 0],
          }}
          transition={{
            duration: 4,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: Math.random() * 2,
          }}
          className="absolute -bottom-20 -right-20 w-40 h-40 bg-gradient-to-r from-primary/10 to-accent/10 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500"
        />
      </div>
    </motion.div>
  )
}
