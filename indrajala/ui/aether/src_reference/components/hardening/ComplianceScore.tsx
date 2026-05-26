// ui/aether/src/components/hardening/ComplianceScore.tsx — INDRAJĀLA
interface Props { score: number }

export default function ComplianceScore({ score }: Props) {
  const clamp = Math.max(0, Math.min(100, score))
  const tone = clamp >= 90 ? 'text-emerald-300 border-emerald-500/40'
              : clamp >= 70 ? 'text-amber-300 border-amber-500/40'
              : 'text-rose-300 border-rose-500/40'

  // SVG ring: circumference = 2πr, r=72
  const r = 72
  const c = 2 * Math.PI * r
  const offset = c - (clamp / 100) * c

  return (
    <div className={`rounded-2xl border ${tone} bg-slate-900/50 p-4 flex flex-col items-center justify-center`}>
      <svg width="180" height="180" viewBox="0 0 180 180">
        <circle cx="90" cy="90" r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="12" fill="none" />
        <circle cx="90" cy="90" r={r} stroke="currentColor" strokeWidth="12" fill="none"
                strokeDasharray={c} strokeDashoffset={offset}
                transform="rotate(-90 90 90)" strokeLinecap="round" />
        <text x="90" y="98" textAnchor="middle" fontSize="34" fontWeight="700" fill="currentColor">
          {clamp.toFixed(0)}%
        </text>
      </svg>
      <div className="text-xs uppercase tracking-widest text-slate-400 mt-2">Compliance</div>
    </div>
  )
}
