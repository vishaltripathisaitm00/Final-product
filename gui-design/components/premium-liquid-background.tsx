'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

export function PremiumLiquidBackground() {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'))
    })
    observer.observe(document.documentElement, { attributes: true })
    return () => observer.disconnect()
  }, [])

  const lightOrbs = [
    {
      id: 1,
      size: 'w-96 h-96',
      color: 'rgba(0, 113, 227, 0.15)',
      top: '-100px',
      left: '-50px',
      duration: 28,
    },
    {
      id: 2,
      size: 'w-80 h-80',
      color: 'rgba(162, 132, 93, 0.1)',
      top: '50%',
      right: '-80px',
      duration: 35,
    },
    {
      id: 3,
      size: 'w-72 h-72',
      color: 'rgba(255, 149, 0, 0.12)',
      bottom: '-50px',
      left: '40%',
      duration: 32,
    },
    {
      id: 4,
      size: 'w-64 h-64',
      color: 'rgba(0, 113, 227, 0.08)',
      bottom: '20%',
      right: '10%',
      duration: 30,
    },
    {
      id: 5,
      size: 'w-96 h-96',
      color: 'rgba(162, 132, 93, 0.08)',
      top: '30%',
      right: '5%',
      duration: 38,
    },
  ]

  const darkOrbs = [
    {
      id: 1,
      size: 'w-96 h-96',
      color: 'rgba(0, 180, 255, 0.15)',
      top: '-100px',
      left: '-50px',
      duration: 28,
    },
    {
      id: 2,
      size: 'w-80 h-80',
      color: 'rgba(255, 0, 255, 0.1)',
      top: '50%',
      right: '-80px',
      duration: 35,
    },
    {
      id: 3,
      size: 'w-72 h-72',
      color: 'rgba(255, 184, 28, 0.12)',
      bottom: '-50px',
      left: '40%',
      duration: 32,
    },
    {
      id: 4,
      size: 'w-64 h-64',
      color: 'rgba(0, 180, 255, 0.08)',
      bottom: '20%',
      right: '10%',
      duration: 30,
    },
    {
      id: 5,
      size: 'w-96 h-96',
      color: 'rgba(255, 0, 255, 0.08)',
      top: '30%',
      right: '5%',
      duration: 38,
    },
  ]

  const orbs = isDark ? darkOrbs : lightOrbs

  return (
    <div
      className="fixed inset-0 overflow-hidden pointer-events-none"
      style={{
        background: isDark
          ? 'linear-gradient(135deg, #0a0a0a 0%, #1a1a1f 25%, #15151a 50%, #1f1a15 75%, #1a1a1f 100%)'
          : 'linear-gradient(135deg, #f9f9f9 0%, #fefffe 25%, #f5f9ff 50%, #fff5f9 75%, #fef9f9 100%)',
      }}
    >
      {/* Animated liquid orbs */}
      {orbs.map((orb, i) => (
        <motion.div
          key={orb.id}
          className={`absolute rounded-full blur-3xl opacity-60 ${orb.size}`}
          style={{
            backgroundColor: orb.color,
            ...(orb.top ? { top: orb.top } : {}),
            ...(orb.bottom ? { bottom: orb.bottom } : {}),
            ...(orb.left ? { left: orb.left } : {}),
            ...(orb.right ? { right: orb.right } : {}),
          }}
          animate={{
            y: [0, -100, -60, 0],
            x: [0, 80, -60, 0],
          }}
          transition={{
            duration: orb.duration,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: i * 0.3,
          }}
        />
      ))}

      {/* Premium gradient overlay with multiple layers */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-background/5 pointer-events-none" />
      <div className="absolute inset-0 bg-radial pointer-events-none opacity-20" />

      {/* Light rays effect (only in light mode) */}
      {!isDark && (
        <div className="absolute inset-0 pointer-events-none">
          <div
            className="absolute w-96 h-96 rounded-full opacity-10"
            style={{
              background: 'radial-gradient(circle, rgba(0, 113, 227, 0.5) 0%, transparent 70%)',
              top: '10%',
              left: '15%',
              filter: 'blur(60px)',
            }}
          />
          <div
            className="absolute w-80 h-80 rounded-full opacity-10"
            style={{
              background: 'radial-gradient(circle, rgba(255, 149, 0, 0.5) 0%, transparent 70%)',
              bottom: '15%',
              right: '10%',
              filter: 'blur(60px)',
            }}
          />
        </div>
      )}

      {/* Neon glow effect (only in dark mode) */}
      {isDark && (
        <div className="absolute inset-0 pointer-events-none">
          <div
            className="absolute w-96 h-96 rounded-full opacity-15"
            style={{
              background: 'radial-gradient(circle, rgba(0, 180, 255, 0.8) 0%, transparent 70%)',
              top: '5%',
              left: '10%',
              filter: 'blur(80px)',
            }}
          />
          <div
            className="absolute w-80 h-80 rounded-full opacity-12"
            style={{
              background: 'radial-gradient(circle, rgba(255, 0, 255, 0.6) 0%, transparent 70%)',
              bottom: '10%',
              right: '8%',
              filter: 'blur(80px)',
            }}
          />
        </div>
      )}
    </div>
  )
}
