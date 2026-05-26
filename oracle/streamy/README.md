# Streamy — Animated AI Chat

> A next-generation conversational UI for streaming AI assistants. Streamy delivers real-time, tool-enabled chat with streaming responses, command shortcuts, and a theme-aware UI built with Next.js and Tailwind.


---

<p align="center" style="white-space:nowrap; display:inline-block;">
  <a href="https://nextjs.org"><img src="https://img.shields.io/badge/Next.js-15.5.4-black?style=flat-square&logo=next.js" alt="Next.js"/></a>
  <a href="https://reactjs.org"><img src="https://img.shields.io/badge/React-19.1.0-61DAFB?style=flat-square&logo=react" alt="React"/></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript" alt="TypeScript"/></a>
  <a href="https://tailwindcss.com"><img src="https://img.shields.io/badge/Tailwind_CSS-v4-blue?style=flat-square&logo=tailwind-css" alt="Tailwind CSS"/></a>
  <a href="https://www.framer.com/motion/"><img src="https://img.shields.io/badge/Framer_Motion-12.23.22-pink?style=flat-square" alt="Framer Motion"/></a>
</p>

## Table of Contents

- [About](#about)
- [Tech Stack](#tech-stack)
- [Features](#features)
- [Screenshots / Demo](#screenshots--demo)
- [Folder Structure](#folder-structure)
- [Installation](#installation)
- [Environment Variables](#environment-variables)

<div style="max-width:900px; margin:0 auto; text-align:justify;">


<h2 style="text-align:left">About</h2>

<p style="text-align:justify">Streamy is a polished, production-ready example of an animated AI chat UI built on the Next.js App Router. It demonstrates live streaming responses, tool integrations (tool calls & results), command palettes, accessible animations, and a theme-aware UI. Streamy is ideal as a reference implementation for building chat-driven applications or prototypes that require real-time UX.</p>


<h2 style="text-align:left">Tech Stack</h2>

<ul>
  <li>Next.js (App Router)</li>
  <li>React 19 + TypeScript</li>
  <li>Tailwind CSS v4</li>
  <li>framer-motion for smooth animations</li>
  <li>next-themes for light/dark theming</li>
  <li>react-custom-scrollbars-2 for custom scrollbars</li>
  <li>lucide-react icon set</li>
</ul>


<h2 style="text-align:left">Features</h2>

<ul>
  <li>Streaming AI responses (server-streamed tokens)</li>
  <li>Tool integration and tool-call lifecycle (pending → running → result)</li>
  <li>Grouped tool message display with expandable result accordion</li>
  <li>Command palette with keyboard navigation and quick suggestions</li>
  <li>Theme-aware avatars and UI elements (dark/light)</li>
  <li>Auto-resizing textarea with accessibility considerations</li>
  <li>Minimal, mobile-friendly, responsive chat layout</li>
  <li>Animated typing indicators and micro-interactions</li>
</ul>


<h2 style="text-align:left">Screenshots</h2>

<p style="text-align:justify">Home page:</p>

<div style="display:flex; gap:8px; flex-wrap:nowrap; overflow-x:auto; justify-content:center; align-items:flex-start;">
  <img src="public/screenshots/Homedark.png" alt="Home - Dark" style="flex:0 0 49%; max-width:49%; height:auto;" />
  <img src="public/screenshots/Homelight.png" alt="Home - Light" style="flex:0 0 49%; max-width:49%; height:auto;" />
</div>

<p style="text-align:justify">Chat overview:</p>

<div style="display:flex; gap:8px; flex-wrap:nowrap; overflow-x:auto; justify-content:center; align-items:flex-start;">
  <img src="public/screenshots/chat-overview-dark.png" alt="Chat Overview - Dark" style="flex:0 0 49%; max-width:49%; height:auto;" />
  <img src="public/screenshots/chat-overview-light.png" alt="Chat Overview - Light" style="flex:0 0 49%; max-width:49%; height:auto;" />
</div>

<p style="text-align:justify">Tool result:</p>

<div style="display:flex; gap:8px; flex-wrap:nowrap; overflow-x:auto; justify-content:center; align-items:flex-start;">
  <img src="public/screenshots/tool-result-dark.png" alt="Tool Result - Dark" style="flex:0 0 49%; max-width:49%; height:auto;" />
  <img src="public/screenshots/tool-result-light.png" alt="Tool Result - Light" style="flex:0 0 49%; max-width:49%; height:auto;" />
</div>


## Folder Structure

A concise view of the important files and directories:

```
components/
  Header.tsx
  theme-toggle.tsx
components/features/animated-ai-chat/
  index.tsx                # Exports ChatRoot
  ChatRoot.tsx             # Main chat UI
  components/              # UI building blocks
    Textarea.tsx
    MessageBubble.tsx
    ToolMessage.tsx
    BotAvatar.tsx
    UserAvatar.tsx
    TypingIndicator.tsx
    CommandPaletteDropdown.tsx
    CommandSuggestionChip.tsx
app/
  page.tsx
  layout.tsx
hooks/                   # Encapsulated logic
  useChatStream.ts
  useCommandPalette.ts
  useAutoResizeTextarea.ts
  useMouseTracking.ts
types/                   # Shared TypeScript types
  index.ts
constants/               # Commands, theme, endpoints
  commands.tsx
  theme.ts
public/
  screenshots/
  bot.png
  bot-black.png
  ...
package.json
README.md
```


## Installation

Clone the repository and install dependencies:

```bash
# Clone
git clone https://github.com/CodeWithDubeyji/Streamy.git
cd streamy

# Install
npm install
# or
pnpm install
# or
yarn
```

Run the development server:

```bash
npm run dev
# or
pnpm dev
# or
yarn dev
```

</div>

---

_Last updated: Oct 10, 2025_

**License**: This project is available under the MIT License — see `LICENSE` for the full text.
