import React from 'react'
import Image from 'next/image'

interface BotAvatarProps {
  isDark: boolean
}

export function BotAvatar({ isDark }: BotAvatarProps) {
  return (
    <div className='flex-shrink-0 w-8 h-8 rounded-full bg-white/[0.03] flex items-center justify-center overflow-hidden'>
      <Image
        src={isDark ? '/bot.png' : '/bot-black.png'}
        alt='Bot'
        width={32}
        height={32}
        className='w-full h-full object-cover'
      />
    </div>
  )
}
