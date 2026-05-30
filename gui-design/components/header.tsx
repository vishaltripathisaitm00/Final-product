'use client'

import { motion } from 'framer-motion'
import {
  Wifi,
  Volume2,
  Zap,
  Battery,
  Moon,
  Sun,
  Bell,
  Search,
} from 'lucide-react'
import { useEffect, useState } from 'react'

export function Header() {
  const [time, setTime] = useState('')
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    const updateTime = () => {
      const now = new Date()
      setTime(
        now.toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
      )
    }

    updateTime()
    const interval = setInterval(updateTime, 60000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'))
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
    return () => observer.disconnect()
  }, [])

  const toggleTheme = () => {
    document.documentElement.classList.toggle('dark')
  }

  const headerItems = [
    { icon: Wifi, label: 'API connected' },
    { icon: Zap, label: 'Auto' },
    { icon: Bell, label: 'Notifications' },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="fixed top-0 left-56 right-0 h-20 bg-card/40 dark:bg-card/30 backdrop-blur-xl border-b border-primary/20 dark:border-primary/30 z-40"
    >
      <div className="h-full px-8 flex items-center justify-between">
        {/* Left side - Search */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="flex-1 max-w-md"
        >
          <div className="relative">
            <input
              type="text"
              placeholder="Search or ask the swarm..."
              className="w-full px-4 py-2 rounded-lg bg-input/40 dark:bg-input/50 text-foreground placeholder:text-muted-foreground border border-primary/20 dark:border-primary/30 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
            />
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          </div>
        </motion.div>

        {/* Right side - Status indicators and controls */}
        <div className="flex items-center gap-6 ml-8">
          {/* Time */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-sm font-medium text-foreground/70"
          >
            {time}
          </motion.div>

          {/* Status indicators */}
          <div className="flex items-center gap-3">
            {headerItems.map((item, i) => {
              const Icon = item.icon
              return (
                <motion.button
                  key={item.label}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.2 + i * 0.1 }}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                  className="p-2 rounded-lg hover:bg-primary/10 dark:hover:bg-primary/20 transition-all"
                  title={item.label}
                >
                  <Icon className="w-4 h-4 text-primary" />
                </motion.button>
              )
            })}
          </div>

          {/* System icons */}
          <div className="flex items-center gap-2 pl-6 border-l border-primary/20">
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
              className="p-2 rounded-lg hover:bg-primary/10 dark:hover:bg-primary/20 transition-all"
            >
              <Volume2 className="w-4 h-4 text-foreground/70" />
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
              className="p-2 rounded-lg hover:bg-primary/10 dark:hover:bg-primary/20 transition-all"
            >
              <Zap className="w-4 h-4 text-foreground/70" />
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
              className="p-2 rounded-lg hover:bg-primary/10 dark:hover:bg-primary/20 transition-all"
            >
              <Battery className="w-4 h-4 text-foreground/70" />
            </motion.button>
            <button
              onClick={toggleTheme}
              className="ml-2 p-2 rounded-lg hover:bg-primary/10 dark:hover:bg-primary/20 transition-all"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-foreground/70" />
              ) : (
                <Moon className="w-4 h-4 text-foreground/70" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Animated top accent line */}
      <motion.div
        className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent"
        animate={{ opacity: [0.5, 1, 0.5] }}
        transition={{ duration: 3, repeat: Infinity }}
      />
    </motion.div>
  )
}
