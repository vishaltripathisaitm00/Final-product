# Quick Start Prompt - Copy & Paste for AI

Use this prompt with any AI assistant (Claude, ChatGPT, v0) to recreate the dashboard:

---

## Prompt Template

```
Build a premium Apple-inspired admin dashboard with the following specifications:

### Design System

**Light Mode Colors:**
- Primary: #0071E3 (Apple Blue)
- Accent: #FF9500 (Orange)
- Secondary: #A2845D (Brown)
- Background: #f9f9f9
- Foreground: #1a1a1a
- Card: rgba(255, 255, 255, 0.95)
- Muted: #f2f2f7
- Border: rgba(0, 0, 0, 0.06)

**Dark Mode Colors:**
- Primary: #00B4FF (Bright Cyan)
- Accent: #FF00FF (Neon Magenta)
- Secondary: #FFB81C (Yellow)
- Background: #0a0a0a
- Foreground: #f5f5f5
- Card: rgba(42, 42, 46, 0.7)
- Muted: #424245
- Border: rgba(255, 255, 255, 0.1)

### Components Required

1. **PremiumLiquidBackground**
   - 5 animated floating circles (orbs)
   - Independent animation timing (28s-38s)
   - Light mode: Apple Blue, Orange, Brown with opacity 0.3-0.6
   - Dark mode: Cyan, Magenta, Yellow with enhanced glow
   - Gradient background overlay
   - blur(80px-90px) effect

2. **PremiumPanel**
   - Glassmorphism: backdrop-filter: blur(20px)
   - Semi-transparent background (0.7-0.95 opacity)
   - Animated border with color pulse (3s cycle)
   - Rotating icon in header
   - Hover effect: lift (-8px) + scale (1.02x)
   - Optional gradient background
   - Entrance animation: 0.8s spring easing

3. **MetricDisplay**
   - Animated counter (0 → value in 2 seconds)
   - Trend indicator (↑ green for positive, ↓ red for negative)
   - Label + unit support
   - Delay prop for staggered animation
   - Circular layout for 4-column grid

4. **PremiumHeader**
   - Fixed position (top: 0, z-index: 100)
   - Search input with placeholder
   - Status indicators (live badge, API connected)
   - Theme toggle button (sun/moon icon)
   - Backdrop blur effect
   - Responsive hamburger on mobile

5. **PremiumSidebar**
   - Fixed left panel (272px width)
   - Menu grouping (Command Center, Operations, Infrastructure)
   - Active state glow indicator
   - User profile at bottom
   - Smooth hover transitions
   - Glassmorphic design

### Animations

- **Liquid Orbs**: 28s-38s cycles with organic float motion
  - Motion: translateY(±80px) + translateX(±60px)
  - Easing: easeInOut

- **Panel Entrance**: 0.8s spring easing, staggered
  - initial: { opacity: 0, y: 20 }
  - animate: { opacity: 1, y: 0 }

- **Hover Effects**: 0.3s
  - Scale: 1 → 1.02
  - Transform: y 0 → -8px
  - Glow: box-shadow pulse

- **Metric Counter**: 2s count-up animation
  - Animate from 0 to target value
  - Format as toLocaleString()

- **Border Animation**: 3s continuous pulse
  - Opacity cycle: 0.2 → 0.6 → 0.2

### Layout

- Sidebar: 272px fixed left
- Main content: ml-72
- Header: 128px fixed top
- Metrics grid: 4 columns (lg), 2 (md), 1 (sm)
- Gap: 24px (generous spacing)
- Border radius: 1.25rem (premium rounded)
- Padding: 1rem (mobile), 2rem (tablet), 3rem (desktop)

### Page Content

1. Hero title: "System Performance"
2. Subtitle: "Real-time insights and advanced metrics"
3. 4 metric cards (CPU, Memory, Requests, Uptime)
4. Main panel: Performance Analytics (2 cols) + System Status (1 col)
5. Bottom panels: Network Health + Storage Utilization
6. Footer with "Last updated" timestamp

### Key Features

✅ Dual light/dark mode with instant toggle
✅ Glassmorphism (backdrop blur + semi-transparent)
✅ Liquid animations (5 floating orbs)
✅ 60fps GPU-accelerated transforms
✅ Responsive (mobile, tablet, desktop)
✅ WCAG AA accessibility (4.5:1+ contrast)
✅ Animated number counters
✅ Smooth staggered entrance animations
✅ Hover state feedback on all interactive elements
✅ Premium typography with generous spacing

### Dependencies

- Next.js 16+
- React 19+
- Tailwind CSS 4.0+
- Framer Motion 11+
- Lucide React
- react-intersection-observer

### CSS Animations Required

@keyframes liquidFloat (organic motion)
@keyframes glowPulse (box-shadow animation)
@keyframes borderAnimation (color pulse)

Make it production-ready with proper error handling, accessibility attributes, and responsive design. Include comprehensive TypeScript types for all components.
```

---

## How to Use

1. **Copy the entire prompt above**
2. **Paste into any AI tool**:
   - Claude 3.5 Sonnet
   - ChatGPT 4o/4-turbo
   - v0 (Vercel's AI code generator)
   - Bolt (StackBlitz AI)
   - Cursor (AI code editor)

3. **Customize**:
   - Change colors to your brand
   - Modify metric labels
   - Adjust animation speeds
   - Add your company logo

4. **Expected Output**:
   - 5 premium components
   - Complete dashboard page
   - Design tokens in CSS
   - 700-1000 lines of production code
   - Full documentation

---

## Shorthand Prompt (if token limit is an issue)

```
Create a premium Apple-inspired admin dashboard with:

1. Animated liquid background (5 floating orbs, 28-38s cycles)
2. Glassmorphic panels (blur: 20px, opacity: 0.7-0.95)
3. Light mode: Apple Blue (#0071E3), Orange (#FF9500)
4. Dark mode: Cyan (#00B4FF), Magenta (#FF00FF)
5. Animated metric counters (0→value in 2s)
6. Fixed header with search & theme toggle
7. Left sidebar with menu grouping
8. Responsive grid (4 cols on desktop)
9. Spring-easing animations (0.8s entrance)
10. 60fps performance, WCAG AA accessible

Use Framer Motion + Tailwind CSS. Make it production-ready.
```

---

## Reference Architecture

```
app/
├── layout.tsx (Root with dark mode support)
├── globals.css (Design tokens + animations)
└── page.tsx (Main dashboard with grid)

components/
├── premium-liquid-background.tsx (Animated orbs)
├── premium-panel.tsx (Card with effects)
├── metric-display.tsx (Stat counter)
├── premium-header.tsx (Fixed navbar)
└── premium-sidebar.tsx (Left menu)

Installation:
pnpm add framer-motion lucide-react react-intersection-observer

Next.js Config:
Enable Turbopack (default in Next.js 16+)
```

---

## Color Reference Card

| Element | Light Mode | Dark Mode | Usage |
|---------|-----------|-----------|-------|
| Primary | #0071E3 | #00B4FF | Main actions, text, icons |
| Accent | #FF9500 | #FF00FF | Highlights, trends, CTAs |
| Secondary | #A2845D | #FFB81C | Accents, borders |
| Background | #f9f9f9 | #0a0a0a | Page background |
| Card | rgba(255,255,255,0.95) | rgba(42,42,46,0.7) | Panel background |
| Border | rgba(0,0,0,0.06) | rgba(255,255,255,0.1) | Dividers |
| Muted | #f2f2f7 | #424245 | Disabled, placeholder |

---

## Animation Timing Reference

| Animation | Duration | Easing | Trigger |
|-----------|----------|--------|---------|
| Liquid Orbs | 28-38s | easeInOut | Page load, continuous |
| Panel Entrance | 0.8s | spring | Scroll into view |
| Hover Lift | 0.3s | easeInOut | Mouse over |
| Counter | 2s | easeOut | Page load |
| Border Glow | 3s | linear | Continuous |

---

## Debugging Tips

If animations feel sluggish:
1. Check `will-change: transform` on animated elements
2. Use Chrome DevTools Rendering tab → Show paint flashing
3. Target 60fps (16.7ms per frame)
4. Stagger animations (delay by 0.1s each)

If theme doesn't switch:
1. Verify `document.documentElement.classList.contains('dark')`
2. Check CSS `:root {}` vs `.dark {}`
3. Ensure Tailwind has `darkMode: 'class'` in config

If components flicker:
1. Use Framer's `layoutId` for consistent rendering
2. Set explicit dimensions to prevent layout shift
3. Use `initial={false}` to skip entry animation

---

## Further Customization Prompts

### Add Charts
```
"Add Recharts bar charts to the Performance Analytics panel showing 
CPU usage over 24 hours with gradient fill and smooth animation"
```

### Add Real Data
```
"Connect to a REST API endpoint to fetch real-time metrics. 
Display loading states with skeleton screens and error handling"
```

### Add Notifications
```
"Add a notification bell icon in the header that shows a dropdown 
with system alerts styled with the premium panel design"
```

### Add User Auth
```
"Add Supabase authentication with login/signup pages using the 
same premium Apple design language"
```

---

**Save this file for future projects!**

Version: 2.0 | Last Updated: May 30, 2026
