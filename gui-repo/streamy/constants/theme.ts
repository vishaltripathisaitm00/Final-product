export const API_ENDPOINTS = {
  CHAT: 'https://intern-test-frontend-mbcr.onrender.com/chat',
  TOOLS: 'https://intern-test-frontend-mbcr.onrender.com/tools'
}

export const getThemeColors = (isDark: boolean) => ({
  rootText: isDark ? 'text-white' : 'text-slate-900',
  cardBg: isDark ? 'bg-white/[0.02]' : 'bg-white/80',
  cardBorder: isDark ? 'border-white/[0.05]' : 'border-slate-200',
  cardText: isDark ? 'text-white/90' : 'text-slate-900'
})
