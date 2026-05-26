'use client'
import React, { useState, useEffect } from 'react'
import { ModeToggle } from '@/components/theme-toggle'
import { GithubIcon, LinkedinIcon } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { useTheme } from 'next-themes'
const Header = () => {
  const { resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  const isDark = resolvedTheme === 'dark'

  useEffect(() => {
    setMounted(true)
  }, [])

  return (
    <div className='w-full flex sm:justify-evenly justify-between p-4'>
      <Link href={'/'} className='flex items-center gap-2'>
        {mounted ? (
          <Image
            src={isDark ? '/bot.png' : '/bot-black.png'}
            alt='Bot'
            width={32}
            height={32}
            className='w-8 h-8 object-cover'
          />
        ) : (
          <div className='w-8 h-8' />
        )}
        <h1 className='text-lg font-bold font-space'>Streamy</h1>
      </Link>
      <div className='flex items-center gap-4'>
        <ModeToggle />
        <a
          href='https://github.com/CodeWithDubeyji'
          target='_blank'
          rel='noopener noreferrer'
          title='GitHub'
        >
          <GithubIcon />
        </a>
        <a
          href='https://www.linkedin.com/in/gaurav-dubey-345a33271/'
          target='_blank'
          rel='noopener noreferrer'
          title='LinkedIn'
        >
          <LinkedinIcon />
        </a>
      </div>
    </div>
  )
}

export default Header
