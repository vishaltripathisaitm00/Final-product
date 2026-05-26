// ui/aether/src/components/terminal/NaradaCommandBar.tsx — INDRAJĀLA
import { useState } from 'react'

interface Props {
  sessionId?: string
  nodeId?: string
  platform?: string
  onIntent: (intent: any, danger: any) => void
}

export default function NaradaCommandBar({ sessionId, nodeId, platform, onIntent }: Props) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [danger, setDanger] = useState<any | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!input.trim() || busy) return
    setBusy(true)
    try {
      const r = await fetch('/api/v1/narada/intent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ input, session_id: sessionId, node_id: nodeId, platform }),
      })
      const data = await r.json()
      setDanger(data.danger)
      onIntent(data.intent, data.danger)
    } finally {
      setBusy(false)
    }
  }

  const tone = danger?.level === 'critical' ? 'border-rose-500 text-rose-200'
            : danger?.level === 'high'     ? 'border-amber-500 text-amber-200'
            : danger?.level === 'medium'   ? 'border-yellow-500 text-yellow-200'
            : 'border-slate-700 text-slate-200'

  return (
    <form onSubmit={submit} className="flex gap-2 items-center mt-2">
      <input
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        className={`flex-1 bg-slate-950/70 border rounded-sm px-3 py-2 ${tone}`}
        placeholder="Ask NĀRADA: e.g. ‘harden node-3 with cis_ubuntu2204’"
      />
      <button
        type="submit"
        disabled={busy}
        className="px-4 py-2 rounded-sm bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white"
      >
        {busy ? '…' : 'Run'}
      </button>
      {danger && (
        <span className={`text-xs ${tone} px-2`}>
          {danger.level.toUpperCase()} — {danger.reason}
        </span>
      )}
    </form>
  )
}
