import { useState, useRef, useEffect } from 'react'
import { MessageItem } from '../types'
import { API_ENDPOINTS } from '../constants/theme'

export function useChatStream() {
  const [messages, setMessages] = useState<MessageItem[]>([])
  const [isTyping, setIsTyping] = useState(false)
  const [toolsMeta, setToolsMeta] = useState<any[]>([])
  
  const currentBotMessageId = useRef<string | null>(null)
  const toolMessageIdByToolId = useRef<Record<string, string>>({})

  // Fetch tools metadata on mount
  useEffect(() => {
    let mounted = true
    fetch(API_ENDPOINTS.TOOLS)
      .then(r => r.json())
      .then(json => {
        if (!mounted) return
        setToolsMeta(json.tools || [])
      })
      .catch(() => {
        // ignore
      })
    return () => {
      mounted = false
    }
  }, [])

  const pushMessage = (m: MessageItem) => {
    setMessages(prev => [...prev, m])
  }

  const streamChat = async (text: string) => {
    pushMessage({ id: `user-${Date.now()}`, sender: 'user', content: text })

    const botMsgId = `bot-${Date.now()}`
    currentBotMessageId.current = botMsgId
    pushMessage({ id: botMsgId, sender: 'bot', content: '' })

    setIsTyping(true)

    try {
      const res = await fetch(API_ENDPOINTS.CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text })
      })

      if (!res.ok || !res.body) {
        setMessages(prev =>
          prev.map(m =>
            m.id === currentBotMessageId.current
              ? { ...m, content: 'Error: failed to connect to chat endpoint' }
              : m
          )
        )
        setIsTyping(false)
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue
          let obj: any = null
          try {
            obj = JSON.parse(trimmed)
          } catch (e) {
            if (currentBotMessageId.current) {
              setMessages(prev =>
                prev.map(m =>
                  m.id === currentBotMessageId.current
                    ? { ...m, content: m.content + trimmed }
                    : m
                )
              )
            }
            continue
          }

          if (obj.type === 'text') {
            if (currentBotMessageId.current) {
              setMessages(prev =>
                prev.map(m =>
                  m.id === currentBotMessageId.current
                    ? { ...m, content: m.content + (obj.content || '') }
                    : m
                )
              )
            }
          } else if (obj.type === 'tool_call') {
            const tool = obj.tool || {}
            const existingMsgId = toolMessageIdByToolId.current[tool.id]
            if (!existingMsgId) {
              const msgId = `tool-${tool.id}`
              toolMessageIdByToolId.current[tool.id] = msgId
              pushMessage({
                id: msgId,
                sender: 'tool',
                content: obj.content || '',
                tool: {
                  ...tool,
                  status: tool.status || 'pending',
                  events: [
                    { kind: 'call', content: obj.content, time: obj.timestamp }
                  ]
                }
              })
              const newBotMsgId = `bot-after-tool-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 7)}`
              currentBotMessageId.current = newBotMsgId
              pushMessage({ id: newBotMsgId, sender: 'bot', content: '' })
            }
          } else if (obj.type === 'tool_result') {
            const tool = obj.tool || {}
            const msgId = toolMessageIdByToolId.current[tool.id]
            if (msgId) {
              setMessages(prev =>
                prev.map(m =>
                  m.id === msgId
                    ? {
                        ...m,
                        tool: {
                          ...(m.tool || {}),
                          status: tool.status || 'completed',
                          result: tool.result,
                          events: [
                            ...(m.tool?.events || []),
                            {
                              kind: 'result',
                              content: obj.content,
                              time: obj.timestamp
                            }
                          ]
                        }
                      }
                    : m
                )
              )
            }
          } else {
            if (obj.content && currentBotMessageId.current) {
              setMessages(prev =>
                prev.map(m =>
                  m.id === currentBotMessageId.current
                    ? { ...m, content: m.content + obj.content }
                    : m
                )
              )
            }
          }
        }
      }

      setMessages(prev =>
        prev.filter(m => !(m.sender === 'bot' && m.content.trim() === ''))
      )
    } catch (err) {
      pushMessage({
        id: `sys-streamerr-${Date.now()}`,
        sender: 'system',
        content: '[Stream error]'
      })
    } finally {
      setIsTyping(false)
    }
  }

  return {
    messages,
    isTyping,
    toolsMeta,
    streamChat
  }
}
