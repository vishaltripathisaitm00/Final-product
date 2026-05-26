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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <form onSubmit={submit} className="panel panel-b space-y-3">
        <h3 className="text-lg font-display font-bold text-ink-hi">New SSH connection</h3>
        <input className="input" placeholder="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <div className="grid grid-cols-3 gap-2">
          <input className="col-span-2 input" placeholder="host" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} required />
          <input className="input" type="number" placeholder="port" value={form.port} onChange={(e) => setForm({ ...form, port: Number(e.target.value) })} />
        </div>
        <input className="input" placeholder="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <select className="input cursor-pointer" value={form.auth_type} onChange={(e) => setForm({ ...form, auth_type: e.target.value as AuthType })}>
          <option value="key">Private key</option>
          <option value="password">Password</option>
          <option value="agent">SSH agent</option>
        </select>
        {form.auth_type === 'password' && (
          <input className="input" type="password" placeholder="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        )}
        {form.auth_type === 'key' && (
          <>
            <textarea className="input textarea font-mono text-xs" rows={6} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" value={form.private_key_pem} onChange={(e) => setForm({ ...form, private_key_pem: e.target.value })} />
            <input className="input" type="password" placeholder="passphrase (optional)" value={form.passphrase} onChange={(e) => setForm({ ...form, passphrase: e.target.value })} />
          </>
        )}
        {error && <p className="text-accent-rose text-sm font-mono">{error}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary w-full sm:w-auto">
          {busy ? 'Saving…' : 'Save connection'}
        </button>
      </form>

      <div className="space-y-3">
        <h3 className="text-lg font-display font-bold text-ink-hi">Saved connections</h3>
        {list.length === 0 && <p className="text-ink-muted text-sm italic">No connections configured yet.</p>}
        <div className="flex flex-col gap-2">
          {list.map(c => (
            <div key={c.id} className="panel panel-b flex justify-between items-center gap-3 hover:border-line-strong transition-all duration-150">
              <div className="min-w-0">
                <div className="text-ink-hi font-semibold truncate">{c.name}</div>
                <div className="text-ink-muted font-mono text-xs truncate">{c.username}@{c.host}:{c.port} · <span className="chip text-[9px] px-1.5 py-0.5">{c.auth_type}</span></div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => test(c.id)} className="btn btn-sm btn-ghost">Test</button>
                <button onClick={() => del(c.id)} className="btn btn-sm btn-danger">Delete</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
