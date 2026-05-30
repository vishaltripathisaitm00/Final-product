# Code Snippets Reference - Copy & Paste Ready

Complete code examples for building the premium dashboard from scratch.

---

## 1. Setup & Installation

### package.json Dependencies
```json
{
  "dependencies": {
    "next": "^16.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "framer-motion": "^11.0.0",
    "lucide-react": "^latest",
    "recharts": "^2.10.0",
    "react-intersection-observer": "^9.8.0",
    "tailwindcss": "^4.0.0",
    "autoprefixer": "^10.4.0",
    "postcss": "^8.4.0",
    "typescript": "^5.3.0"
  }
}
```

### Install Command
```bash
pnpm add framer-motion lucide-react recharts react-intersection-observer
```

---

## 2. globals.css - Complete Design System

```css
@import 'tailwindcss';

@custom-variant dark (&:is(.dark *));

:root {
  /* Light Mode Colors */
  --background: #f9f9f9;
  --foreground: #1a1a1a;
  --card: rgba(255, 255, 255, 0.95);
  --card-foreground: #1a1a1a;
  --primary: #0071E3;
  --primary-foreground: #ffffff;
  --accent: #FF9500;
  --accent-foreground: #ffffff;
  --secondary: #A2845D;
  --secondary-foreground: #ffffff;
  --muted: #f2f2f7;
  --muted-foreground: #666666;
  --border: rgba(0, 0, 0, 0.06);
  --input: rgba(0, 0, 0, 0.03);
  --ring: #0071E3;
  --radius: 1.25rem;
}

.dark {
  /* Dark Mode Colors */
  --background: #0a0a0a;
  --foreground: #f5f5f5;
  --card: rgba(42, 42, 46, 0.7);
  --card-foreground: #f5f5f5;
  --primary: #00B4FF;
  --primary-foreground: #0a0a0a;
  --accent: #FF00FF;
  --accent-foreground: #f5f5f5;
  --secondary: #FFB81C;
  --secondary-foreground: #0a0a0a;
  --muted: #424245;
  --muted-foreground: #a0a0a0;
  --border: rgba(255, 255, 255, 0.1);
  --input: rgba(255, 255, 255, 0.08);
  --ring: #00B4FF;
}

/* Animations */
@keyframes liquidFloat {
  0%, 100% { transform: translateY(0px) translateX(0px); }
  25% { transform: translateY(-60px) translateX(40px); }
  50% { transform: translateY(-80px) translateX(-50px); }
  75% { transform: translateY(-40px) translateX(30px); }
}

@keyframes liquidFloat2 {
  0%, 100% { transform: translateY(20px) translateX(-30px); }
  25% { transform: translateY(-50px) translateX(60px); }
  50% { transform: translateY(-70px) translateX(-40px); }
  75% { transform: translateY(-20px) translateX(50px); }
}

@keyframes glowPulse {
  0%, 100% {
    box-shadow: 0 0 40px rgba(0, 113, 227, 0.4), 0 0 80px rgba(0, 113, 227, 0.2);
  }
  50% {
    box-shadow: 0 0 60px rgba(0, 113, 227, 0.8), 0 0 120px rgba(0, 113, 227, 0.4);
  }
}

@keyframes borderAnimation {
  0% { border-color: rgba(0, 113, 227, 0.2); }
  50% { border-color: rgba(0, 113, 227, 0.6); }
  100% { border-color: rgba(0, 113, 227, 0.2); }
}

@layer base {
  * { @apply border-border outline-ring/50; }
  body { @apply bg-background text-foreground; }
}

@layer utilities {
  .glass-panel {
    @apply backdrop-blur-xl bg-card border border-border rounded-3xl;
  }
  
  .glass-panel-dark {
    @apply backdrop-blur-xl bg-card/70 border border-border rounded-3xl;
  }
  
  .glow-border {
    animation: borderAnimation 3s ease-in-out infinite;
  }
}
```

---

## 3. PremiumLiquidBackground Component

```typescript
'use client'

import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'

interface Orb {
  id: number
  size: string
  color: string
  top?: string
  bottom?: string
  left?: string
  right?: string
  duration: number
  delay: number
}

export function PremiumLiquidBackground() {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'))
    })
    observer.observe(document.documentElement, { attributes: true })
    return () => observer.disconnect()
  }, [])

  const lightOrbs: Orb[] = [
    {
      id: 1,
      size: '400px',
      color: 'rgba(0, 113, 227, 0.6)',
      top: '10%',
      left: '10%',
      duration: 28,
      delay: 0,
    },
    {
      id: 2,
      size: '350px',
      color: 'rgba(255, 149, 0, 0.5)',
      top: '30%',
      right: '5%',
      duration: 32,
      delay: 2,
    },
    {
      id: 3,
      size: '300px',
      color: 'rgba(162, 132, 93, 0.4)',
      bottom: '20%',
      left: '20%',
      duration: 35,
      delay: 4,
    },
    {
      id: 4,
      size: '280px',
      color: 'rgba(0, 113, 227, 0.4)',
      bottom: '10%',
      right: '15%',
      duration: 30,
      delay: 1,
    },
    {
      id: 5,
      size: '320px',
      color: 'rgba(255, 149, 0, 0.35)',
      top: '50%',
      left: '50%',
      duration: 38,
      delay: 3,
    },
  ]

  const darkOrbs: Orb[] = [
    {
      id: 1,
      size: '400px',
      color: 'rgba(0, 180, 255, 0.8)',
      top: '10%',
      left: '10%',
      duration: 28,
      delay: 0,
    },
    {
      id: 2,
      size: '350px',
      color: 'rgba(255, 0, 255, 0.7)',
      top: '30%',
      right: '5%',
      duration: 32,
      delay: 2,
    },
    {
      id: 3,
      size: '300px',
      color: 'rgba(255, 184, 28, 0.6)',
      bottom: '20%',
      left: '20%',
      duration: 35,
      delay: 4,
    },
    {
      id: 4,
      size: '280px',
      color: 'rgba(0, 180, 255, 0.6)',
      bottom: '10%',
      right: '15%',
      duration: 30,
      delay: 1,
    },
    {
      id: 5,
      size: '320px',
      color: 'rgba(255, 0, 255, 0.5)',
      top: '50%',
      left: '50%',
      duration: 38,
      delay: 3,
    },
  ]

  const orbs = isDark ? darkOrbs : lightOrbs

  return (
    <div
      className="fixed inset-0 overflow-hidden pointer-events-none"
      style={{
        background: isDark
          ? 'linear-gradient(135deg, #0a0a0a 0%, #1a0a2e 25%, #0f1a3a 50%, #2a0a1a 75%, #1a0a2e 100%)'
          : 'linear-gradient(135deg, #f9f9f9 0%, #f5f0ff 25%, #f0f8ff 50%, #fff5f7 75%, #f8f0ff 100%)',
      }}
    >
      {orbs.map((orb) => (
        <motion.div
          key={orb.id}
          className="absolute rounded-full blur-3xl opacity-60"
          style={{
            width: orb.size,
            height: orb.size,
            backgroundColor: orb.color,
            ...(orb.top ? { top: orb.top } : {}),
            ...(orb.bottom ? { bottom: orb.bottom } : {}),
            ...(orb.left ? { left: orb.left } : {}),
            ...(orb.right ? { right: orb.right } : {}),
          }}
          animate={{
            y: [0, -60, -80, -40, 0],
            x: [0, 40, -50, 30, 0],
          }}
          transition={{
            duration: orb.duration,
            delay: orb.delay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      ))}

      <div className="absolute inset-0 bg-gradient-to-br from-transparent via-background/30 to-transparent pointer-events-none" />
    </div>
  )
}
```

---

## 4. PremiumPanel Component

```typescript
'use client'

import { motion } from 'framer-motion'
import { useRef } from 'react'
import { useInView } from 'react-intersection-observer'

interface PremiumPanelProps {
  title: string
  subtitle?: string
  icon?: React.ReactNode
  children: React.ReactNode
  gradient?: boolean
  delay?: number
  className?: string
}

export function PremiumPanel({
  title,
  subtitle,
  icon,
  children,
  gradient = false,
  delay = 0,
  className = '',
}: PremiumPanelProps) {
  const { ref, inView } = useInView({
    threshold: 0.1,
    triggerOnce: true,
  })

  const iconRef = useRef<HTMLDivElement>(null)

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 20 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
      transition={{
        duration: 0.8,
        delay,
        ease: [0.23, 1, 0.32, 1],
      }}
      className={`group relative ${className}`}
    >
      <div className="absolute inset-0 rounded-3xl bg-gradient-to-r from-primary/10 to-accent/10 opacity-0 group-hover:opacity-100 blur-xl transition-all duration-500" />

      <motion.div
        whileHover={{ y: -8, scale: 1.02 }}
        transition={{ duration: 0.3 }}
        className={`relative glass-panel ${gradient ? 'bg-gradient-to-br from-card to-card/50' : ''} p-6 h-full glow-border`}
      >
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{title}</h3>
            {subtitle && (
              <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
            )}
          </div>
          {icon && (
            <motion.div
              ref={iconRef}
              animate={{ rotate: 360 }}
              transition={{
                duration: 20,
                repeat: Infinity,
                ease: 'linear',
              }}
              className="text-primary"
            >
              {icon}
            </motion.div>
          )}
        </div>

        {/* Content */}
        <div>{children}</div>
      </motion.div>
    </motion.div>
  )
}
```

---

## 5. MetricDisplay Component

```typescript
'use client'

import { motion } from 'framer-motion'
import { TrendingUp, TrendingDown } from 'lucide-react'

interface MetricDisplayProps {
  label: string
  value: number
  unit?: string
  trend?: {
    value: number
    isPositive: boolean
  }
  delay?: number
}

export function MetricDisplay({
  label,
  value,
  unit = '',
  trend,
  delay = 0,
}: MetricDisplayProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.8,
        delay,
        ease: [0.23, 1, 0.32, 1],
      }}
      whileHover={{ y: -4, scale: 1.02 }}
      className="group relative"
    >
      <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-primary/20 to-accent/20 opacity-0 group-hover:opacity-100 blur transition-all" />

      <div className="relative glass-panel p-6">
        <p className="text-xs font-medium text-muted-foreground mb-3">{label}</p>

        <div className="flex items-baseline justify-between">
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: delay + 0.5, duration: 0.5 }}
            className="text-3xl font-bold text-foreground"
          >
            <Counter value={value} />
            {unit && <span className="text-lg ml-1">{unit}</span>}
          </motion.span>

          {trend && (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: delay + 1, type: 'spring' }}
              className={`flex items-center gap-1 text-sm font-medium ${
                trend.isPositive ? 'text-green-500' : 'text-red-500'
              }`}
            >
              {trend.isPositive ? (
                <TrendingUp className="w-4 h-4" />
              ) : (
                <TrendingDown className="w-4 h-4" />
              )}
              {trend.value.toFixed(1)}%
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

function Counter({ value }: { value: number }) {
  return (
    <motion.span
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      transition={{ duration: 2 }}
      onViewportEnter={() => {
        // Trigger counter animation
      }}
    >
      {value.toLocaleString()}
    </motion.span>
  )
}
```

---

## 6. PremiumHeader Component

```typescript
'use client'

import { motion } from 'framer-motion'
import { Search, Sun, Moon, Bell, Zap } from 'lucide-react'
import { useState, useEffect } from 'react'

export function PremiumHeader() {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
  }, [])

  const toggleTheme = () => {
    const html = document.documentElement
    html.classList.toggle('dark')
    setIsDark(!isDark)
    localStorage.setItem('theme', isDark ? 'light' : 'dark')
  }

  return (
    <motion.header
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
      className="fixed top-0 right-0 left-0 z-100 glass-panel m-4 rounded-2xl"
    >
      <div className="px-6 py-4 flex items-center justify-between">
        {/* Search */}
        <div className="flex items-center gap-3 flex-1 max-w-md">
          <Search className="w-5 h-5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search or ask the swarm..."
            className="bg-transparent text-sm placeholder-muted-foreground outline-none w-full"
          />
        </div>

        {/* Status */}
        <div className="flex items-center gap-6 ml-8">
          <motion.div className="flex items-center gap-2 text-sm">
            <motion.div
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
              className="w-2 h-2 rounded-full bg-green-500"
            />
            <span className="text-muted-foreground">API connected</span>
          </motion.div>

          <div className="h-6 w-px bg-border" />

          {/* Notifications */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            className="relative p-2 hover:bg-muted rounded-lg transition"
          >
            <Bell className="w-5 h-5 text-foreground" />
            <motion.span
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
              className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"
            />
          </motion.button>

          {/* Theme Toggle */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={toggleTheme}
            className="p-2 hover:bg-muted rounded-lg transition"
          >
            {isDark ? (
              <Sun className="w-5 h-5 text-yellow-500" />
            ) : (
              <Moon className="w-5 h-5 text-slate-700" />
            )}
          </motion.button>
        </div>
      </div>
    </motion.header>
  )
}
```

---

## 7. PremiumSidebar Component

```typescript
'use client'

import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Zap,
  Activity,
  Lightbulb,
  CreditCard,
  Kanban,
  CheckSquare,
  Waypoints,
  Database,
  BarChart3,
  Settings,
  User,
} from 'lucide-react'
import { useState } from 'react'

const menuGroups = [
  {
    label: 'Command Center',
    items: [
      { label: 'Control Center', icon: LayoutDashboard },
      { label: 'Dashboard', icon: Zap },
    ],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Cards', icon: CreditCard },
      { label: 'Kanban', icon: Kanban },
      { label: 'Approvals', icon: CheckSquare },
    ],
  },
  {
    label: 'Infrastructure',
    items: [
      { label: 'Platforms', icon: Database },
      { label: 'Metrics Console', icon: BarChart3 },
    ],
  },
]

export function PremiumSidebar() {
  const [activeItem, setActiveItem] = useState('Dashboard')

  return (
    <motion.aside
      initial={{ opacity: 0, x: -50 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.6 }}
      className="fixed left-0 top-0 w-72 h-screen glass-panel m-4 rounded-3xl flex flex-col py-6 px-4"
    >
      {/* Logo */}
      <div className="px-4 mb-8">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
          className="inline-block"
        >
          <Zap className="w-8 h-8 text-primary" />
        </motion.div>
        <h1 className="text-xl font-bold text-foreground mt-2">INDRAJĀLA</h1>
      </div>

      {/* Menu Groups */}
      <nav className="flex-1 space-y-8 overflow-y-auto">
        {menuGroups.map((group) => (
          <div key={group.label}>
            <p className="text-xs font-semibold text-muted-foreground uppercase px-4 mb-3">
              {group.label}
            </p>
            <div className="space-y-2">
              {group.items.map((item) => {
                const Icon = item.icon
                const isActive = activeItem === item.label

                return (
                  <motion.button
                    key={item.label}
                    onClick={() => setActiveItem(item.label)}
                    whileHover={{ x: 4 }}
                    className="w-full text-left px-4 py-3 rounded-xl transition-all group relative"
                  >
                    {isActive && (
                      <motion.div
                        layoutId="active-indicator"
                        className="absolute inset-0 bg-primary/10 rounded-xl"
                      />
                    )}
                    <div className="relative flex items-center gap-3">
                      <Icon className={`w-5 h-5 ${isActive ? 'text-primary' : 'text-muted-foreground'}`} />
                      <span
                        className={`text-sm ${
                          isActive
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground group-hover:text-foreground'
                        }`}
                      >
                        {item.label}
                      </span>
                      {isActive && (
                        <motion.div
                          layoutId="active-glow"
                          className="absolute right-0 w-1 h-6 bg-gradient-to-b from-primary to-accent rounded-full glow-border"
                        />
                      )}
                    </div>
                  </motion.button>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User Profile */}
      <motion.div
        whileHover={{ scale: 1.02 }}
        className="px-4 py-3 rounded-xl bg-muted/50 flex items-center gap-3 cursor-pointer"
      >
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center">
          <User className="w-5 h-5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground truncate">Operator</p>
          <p className="text-xs text-muted-foreground truncate">operator@indrajala.dev</p>
        </div>
      </motion.div>
    </motion.aside>
  )
}
```

---

## 8. Layout.tsx

```typescript
import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'

const geist = Geist({ subsets: ['latin'] })
const geistMono = Geist_Mono({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Premium Dashboard',
  description: 'Apple-inspired admin dashboard',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark">
      <body className={`${geist.className} antialiased`}>
        {children}
      </body>
    </html>
  )
}
```

---

## 9. Page.tsx - Main Dashboard

```typescript
'use client'

import { motion } from 'framer-motion'
import { PremiumSidebar } from '@/components/premium-sidebar'
import { PremiumHeader } from '@/components/premium-header'
import { PremiumLiquidBackground } from '@/components/premium-liquid-background'
import { PremiumPanel } from '@/components/premium-panel'
import { MetricDisplay } from '@/components/metric-display'
import {
  Zap,
  TrendingUp,
  BarChart3,
  Network,
  Database,
  Clock,
} from 'lucide-react'

export default function Page() {
  return (
    <div className="min-h-screen bg-background text-foreground overflow-hidden relative">
      <PremiumLiquidBackground />

      <div className="relative z-10 flex">
        <PremiumSidebar />

        <div className="ml-72 w-full">
          <PremiumHeader />

          <main className="pt-32 px-12 pb-16">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{
                staggerChildren: 0.1,
                delayChildren: 0.2,
              }}
              className="space-y-8"
            >
              {/* Hero Section */}
              <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: [0.23, 1, 0.32, 1] }}
              >
                <h1 className="text-6xl font-bold text-foreground leading-tight">
                  System Performance
                </h1>
                <p className="text-lg text-muted-foreground mt-2">
                  Real-time insights and advanced metrics
                </p>
              </motion.div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricDisplay
                  label="CPU Usage"
                  value={74}
                  unit="%"
                  trend={{ value: 12, isPositive: false }}
                  delay={0.1}
                />
                <MetricDisplay
                  label="Memory"
                  value={2.4}
                  unit="GB"
                  trend={{ value: 5, isPositive: false }}
                  delay={0.2}
                />
                <MetricDisplay
                  label="Requests/sec"
                  value={8920}
                  trend={{ value: 23, isPositive: true }}
                  delay={0.3}
                />
                <MetricDisplay
                  label="Uptime"
                  value={99.98}
                  unit="%"
                  trend={{ value: 0.02, isPositive: true }}
                  delay={0.4}
                />
              </div>

              {/* Panels */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <PremiumPanel
                  title="Performance Analytics"
                  subtitle="System health & resources"
                  icon={<BarChart3 className="w-6 h-6" />}
                  delay={0.1}
                  className="lg:col-span-2"
                  gradient
                >
                  {/* Content */}
                </PremiumPanel>

                <PremiumPanel
                  title="System Status"
                  subtitle="Live service health"
                  icon={<Zap className="w-6 h-6" />}
                  delay={0.2}
                  gradient
                >
                  {/* Content */}
                </PremiumPanel>
              </div>
            </motion.div>
          </main>
        </div>
      </div>
    </div>
  )
}
```

---

## 10. Tailwind Config (if using v3)

```javascript
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './app/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        primary: 'var(--primary)',
        accent: 'var(--accent)',
        secondary: 'var(--secondary)',
        muted: 'var(--muted)',
        border: 'var(--border)',
      },
      borderRadius: {
        DEFAULT: 'var(--radius)',
      },
      backdropBlur: {
        xl: '20px',
      },
    },
  },
  darkMode: 'class',
  plugins: [],
}
```

---

## Usage Tips

1. **Copy entire component files** - Each component is self-contained
2. **Use exact imports** - Match the component names exactly
3. **Install dependencies first** - Run `pnpm install` before importing
4. **Test in browser** - Use Chrome DevTools to verify animations
5. **Customize colors** - Edit CSS variables in globals.css
6. **Adjust timings** - Modify `duration` values in animations

---

Version: 1.0 | Date: May 30, 2026
