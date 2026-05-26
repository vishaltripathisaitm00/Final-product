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
    <div className="panel panel-b space-y-4">
      <h3 className="text-lg font-display font-bold text-ink-hi">Hardening run</h3>
      <div className="space-y-3">
        <div>
          <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Select Profile</label>
          <select className="input cursor-pointer" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={profiles.length === 0}>
            {profiles.length === 0 && <option value="">No profiles loaded</option>}
            {profiles.map(p => (
              <option key={p.id} value={p.id}>{p.name} ({p.version})</option>
            ))}
          </select>
          {loadError && <p className="text-accent-amber text-xs font-mono mt-1">{loadError}</p>}
        </div>
        <div>
          <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Target Nodes</label>
          <input
            className="input"
            placeholder="node-1, node-2, node-3"
            value={nodes}
            onChange={(e) => setNodes(e.target.value)}
          />
        </div>
        <button onClick={launch} className="btn btn-primary w-full justify-center">
          Launch run
        </button>
      </div>
    </div>
  )
}
