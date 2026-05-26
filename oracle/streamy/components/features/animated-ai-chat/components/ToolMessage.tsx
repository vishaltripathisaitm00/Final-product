import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MessageItem, ToolEvent } from '../../../../types'

interface ToolMessageProps {
  toolMessage: MessageItem
  openToolMessageId: string | null
  setOpenToolMessageId: (id: string | null) => void
  isDark: boolean
}

export function ToolMessage ({
  toolMessage,
  openToolMessageId,
  setOpenToolMessageId,
  isDark
}: ToolMessageProps) {
  const isOpen = openToolMessageId === toolMessage.id
  const tool = toolMessage.tool || {}

  return (
    <motion.div
      key={toolMessage.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className='w-full'
    >
      <motion.button
        onClick={() => setOpenToolMessageId(isOpen ? null : toolMessage.id)}
        className={cn(
          'w-full flex items-center gap-2 p-3 rounded-lg text-left transition-colors',
          'hover:bg-slate-100 dark:hover:bg-slate-800',
          isOpen ? 'bg-slate-100 dark:bg-slate-800' : 'bg-transparent'
        )}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
      >
        <motion.div
          animate={{ rotate: isOpen ? 90 : 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        >
          <ChevronRight className='w-4 h-4 text-slate-500' />
        </motion.div>
        <div className='flex-1 flex items-center gap-2'>
          <span className='text-sm font-medium text-slate-900 dark:text-slate-100'>
            {tool.name || tool.id || 'Tool'}
          </span>
          <span
            className={cn(
              'text-xs px-2 py-0.5 rounded-full',
              tool.status === 'completed'
                ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                : tool.status === 'running'
                ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
            )}
          >
            {tool.status}
          </span>
        </div>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className='mt-2 p-3 rounded-lg max-w-full bg-slate-100 dark:bg-slate-800'
          >
            {tool.events && tool.events.length > 0 && (
              <div className='mb-3'>
                <h4 className='text-xs font-medium text-slate-700 dark:text-slate-300 mb-2'>
                  Events
                </h4>
                <div className='text-xs text-slate-600 dark:text-slate-400 max-h-32 overflow-y-auto space-y-1'>
                  {tool.events.map((ev: ToolEvent, i: number) => (
                    <div key={i} className='font-mono break-words'>
                      {ev.kind === 'call'
                        ? `call: ${ev.content || ''}`
                        : `result: ${ev.content || ''}`}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tool.result && (
              <div>
                <details className='text-xs'>
                  <summary className='cursor-pointer font-medium text-slate-700 dark:text-slate-300 mb-2'>
                    Result
                  </summary>
                  <div className='max-w-full overflow-x-auto'>
                    <pre className='text-[11px] p-2 bg-slate-200 dark:bg-slate-700 rounded-md overflow-auto whitespace-pre-wrap break-words max-w-full'>
                      {JSON.stringify(tool.result, null, 2)}
                    </pre>
                  </div>
                </details>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
