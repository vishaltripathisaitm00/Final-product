import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { cn } from '@/lib/utils'
import { CommandSuggestion } from '../../../../types'

interface CommandPaletteDropdownProps {
  show: boolean
  suggestions: CommandSuggestion[]
  activeSuggestion: number
  isDark: boolean
  onSelect: (suggestion: CommandSuggestion) => void
  paletteRef: React.RefObject<HTMLDivElement | null>
}

export function CommandPaletteDropdown({
  show,
  suggestions,
  activeSuggestion,
  isDark,
  onSelect,
  paletteRef
}: CommandPaletteDropdownProps) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          ref={paletteRef}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.15 }}
          className={cn(
            'absolute bottom-full left-0 right-0 mb-2 rounded-lg shadow-2xl border overflow-hidden',
            isDark
              ? 'bg-[#0A0A0B]/95 backdrop-blur-xl border-white/[0.08]'
              : 'bg-white/95 backdrop-blur-xl border-slate-200'
          )}
        >
          <div className='py-1'>
            {suggestions.map((suggestion, idx) => {
              return (
                <motion.button
                  key={idx}
                  onClick={() => onSelect(suggestion)}
                  whileHover={{ x: 2 }}
                  className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors',
                    activeSuggestion === idx
                      ? isDark
                        ? 'bg-violet-500/10 text-white'
                        : 'bg-violet-50 text-slate-900'
                      : isDark
                      ? 'text-white/80 hover:bg-white/[0.04]'
                      : 'text-slate-700 hover:bg-slate-50'
                  )}
                >
                  <span
                    className={cn(
                      'w-3.5 h-3.5 flex-shrink-0 flex items-center justify-center',
                      activeSuggestion === idx
                        ? 'text-violet-500'
                        : isDark
                        ? 'text-white/40'
                        : 'text-slate-400'
                    )}
                  >
                    {suggestion.icon}
                  </span>
                  <span className='text-xs font-medium'>{suggestion.label}</span>
                </motion.button>
              )
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
