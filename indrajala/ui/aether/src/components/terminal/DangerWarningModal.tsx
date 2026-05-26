// ui/aether/src/components/terminal/DangerWarningModal.tsx — INDRAJĀLA
interface Props {
  open: boolean
  level: string
  reason: string
  approvalId: string
  onApprove: () => void
  onReject: () => void
}

export default function DangerWarningModal({ open, level, reason, approvalId, onApprove, onReject }: Props) {
  if (!open) return null
  const tint =
    level === 'critical' ? 'border-rose-500 bg-rose-950/40'
    : level === 'high'   ? 'border-amber-500 bg-amber-950/40'
    : 'border-yellow-500 bg-yellow-950/40'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
      <div className={`max-w-lg w-full rounded-lg border-2 p-6 ${tint}`}>
        <h2 className="text-xl font-semibold text-white">
          {level.toUpperCase()} risk action intercepted
        </h2>
        <p className="text-slate-200 mt-3 leading-relaxed">{reason}</p>
        {approvalId && (
          <p className="text-xs text-slate-400 mt-2">Approval ID: {approvalId}</p>
        )}
        <div className="flex justify-end gap-2 mt-6">
          <button
            onClick={onReject}
            className="px-4 py-2 rounded-sm bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Cancel
          </button>
          <button
            onClick={onApprove}
            className="px-4 py-2 rounded-sm bg-rose-600 hover:bg-rose-500 text-white"
          >
            Approve & Execute
          </button>
        </div>
      </div>
    </div>
  )
}
