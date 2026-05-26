// ui/aether/src/components/hardening/ComplianceScore.tsx — INDRAJĀLA
interface Props { score: number }

export default function ComplianceScore({ score }: Props) {
  const clamp = Math.max(0, Math.min(100, score))
  const textTone = clamp >= 90 ? 'text-accent-mint'
              : clamp >= 70 ? 'text-accent-amber'
              : 'text-accent-rose'
  const strokeColor = clamp >= 90 ? 'var(--ae-success, #22C55E)'
              : clamp >= 70 ? 'var(--ae-warning, #F59E0B)'
              : 'var(--ae-error, #EF4444)'

  // SVG ring: circumference = 2πr, r=72
  const r = 72
  const c = 2 * Math.PI * r
  const offset = c - (clamp / 100) * c

  return (
    <div className="panel panel-b flex flex-col items-center justify-center p-6 text-center">
      <div className="relative">
        <svg width="180" height="180" viewBox="0 0 180 180">
          <circle cx="90" cy="90" r={r} stroke="var(--ae-border-1, rgba(255,255,255,0.06))" strokeWidth="10" fill="none" />
          <circle cx="90" cy="90" r={r} stroke={strokeColor} strokeWidth="10" fill="none"
                  strokeDasharray={c} strokeDashoffset={offset}
                  transform="rotate(-90 90 90)" strokeLinecap="round"
                  style={{ transition: "stroke-dashoffset 0.6s cubic-bezier(0.16, 1, 0.3, 1)" }} />
          <text x="90" y="98" textAnchor="middle" fontSize="34" className="font-display font-bold" fill="var(--ae-text-1, #F4F5F9)">
            {clamp.toFixed(0)}%
          </text>
        </svg>
      </div>
      <div className={`text-[10px] font-mono uppercase tracking-[0.2em] mt-3 ${textTone}`}>Compliance Score</div>
    </div>
  )
}
