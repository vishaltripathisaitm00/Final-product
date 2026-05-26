// ui/aether/src/components/terminal/PasteGuardDialog.tsx — INDRAJĀLA
//! Multi-line paste guard.
//!
//! Without this, an operator who copies a long block (or, worse, a hostile
//! page with hidden newlines and a `rm -rf /` payload) can paste many commands
//! into a prod shell in one keystroke. This is the same pattern used by
//! CyberArk, Teleport, and AWS Systems Manager.
//!
//! Shown only when the paste contains at least one `\n` AND `pasteGuardEnabled`
//! is on (default true; togglable in Settings).

interface Props {
  open: boolean;
  preview: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function PasteGuardDialog({ open, preview, onConfirm, onCancel }: Props) {
  if (!open) return null;
  const lines = preview.split(/\r?\n/);
  const head = lines.slice(0, 8);
  const more = lines.length > head.length ? lines.length - head.length : 0;
  const hasDangerous = /\brm\s+-rf\s+\/|mkfs\.|dd\s+if=|:\(\)\{\s*:\|:&\s*\};:/.test(preview);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
      <div className={`w-full max-w-2xl rounded-xl border-2 p-5 ${hasDangerous ? "border-rose-500 bg-rose-950/40" : "border-amber-500 bg-amber-950/30"}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Confirm multi-line paste — {lines.length} lines
          </h2>
          {hasDangerous && (
            <span className="text-xs uppercase tracking-wider text-rose-200 font-semibold bg-rose-600/40 px-2 py-0.5 rounded-sm">
              Dangerous pattern
            </span>
          )}
        </div>
        <p className="text-sm text-slate-300 mt-2">
          You're about to paste {lines.length} lines into the live shell. Review them carefully.
        </p>
        <pre className="mt-3 max-h-56 overflow-auto bg-slate-950/80 border border-slate-700 rounded-sm p-3 text-xs font-mono text-slate-100 whitespace-pre">
{head.join("\n")}{more > 0 ? `\n… (${more} more lines hidden)` : ""}
        </pre>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onCancel}
                  className="px-4 py-2 rounded-sm bg-slate-800 hover:bg-slate-700 text-slate-200">
            Cancel
          </button>
          <button onClick={onConfirm}
                  className={`px-4 py-2 rounded-sm text-white ${hasDangerous ? "bg-rose-600 hover:bg-rose-500" : "bg-amber-600 hover:bg-amber-500"}`}>
            Paste anyway
          </button>
        </div>
      </div>
    </div>
  );
}
