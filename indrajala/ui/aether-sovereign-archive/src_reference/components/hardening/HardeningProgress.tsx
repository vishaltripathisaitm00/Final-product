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
    <div className="grid grid-cols-1 md:grid-cols-[1fr_240px] gap-6">
      <ul className="space-y-2">
        {events.map(e => (
          <li key={e.step_id} className="flex gap-3 items-center bg-slate-900/60 rounded p-3">
            <span className={`w-3 h-3 rounded-full ${badge(e.status)}`} />
            <div className="flex-1">
              <div className="text-slate-100 font-medium">{e.step_id}</div>
              <div className="text-slate-400 text-xs">{e.message}</div>
            </div>
            <span className="text-xs text-slate-300 uppercase">{e.status}</span>
          </li>
        ))}
      </ul>
      <ComplianceScore score={score} />
    </div>
  )
}

function badge(s: StepEvent['status']) {
  switch (s) {
    case 'passed':      return 'bg-emerald-500'
    case 'failed':
    case 'rolled_back': return 'bg-rose-500'
    case 'running':     return 'bg-amber-400 animate-pulse'
    case 'skipped':     return 'bg-slate-500'
    default:            return 'bg-slate-600'
  }
}
