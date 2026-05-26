// ui/aether/src/components/hardening/HardeningWizard.tsx — INDRAJĀLA
import { useEffect, useState } from 'react'
import { safeJsonArray } from '@/lib/safe-fetch'

interface Profile { id: string; name: string; version: string; target_os: string[] }

interface Props {
  onLaunch: (profileId: string, nodeIds: string[]) => void
}

export default function HardeningWizard({ onLaunch }: Props) {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [selected, setSelected] = useState<string>('')
  const [nodes, setNodes] = useState<string>('')
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    safeJsonArray<Profile>('/api/v1/hardening/profiles').then((list) => {
      if (cancelled) return
      setProfiles(list)
      if (list[0]) setSelected(list[0].id)
      if (list.length === 0) setLoadError('No profiles available (backend offline?)')
    })
    return () => { cancelled = true }
  }, [])

  function launch() {
    const ids = nodes.split(',').map(s => s.trim()).filter(Boolean)
    if (!selected || ids.length === 0) return
    onLaunch(selected, ids)
  }

  return (
    <div className="bg-slate-900/60 rounded-lg p-4 space-y-3">
      <h3 className="text-lg font-semibold text-slate-100">Hardening run</h3>
      <select className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={profiles.length === 0}>
        {profiles.length === 0 && <option value="">No profiles loaded</option>}
        {profiles.map(p => (
          <option key={p.id} value={p.id}>{p.name} ({p.version})</option>
        ))}
      </select>
      {loadError && <p className="text-amber-400 text-xs">{loadError}</p>}
      <input
        className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100"
        placeholder="node-1, node-2, node-3"
        value={nodes}
        onChange={(e) => setNodes(e.target.value)}
      />
      <button onClick={launch} className="px-4 py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white">
        Launch run
      </button>
    </div>
  )
}
