import React from 'react'
import { motion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

interface WelcomeScreenProps {
  isDark: boolean
}

export function WelcomeScreen({ isDark }: WelcomeScreenProps) {
  return (
    <motion.div
      key='welcome-screen'
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className='flex flex-col items-center justify-center py-16 px-6'
    >
      <motion.div
        className={cn(
          'mb-4 p-4 rounded-2xl',
          isDark ? 'bg-white/[0.04]' : 'bg-slate-100'
        )}
        animate={{ rotate: [0, 5, -5, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Sparkles
          className={cn(
            'w-10 h-10',
            isDark ? 'text-violet-400' : 'text-violet-600'
          )}
        />
      </motion.div>
      <h2
        className={cn(
          'text-2xl font-bold mb-2',
          isDark ? 'text-white/95' : 'text-slate-900'
        )}
      >
        How can I help you today?
      </h2>
      <p
        className={cn(
          'text-sm',
          isDark ? 'text-white/50' : 'text-slate-500'
        )}
      >
        Start typing or choose a suggestion below.
      </p>
    </motion.div>
  )
}
