// ui/aether/src/components/hardening/HardeningProgress.tsx — INDRAJĀLA
import { useEffect, useState } from 'react'
import ComplianceScore from './ComplianceScore'

interface StepEvent {
  step_id: string
  status: 'pending' | 'running' | 'passed' | 'failed' | 'rolled_back' | 'skipped'
  progress: number
  compliance_score: number
  message: string
}

interface Props { runId: string }

export default function HardeningProgress({ runId }: Props) {
  const [events, setEvents] = useState<StepEvent[]>([])
  const [score, setScore] = useState(0)

  useEffect(() => {
    const es = new EventSource(`/api/v1/hardening/runs/${runId}/steps`)
    es.onmessage = (ev) => {
      try {
        const e: StepEvent = JSON.parse(ev.data)
        setEvents(prev => {
          const next = [...prev]
          const i = next.findIndex(x => x.step_id === e.step_id)
          if (i >= 0) next[i] = e
          else next.push(e)
          return next
        })
        setScore(e.compliance_score)
      } catch {}
    }
    return () => es.close()
  }, [runId])

  return (
    <div className="grid grid-cols-1 md:grid-cols-[1fr_240px] gap-5">
      <ul className="space-y-2">
        {events.map(e => (
          <li key={e.step_id} className="panel panel-b flex gap-3 items-center py-3.5 px-4 hover:border-line-strong transition-all duration-150">
            <span className={`w-2.5 h-2.5 rounded-full ${badge(e.status)}`} />
            <div className="flex-1 min-w-0">
              <div className="text-ink-hi font-semibold truncate">{e.step_id}</div>
              <div className="text-ink-muted text-xs truncate">{e.message}</div>
            </div>
            <span className="chip text-[9px] px-1.5 py-0.5 shrink-0">{e.status}</span>
          </li>
        ))}
      </ul>
      <ComplianceScore score={score} />
    </div>
  )
}

function badge(s: StepEvent['status']) {
  switch (s) {
    case 'passed':      return 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]'
    case 'failed':
    case 'rolled_back': return 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.4)]'
    case 'running':     return 'bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.4)]'
    case 'skipped':     return 'bg-slate-500'
    default:            return 'bg-slate-600'
  }
}
