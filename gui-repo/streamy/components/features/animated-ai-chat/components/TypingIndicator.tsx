import React from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { BotAvatar } from './BotAvatar'

interface TypingIndicatorProps {
  isDark: boolean
}

export function TypingIndicator({ isDark }: TypingIndicatorProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className='flex items-start gap-3'
    >
      <BotAvatar isDark={isDark} />
      <div
        className={cn(
          'px-4 py-2.5 rounded-lg flex items-center gap-1',
          isDark ? 'bg-white/[0.03] text-white/70' : 'bg-slate-50 text-slate-600'
        )}
      >
        <span className='text-sm font-medium'>Thinking</span>
        <TypingDots />
      </div>
    </motion.div>
  )
}

function TypingDots() {
  return (
    <div className='flex gap-0.5 ml-1'>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className='w-1 h-1 rounded-full bg-current'
          animate={{
            opacity: [0.4, 1, 0.4],
            scale: [0.9, 1.1, 0.9]
          }}
          transition={{
            duration: 1.2,
            repeat: Infinity,
            delay: i * 0.15
          }}
        />
      ))}
    </div>
  )
}
