export interface MessageItem {
  id: string
  sender: 'user' | 'bot' | 'system' | 'tool'
  content: string
  tool?: ToolData
}

export interface ToolData {
  id?: string
  name?: string
  status?: 'pending' | 'running' | 'completed'
  result?: any
  events?: ToolEvent[]
}

export interface ToolEvent {
  kind: string
  content: string
  time?: string
}

export interface CommandSuggestion {
  icon: React.ReactNode
  text: string
  label: string
  description: string
  prefix: string
}

export interface UseAutoResizeTextareaProps {
  minHeight: number
  maxHeight?: number
}

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  containerClassName?: string
  showRing?: boolean
}
