// ui/aether/src/components/terminal/SessionPicker.tsx — INDRAJĀLA
//! "New session" modal — pick a saved SSH connection + node id + platform.
//! Submits to /api/v1/terminal/sessions and inserts a tab into the store.

import { useEffect, useState } from "react";
import { safeJsonArray } from "@/lib/safe-fetch";
import { classifyRisk, useTerminalStore, type TerminalTab } from "@/lib/terminal-store";

interface SshRecord {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
}

export default function SessionPicker() {
  const open       = useTerminalStore((s) => s.pickerOpen);
  const close      = useTerminalStore((s) => s.togglePicker);
  const upsertTab  = useTerminalStore((s) => s.upsertTab);
  const setActive  = useTerminalStore((s) => s.setActive);

  const [conns, setConns]   = useState<SshRecord[]>([]);
  const [sshId, setSshId]   = useState<string>("");
  const [node, setNode]     = useState("");
  const [platform, setPlat] = useState("kubernetes");
  const [busy, setBusy]     = useState(false);
  const [error, setError]   = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    safeJsonArray<SshRecord>("/api/v1/ssh/connections").then((list) => {
      setConns(list);
      if (list[0]) setSshId(list[0].id);
    });
  }, [open]);

  if (!open) return null;

  async function submit() {
    setError(null);
    if (!sshId || !node.trim()) { setError("SSH connection and node id are required"); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/v1/terminal/sessions", {
        method:  "POST",
        headers: { "content-type": "application/json" },
        body:    JSON.stringify({ ssh_connection_id: sshId, node_id: node.trim(), platform }),
      });
      if (!r.ok) { setError(await r.text() || `HTTP ${r.status}`); return; }
      const { session_id } = await r.json() as { session_id: string };
      const conn = conns.find((c) => c.id === sshId);
      const tab: TerminalTab = {
        id: session_id,
        label: `${conn?.username ?? "root"}@${conn?.host ?? node}`,
        sshConnectionId: sshId,
        nodeId: node.trim(),
        platform,
        status: "connecting",
        risk: classifyRisk(platform),
        updatedAt: new Date().toISOString(),
        latencyMs: null,
      };
      upsertTab(tab);
      setActive(session_id);
      setNode("");
      close(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3">
        <h2 className="text-lg font-semibold text-slate-100">New SSH session</h2>

        <label className="block">
          <span className="text-xs text-slate-400">Saved connection</span>
          <select
            value={sshId} onChange={(e) => setSshId(e.target.value)}
            disabled={conns.length === 0}
            className="w-full mt-1 bg-slate-950/60 border border-slate-700 rounded-sm px-3 py-2 text-slate-100"
          >
            {conns.length === 0 && <option value="">No saved connections — add one first</option>}
            {conns.map((c) => (
              <option key={c.id} value={c.id}>{c.name} — {c.username}@{c.host}:{c.port}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-xs text-slate-400">Node id</span>
          <input
            value={node} onChange={(e) => setNode(e.target.value)} autoFocus
            placeholder="node-1.prod.local"
            className="w-full mt-1 bg-slate-950/60 border border-slate-700 rounded-sm px-3 py-2 text-slate-100"
          />
        </label>

        <label className="block">
          <span className="text-xs text-slate-400">Platform</span>
          <select
            value={platform} onChange={(e) => setPlat(e.target.value)}
            className="w-full mt-1 bg-slate-950/60 border border-slate-700 rounded-sm px-3 py-2 text-slate-100"
          >
            <option value="kubernetes">Kubernetes</option>
            <option value="openshift">OpenShift</option>
            <option value="eks">EKS</option>
            <option value="gke">GKE</option>
            <option value="aks">AKS</option>
            <option value="bare-metal">Bare metal</option>
          </select>
        </label>

        {error && <p className="text-rose-400 text-xs">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={() => close(false)}
                  className="px-4 py-2 rounded-sm bg-slate-800 hover:bg-slate-700 text-slate-200">
            Cancel
          </button>
          <button onClick={submit} disabled={busy || !sshId || !node.trim()}
                  className="px-4 py-2 rounded-sm bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white">
            {busy ? "Opening…" : "Open session"}
          </button>
        </div>
      </div>
    </div>
  );
}
