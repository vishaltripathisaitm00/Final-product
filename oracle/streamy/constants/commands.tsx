import { Sparkles, Calculator, ImageIcon, DatabaseZap, File } from 'lucide-react'
import { CommandSuggestion } from '../types'

export const COMMAND_SUGGESTIONS: CommandSuggestion[] = [
  {
    icon: <Sparkles className='w-4 h-4' />,
    text: 'Get weather for New York',
    label: 'Weather',
    description: 'Get weather for a location',
    prefix: '/weather'
  },
  {
    icon: <Calculator className='w-4 h-4' />,
    text: 'Calculate 15% tip on $80',
    label: 'Calculator',
    description: 'Run quick calculations',
    prefix: '/calc'
  },
  {
    icon: <ImageIcon className='w-4 h-4' />,
    text: 'Generate image of a sunset',
    label: 'Generate Image',
    description: 'Generate an image from prompts',
    prefix: '/image'
  },
  {
    icon: <DatabaseZap className='w-4 h-4' />,
    text: 'Query users table',
    label: 'Query Database',
    description: 'Run a DB query',
    prefix: '/query'
  },
  {
    icon: <File className='w-4 h-4' />,
    text: 'Edit the config file',
    label: 'Edit Files',
    description: 'Edit project files',
    prefix: '/edit'
  }
]
