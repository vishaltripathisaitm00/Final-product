import React from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { MessageItem } from '../../../../types'
import { BotAvatar } from './BotAvatar'
import { UserAvatar } from './UserAvatar'

interface MessageBubbleProps {
  message: MessageItem
  isDark: boolean
}

export function MessageBubble({ message, isDark }: MessageBubbleProps) {
  return (
    <motion.div
      key={message.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn(
        'flex items-start gap-3',
        message.sender === 'user' ? 'justify-end' : 'justify-start'
      )}
    >
      {message.sender !== 'user' && (
        <div className='flex-shrink-0 w-8 h-8 rounded-full bg-white/[0.03] flex items-center justify-center overflow-hidden'>
          {message.sender === 'bot' ? (
            <BotAvatar isDark={isDark} />
          ) : (
            <span className='text-xs font-medium text-white/80'>
              {message.sender === 'system' ? 'S' : 'T'}
            </span>
          )}
        </div>
      )}
      <div
        className={cn(
          'max-w-[80%] px-3 py-2 rounded-lg text-sm',
          message.sender === 'user'
            ? isDark
              ? 'bg-white text-[#0A0A0B]'
              : 'bg-slate-900 text-white'
            : isDark
            ? 'bg-white/[0.03] text-white/90'
            : 'bg-slate-50 text-slate-900'
        )}
      >
        <div className='whitespace-pre-wrap break-words'>{message.content}</div>
      </div>
      {message.sender === 'user' && <UserAvatar isDark={isDark} />}
    </motion.div>
  )
}
