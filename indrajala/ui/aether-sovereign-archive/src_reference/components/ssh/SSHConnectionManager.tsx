// ui/aether/src/components/ssh/SSHConnectionManager.tsx — INDRAJĀLA
import { useEffect, useState } from 'react'
import { safeJsonArray } from '@/lib/safe-fetch'

type AuthType = 'password' | 'key' | 'agent'

interface SshRecord {
  id: string
  name: string
  host: string
  port: number
  username: string
  auth_type: AuthType
  last_used: string | null
}

interface SshForm {
  name: string
  host: string
  port: number
  username: string
  auth_type: AuthType
  password: string
  private_key_pem: string
  passphrase: string
}

const empty: SshForm = {
  name: '',
  host: '',
  port: 22,
  username: 'root',
  auth_type: 'key',
  password: '',
  private_key_pem: '',
  passphrase: '',
}

export default function SSHConnectionManager() {
  const [list, setList] = useState<SshRecord[]>([])
  const [form, setForm] = useState<SshForm>(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    setList(await safeJsonArray<SshRecord>('/api/v1/ssh/connections'))
  }
  useEffect(() => { refresh() }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/v1/ssh/connections', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!r.ok) { setError(await r.text()); return }
      setForm(empty)
      refresh()
    } finally { setBusy(false) }
  }

  async function del(id: string) {
    await fetch(`/api/v1/ssh/connections/${id}`, { method: 'DELETE' })
    refresh()
  }
  async function test(id: string) {
    const r = await fetch(`/api/v1/ssh/connections/${id}/test`, { method: 'POST' })
    const data = await r.json()
    alert(`${data.success ? 'OK' : 'FAIL'} – ${data.latency_ms} ms${data.error ? '\n' + data.error : ''}`)
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <form onSubmit={submit} className="space-y-3 bg-slate-900/60 rounded-lg p-4">
        <h3 className="text-lg font-semibold text-slate-100">New SSH connection</h3>
        <input className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" placeholder="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <div className="grid grid-cols-3 gap-2">
          <input className="col-span-2 bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" placeholder="host" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} required />
          <input className="bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" type="number" placeholder="port" value={form.port} onChange={(e) => setForm({ ...form, port: Number(e.target.value) })} />
        </div>
        <input className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" placeholder="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <select className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" value={form.auth_type} onChange={(e) => setForm({ ...form, auth_type: e.target.value as AuthType })}>
          <option value="key">Private key</option>
          <option value="password">Password</option>
          <option value="agent">SSH agent</option>
        </select>
        {form.auth_type === 'password' && (
          <input className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" type="password" placeholder="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        )}
        {form.auth_type === 'key' && (
          <>
            <textarea className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100 font-mono text-xs" rows={6} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" value={form.private_key_pem} onChange={(e) => setForm({ ...form, private_key_pem: e.target.value })} />
            <input className="w-full bg-slate-950/60 border border-slate-700 rounded px-3 py-2 text-slate-100" type="password" placeholder="passphrase (optional)" value={form.passphrase} onChange={(e) => setForm({ ...form, passphrase: e.target.value })} />
          </>
        )}
        {error && <p className="text-rose-400 text-sm">{error}</p>}
        <button type="submit" disabled={busy} className="px-4 py-2 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white">
          {busy ? 'Saving…' : 'Save'}
        </button>
      </form>

      <div className="space-y-2">
        <h3 className="text-lg font-semibold text-slate-100">Saved connections</h3>
        {list.length === 0 && <p className="text-slate-400 text-sm">No connections yet.</p>}
        {list.map(c => (
          <div key={c.id} className="flex justify-between items-center bg-slate-900/60 rounded-lg p-3">
            <div>
              <div className="text-slate-100 font-medium">{c.name}</div>
              <div className="text-slate-400 text-xs">{c.username}@{c.host}:{c.port} ({c.auth_type})</div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => test(c.id)} className="text-xs px-3 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-100">Test</button>
              <button onClick={() => del(c.id)} className="text-xs px-3 py-1 rounded bg-rose-700/70 hover:bg-rose-600 text-slate-100">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
