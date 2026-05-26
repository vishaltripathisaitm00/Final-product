import React from 'react'
import { User } from 'lucide-react'
import { cn } from '@/lib/utils'

interface UserAvatarProps {
  isDark: boolean
}

export function UserAvatar({ isDark }: UserAvatarProps) {
  return (
    <div
      className={cn(
        'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center',
        isDark ? 'bg-white/[0.08] text-white/90' : 'bg-slate-100 text-slate-900'
      )}
    >
      <User className='w-4 h-4' />
    </div>
  )
}
