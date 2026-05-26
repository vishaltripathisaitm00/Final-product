interface C4DiagramEmbedProps {
  platformId: string;
}

/**
 * C4DiagramEmbed renders system architecture diagrams using LikeC4 schema/svg structures.
 */
export function C4DiagramEmbed({ platformId: _platformId }: C4DiagramEmbedProps) {
  return (
    <div className="panel panel-fx panel-fx-particles flex flex-col p-4 h-full min-h-[220px]">
      <div className="panel-kicker mb-3">SYSTEM C4 ARCHITECTURE MODEL</div>
      <div className="flex-1 rounded-xl bg-black/30 border border-border flex flex-col items-center justify-center p-4 relative overflow-hidden">
        <svg viewBox="0 0 400 220" className="w-full h-full max-h-[160px]">
          <defs>
            <linearGradient id="boxGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(77, 196, 255, 0.15)" />
              <stop offset="100%" stopColor="rgba(140, 111, 255, 0.15)" />
            </linearGradient>
          </defs>

          {/* User boundary */}
          <rect x="10" y="70" width="80" height="60" rx="8" fill="url(#boxGrad)" stroke="var(--border)" strokeWidth="1" />
          <text x="50" y="100" fill="var(--text-primary)" fontSize="10" textAnchor="middle" fontWeight="bold">Operator</text>
          <text x="50" y="115" fill="var(--text-tertiary)" fontSize="8" textAnchor="middle">[Person]</text>

          {/* Aether Web UI Container */}
          <rect x="150" y="20" width="100" height="70" rx="8" fill="url(#boxGrad)" stroke="var(--border)" strokeWidth="1" />
          <text x="200" y="50" fill="var(--text-primary)" fontSize="10" textAnchor="middle" fontWeight="bold">Aether UI</text>
          <text x="200" y="65" fill="var(--text-tertiary)" fontSize="8" textAnchor="middle">React & Vite</text>
          <text x="200" y="78" fill="var(--accent-sky)" fontSize="7" textAnchor="middle">[Container]</text>

          {/* Narada Core Backend Container */}
          <rect x="150" y="130" width="100" height="70" rx="8" fill="url(#boxGrad)" stroke="var(--border)" strokeWidth="1" />
          <text x="200" y="160" fill="var(--text-primary)" fontSize="10" textAnchor="middle" fontWeight="bold">Narada Engine</text>
          <text x="200" y="175" fill="var(--text-tertiary)" fontSize="8" textAnchor="middle">Rust & Axum</text>
          <text x="200" y="188" fill="var(--accent-sky)" fontSize="7" textAnchor="middle">[Container]</text>

          {/* Connectors */}
          <path d="M 90 100 L 150 55" fill="none" stroke="var(--border-focus)" strokeDasharray="3 3" strokeWidth="1" />
          <path d="M 90 100 L 150 165" fill="none" stroke="var(--border-focus)" strokeDasharray="3 3" strokeWidth="1" />
          <path d="M 200 90 L 200 130" fill="none" stroke="var(--accent-primary)" strokeWidth="1.2" />

          {/* Labels */}
          <text x="120" y="70" fill="var(--text-muted)" fontSize="7" textAnchor="middle">Uses</text>
          <text x="220" y="115" fill="var(--text-muted)" fontSize="7" textAnchor="middle">SSE / API</text>
        </svg>

        <div className="absolute top-2 right-2 flex gap-1">
          <button className="p-1 rounded bg-black/60 border border-border text-[9px] font-mono text-ink-muted hover:text-ink-hi transition-colors">
            Interactive view
          </button>
        </div>
      </div>
    </div>
  );
}
