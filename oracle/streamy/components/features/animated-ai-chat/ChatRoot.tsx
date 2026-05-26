'use client'

import React, { useRef, useState, useEffect } from 'react'
import { useTheme } from 'next-themes'
import { motion, AnimatePresence } from 'framer-motion'
import Image from 'next/image'
import { Scrollbars } from 'react-custom-scrollbars-2'
import { Paperclip, Command, SendIcon, LoaderIcon, XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

// Import types
import { MessageItem, CommandSuggestion } from '../../../types'

// Import constants
import { COMMAND_SUGGESTIONS, getThemeColors } from '../../../constants/index'

// Import hooks
import { useAutoResizeTextarea } from '../../../hooks/useAutoResizeTextarea'
import { useMouseTracking } from '../../../hooks/useMouseTracking'
import { useCommandPalette } from '../../../hooks/useCommandPalette'
import { useChatStream } from '../../../hooks/useChatStream'

// Import components
import { Textarea } from './components/Textarea'
import { BotAvatar } from './components/BotAvatar'
import { UserAvatar } from './components/UserAvatar'
import { MessageBubble } from './components/MessageBubble'
import { ToolMessage } from './components/ToolMessage'
import { TypingIndicator } from './components/TypingIndicator'
import { WelcomeScreen } from './components/WelcomeScreen'
import { CommandPaletteDropdown } from './components/CommandPaletteDropdown'
import { CommandSuggestionChip } from './components/CommandSuggestionChip'

export default function ChatRoot () {
  const { theme } = useTheme()
  const [mounted, setMounted] = useState(false)
  const isDark = theme !== 'light'
  const themeColors = getThemeColors(isDark)
  const { cardBg, cardBorder, cardText } = themeColors

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // State
  const [value, setValue] = useState('')
  const [attachments, setAttachments] = useState<string[]>([])
  const [hasSubmitted, setHasSubmitted] = useState(false)
  const [openToolMessageId, setOpenToolMessageId] = useState<string | null>(
    null
  )
  const [inputFocused, setInputFocused] = useState(false)

  // Custom hooks
  const { textareaRef, adjustHeight } = useAutoResizeTextarea({
    minHeight: 60,
    maxHeight: 200
  })
  const mousePosition = useMouseTracking()
  const {
    showCommandPalette,
    setShowCommandPalette,
    activeSuggestion,
    commandPaletteRef,
    handleKeyDown: handleCommandKeyDown,
    selectSuggestion
  } = useCommandPalette({
    value,
    commandSuggestions: COMMAND_SUGGESTIONS,
    onSelect: (index: number) => {
      setValue(COMMAND_SUGGESTIONS[index].text)
      textareaRef.current?.focus()
    }
  })

  const { messages, isTyping, streamChat } = useChatStream()

  // Handle client-side mounting to prevent hydration errors
  useEffect(() => {
    setMounted(true)
  }, [])

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isTyping])

  // Adjust height when value changes
  useEffect(() => {
    adjustHeight()
  }, [value, adjustHeight])

  const handleSendMessage = async () => {
    const trimmedValue = value.trim()
    if (!trimmedValue || isTyping) return

    if (!hasSubmitted) {
      setHasSubmitted(true)
    }

    setValue('')
    await streamChat(trimmedValue)
  }

  const handleAttachFile = () => {
    const fileName = `file-${Date.now()}.txt`
    setAttachments([...attachments, fileName])
  }

  const removeAttachment = (index: number) => {
    setAttachments(attachments.filter((_, i) => i !== index))
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Handle command palette navigation
    handleCommandKeyDown(e)

    // Handle message sending
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (!showCommandPalette) {
        handleSendMessage()
      }
    }
  }

  const selectCommandSuggestion = (suggestion: CommandSuggestion) => {
    const index = COMMAND_SUGGESTIONS.findIndex(
      (s: CommandSuggestion) => s.text === suggestion.text
    )
    if (index >= 0) {
      selectSuggestion(index)
    }
  }

  // Render grouped messages (group consecutive tool messages)
  const renderMessages = () => {
    const elements: React.ReactElement[] = []
    let i = 0

    while (i < messages.length) {
      const m = messages[i]

      // Group consecutive tool messages
      if (m.sender === 'tool') {
        const toolGroup: MessageItem[] = []
        while (i < messages.length && messages[i].sender === 'tool') {
          toolGroup.push(messages[i])
          i++
        }

        // Render tool group with bot logo only on first tool
        elements.push(
          <motion.div
            key={`tool-group-${toolGroup[0].id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className='flex items-start gap-3 max-w-full'
          >
            <BotAvatar isDark={isDark} />
            <div className='flex-1 min-w-0 space-y-2'>
              {toolGroup.map(toolMsg => (
                <ToolMessage
                  key={toolMsg.id}
                  toolMessage={toolMsg}
                  openToolMessageId={openToolMessageId}
                  setOpenToolMessageId={setOpenToolMessageId}
                  isDark={isDark}
                />
              ))}
            </div>
          </motion.div>
        )
      } else if (m.sender !== 'bot' || m.content.trim() !== '') {
        // Regular message rendering (skip empty bot messages)
        elements.push(<MessageBubble key={m.id} message={m} isDark={isDark} />)
        i++
      } else {
        // Skip empty bot messages
        i++
      }
    }

    return elements
  }

  // Prevent hydration mismatch by not rendering theme-dependent content until mounted
  if (!mounted) {
    return (
      <div className='relative h-full w-full flex items-center justify-center overflow-hidden overflow-x-hidden'>
        <div className='relative w-full max-w-4xl h-full flex flex-col px-4 py-6' />
      </div>
    )
  }

  return (
    <div className='relative h-full w-full flex items-center justify-center overflow-hidden overflow-x-hidden'>
      <div className='relative w-full max-w-4xl h-full flex flex-col px-4 py-6'>
        {/* Messages Section */}
        {hasSubmitted && (
          <div className='flex-1 mb-6 overflow-hidden overflow-x-hidden'>
            <Scrollbars
              autoHide
              autoHideTimeout={1000}
              autoHideDuration={200}
              renderThumbHorizontal={() => <div style={{ display: 'none' }} />}
              renderTrackHorizontal={() => <div style={{ display: 'none' }} />}
              renderThumbVertical={({ style, ...props }) => (
                <div
                  {...props}
                  style={{
                    ...style,
                    backgroundColor: isDark
                      ? 'rgba(255, 255, 255, 0.2)'
                      : 'rgba(0, 0, 0, 0.2)',
                    borderRadius: '4px',
                    width: '6px'
                  }}
                />
              )}
              renderTrackVertical={({ style, ...props }) => (
                <div
                  {...props}
                  style={{
                    ...style,
                    backgroundColor: 'transparent',
                    right: '2px',
                    bottom: '2px',
                    top: '2px',
                    borderRadius: '4px',
                    width: '6px'
                  }}
                />
              )}
            >
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
              >
                <div
                  className={cn(
                    'p-4 rounded-xl border shadow-sm',
                    cardBg,
                    cardBorder
                  )}
                >
                  <div className='space-y-3'>
                    {messages.length === 0 ? (
                      <div
                        className={cn(
                          'text-sm text-center py-6',
                          isDark ? 'text-white/40' : 'text-slate-500'
                        )}
                      >
                        No messages yet. Ask something above to start the
                        conversation.
                      </div>
                    ) : (
                      renderMessages()
                    )}

                    {isTyping && <TypingIndicator isDark={isDark} />}

                    {/* Scroll anchor */}
                    <div ref={messagesEndRef} />
                  </div>
                </div>
              </motion.div>
            </Scrollbars>
          </div>
        )}

        {/* Input Section */}
        <motion.div
          className='relative z-10 flex-shrink-0'
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          <AnimatePresence>
            {!hasSubmitted && <WelcomeScreen isDark={isDark} />}
          </AnimatePresence>

          <motion.div
            className={cn(
              `relative backdrop-blur-2xl ${cardBg} rounded-2xl border ${cardBorder} shadow-2xl w-full`
            )}
            initial={{ scale: 0.98 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            <CommandPaletteDropdown
              show={showCommandPalette}
              suggestions={COMMAND_SUGGESTIONS}
              activeSuggestion={activeSuggestion}
              isDark={isDark}
              onSelect={selectCommandSuggestion}
              paletteRef={commandPaletteRef}
            />

            <div className='p-4'>
              <Textarea
                ref={textareaRef}
                value={value}
                onChange={e => {
                  setValue(e.target.value)
                  adjustHeight()
                }}
                onKeyDown={handleKeyDown}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder='Ask Streamy a question...'
                containerClassName='w-full'
                className={cn(
                  'w-full px-4 py-3',
                  'resize-none',
                  'bg-transparent',
                  'border-none',
                  `${cardText} text-sm`,
                  'focus:outline-none',
                  isDark
                    ? 'placeholder:text-white/20'
                    : 'placeholder:text-slate-400',
                  'min-h-[60px]'
                )}
                showRing={false}
              />
            </div>

            <AnimatePresence>
              {attachments.length > 0 && (
                <motion.div
                  className='px-4 pb-3 flex gap-2 flex-wrap'
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  {attachments.map((file, index) => (
                    <motion.div
                      key={index}
                      className={cn(
                        'flex items-center gap-2 text-xs py-1.5 px-3 rounded-lg',
                        isDark
                          ? 'bg-white/[0.03] text-white/70'
                          : 'bg-slate-50 text-slate-700'
                      )}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                    >
                      <span>{file}</span>
                      <button
                        aria-label='Remove attachment'
                        onClick={() => removeAttachment(index)}
                        className={cn(
                          'transition-colors',
                          isDark
                            ? 'text-white/40 hover:text-white'
                            : 'text-slate-500 hover:text-slate-900'
                        )}
                      >
                        <XIcon className='w-3 h-3' />
                      </button>
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            <div
              className={cn(
                'p-4 border-t flex items-center justify-between gap-4',
                isDark ? 'border-white/[0.05]' : 'border-slate-200'
              )}
            >
              <div className='flex items-center gap-3'>
                <motion.button
                  aria-label='Attach file'
                  type='button'
                  onClick={handleAttachFile}
                  whileTap={{ scale: 0.94 }}
                  className={cn(
                    'p-2 rounded-lg transition-colors relative group',
                    isDark
                      ? 'text-white/40 hover:text-white/90'
                      : 'text-slate-700 hover:text-slate-900'
                  )}
                >
                  <Paperclip className='w-4 h-4' />
                </motion.button>
                <motion.button
                  aria-label='Toggle commands'
                  type='button'
                  data-command-button
                  onClick={e => {
                    e.stopPropagation()
                    setShowCommandPalette(prev => !prev)
                  }}
                  whileTap={{ scale: 0.94 }}
                  className={cn(
                    'p-2 rounded-lg transition-colors relative group',
                    isDark
                      ? 'text-white/40 hover:text-white/90'
                      : 'text-slate-700 hover:text-slate-900',
                    showCommandPalette &&
                      (isDark
                        ? 'bg-white/10 text-white/90'
                        : 'bg-slate-100 text-slate-900')
                  )}
                >
                  <Command className='w-4 h-4' />
                </motion.button>
              </div>

              <motion.button
                type='button'
                onClick={handleSendMessage}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                disabled={isTyping || !value.trim()}
                className={cn(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  'flex items-center gap-2',
                  value.trim()
                    ? isDark
                      ? 'bg-white text-[#0A0A0B] shadow-lg shadow-white/10'
                      : 'bg-slate-900 text-white shadow-lg shadow-slate-800/10'
                    : isDark
                    ? 'bg-white/[0.05] text-white/40'
                    : 'bg-slate-100 text-slate-500'
                )}
              >
                {isTyping ? (
                  <LoaderIcon className='w-4 h-4 animate-[spin_2s_linear_infinite]' />
                ) : (
                  <SendIcon className='w-4 h-4' />
                )}
                <span>Send</span>
              </motion.button>
            </div>
          </motion.div>

          <AnimatePresence>
            {!hasSubmitted && (
              <motion.div
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
                className='flex flex-wrap items-center justify-center gap-2 mt-6'
              >
                {COMMAND_SUGGESTIONS.map(
                  (suggestion: CommandSuggestion, index: number) => (
                    <CommandSuggestionChip
                      key={index}
                      suggestion={suggestion}
                      isDark={isDark}
                      onSelect={selectCommandSuggestion}
                    />
                  )
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {inputFocused && (
        <motion.div
          className='fixed w-[50rem] h-[50rem] rounded-full pointer-events-none z-0 opacity-[0.02] bg-gradient-to-r from-violet-500 via-fuchsia-500 to-indigo-500 blur-[96px]'
          animate={{ x: mousePosition.x - 400, y: mousePosition.y - 400 }}
          transition={{
            type: 'spring',
            damping: 25,
            stiffness: 150,
            mass: 0.5
          }}
        />
      )}
    </div>
  )
}
