import React from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { CommandSuggestion } from '../../../../types'

interface CommandSuggestionChipProps {
  suggestion: CommandSuggestion
  isDark: boolean
  onSelect: (suggestion: CommandSuggestion) => void
}

export function CommandSuggestionChip({
  suggestion,
  isDark,
  onSelect
}: CommandSuggestionChipProps) {
  return (
    <motion.button
      whileHover={{ scale: 1.02, y: -1 }}
      whileTap={{ scale: 0.98 }}
      onClick={() => onSelect(suggestion)}
      className={cn(
        'group relative flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium',
        'transition-all duration-200',
        isDark
          ? 'bg-white/[0.04] hover:bg-white/[0.08] text-white/90'
          : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
      )}
    >
      <span className='w-4 h-4 opacity-70 flex items-center justify-center'>
        {suggestion.icon}
      </span>
      <span>{suggestion.text}</span>
    </motion.button>
  )
}
