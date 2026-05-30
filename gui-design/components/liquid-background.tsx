'use client'

import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'

export function LiquidBackground() {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    // Check for dark mode
    const dark = document.documentElement.classList.contains('dark')
    setIsDark(dark)

    // Listen for changes
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'))
    })

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    return () => observer.disconnect()
  }, [])

  const lightOrbs = [
    { delay: 0, duration: 20, size: 300, top: '10%', left: '-10%', color: '#d4a5ff' },
    { delay: 2, duration: 25, size: 250, top: '60%', right: '-5%', color: '#ff9dc8' },
    { delay: 4, duration: 22, size: 280, bottom: '10%', left: '10%', color: '#a8d5ff' },
  ]

  const darkOrbs = [
    { delay: 0, duration: 20, size: 300, top: '10%', left: '-10%', color: '#00d9ff' },
    { delay: 2, duration: 25, size: 250, top: '60%', right: '-5%', color: '#ff00ff' },
    { delay: 4, duration: 22, size: 280, bottom: '10%', left: '10%', color: '#00ff88' },
  ]

  const orbs = isDark ? darkOrbs : lightOrbs

  return (
    <div 
      className="fixed inset-0 overflow-hidden pointer-events-none"
      style={{
        background: isDark
          ? 'linear-gradient(135deg, #0a0515 0%, #1a0a2e 25%, #0f1a3a 50%, #2a0a1a 75%, #1a0a2e 100%)'
          : 'linear-gradient(135deg, #f5f0ff 0%, #fffbf0 25%, #f0f8ff 50%, #fff5f7 75%, #f8f0ff 100%)',
      }}
    >
      {/* Animated liquid orbs */}
      {orbs.map((orb, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full blur-3xl opacity-40"
          style={{
            width: orb.size,
            height: orb.size,
            backgroundColor: orb.color,
            ...(orb.top ? { top: orb.top } : {}),
            ...(orb.bottom ? { bottom: orb.bottom } : {}),
            ...(orb.left ? { left: orb.left } : {}),
            ...(orb.right ? { right: orb.right } : {}),
          }}
          animate={{
            y: [0, 50, -50, 0],
            x: [0, 30, -30, 0],
          }}
          transition={{
            duration: orb.duration,
            repeat: Infinity,
            delay: orb.delay,
            ease: 'easeInOut',
          }}
        />
      ))}

      {/* Gradient overlay for cohesion */}
      <div className="absolute inset-0 bg-gradient-to-br from-transparent via-background/30 to-transparent pointer-events-none" />
    </div>
  )
}
