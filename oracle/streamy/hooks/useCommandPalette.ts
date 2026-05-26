import { useState, useEffect, useRef } from 'react'
import { CommandSuggestion } from '../types'

interface UseCommandPaletteProps {
  value: string
  commandSuggestions: CommandSuggestion[]
  onSelect: (index: number) => void
}

export function useCommandPalette({
  value,
  commandSuggestions,
  onSelect
}: UseCommandPaletteProps) {
  const [showCommandPalette, setShowCommandPalette] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState<number>(-1)
  const [recentCommand, setRecentCommand] = useState<string | null>(null)
  const commandPaletteRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (value.startsWith('/') && !value.includes(' ')) {
      setShowCommandPalette(true)

      const matchingSuggestionIndex = commandSuggestions.findIndex(cmd =>
        cmd.prefix.startsWith(value)
      )

      if (matchingSuggestionIndex >= 0) {
        setActiveSuggestion(matchingSuggestionIndex)
      } else {
        setActiveSuggestion(-1)
      }
    } else {
      setShowCommandPalette(false)
    }
  }, [value, commandSuggestions])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      const commandButton = document.querySelector('[data-command-button]')

      if (
        commandPaletteRef.current &&
        !commandPaletteRef.current.contains(target) &&
        !commandButton?.contains(target)
      ) {
        setShowCommandPalette(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showCommandPalette) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveSuggestion(prev =>
          prev < commandSuggestions.length - 1 ? prev + 1 : 0
        )
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveSuggestion(prev =>
          prev > 0 ? prev - 1 : commandSuggestions.length - 1
        )
      } else if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault()
        if (activeSuggestion >= 0) {
          onSelect(activeSuggestion)
          setRecentCommand(commandSuggestions[activeSuggestion].label)
          setTimeout(() => setRecentCommand(null), 3500)
        }
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setShowCommandPalette(false)
      }
      return true
    }
    return false
  }

  const selectSuggestion = (index: number) => {
    onSelect(index)
    setShowCommandPalette(false)
    setRecentCommand(commandSuggestions[index].label)
    setTimeout(() => setRecentCommand(null), 2000)
  }

  const togglePalette = () => {
    setShowCommandPalette(prev => !prev)
  }

  return {
    showCommandPalette,
    activeSuggestion,
    recentCommand,
    commandPaletteRef,
    handleKeyDown,
    selectSuggestion,
    togglePalette,
    setShowCommandPalette
  }
}
