import { motion } from "framer-motion";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { I } from "@/lib/icons";

interface Artifact {
  id: string;
  title: string;
  type: "code" | "markdown" | "diagram" | "text";
  content: string;
  language?: string;
}

interface ArtifactPanelProps {
  artifact: Artifact | null;
  onClose: () => void;
}

/**
 * Resizable right-side Artifact panel for displaying large documents, code files,
 * or diagrams generated during conversation.
 */
export function ArtifactPanel({ artifact, onClose }: ArtifactPanelProps) {
  if (!artifact) return null;

  return (
    <motion.div
      initial={{ x: 400, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 400, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="w-full lg:w-[480px] xl:w-[600px] border-l glass-panel flex flex-col h-full overflow-hidden"
      style={{ borderColor: "var(--border)" }}
    >
      <header
        className="flex items-center justify-between px-4 py-3 border-b"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[rgba(77,196,255,0.1)] text-accent-sky">
            {artifact.type === "code" ? (
              <I.copy width={16} height={16} />
            ) : artifact.type === "diagram" ? (
              <I.net width={16} height={16} />
            ) : (
              <I.oracle width={16} height={16} />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink-hi leading-tight">
              {artifact.title}
            </h3>
            <span className="text-[0.65rem] font-mono text-ink-muted uppercase">
              {artifact.type} {artifact.language ? `· ${artifact.language}` : ""}
            </span>
          </div>
        </div>
        <button
          className="p-1 rounded-lg hover:bg-bg-glass text-ink-muted hover:text-ink-hi transition-colors"
          onClick={onClose}
          aria-label="Close panel"
        >
          <I.close width={16} height={16} />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-6 scrollbar-thin">
        {artifact.type === "diagram" ? (
          <div className="flex items-center justify-center min-h-[300px] border border-dashed rounded-2xl p-4 bg-black/20" style={{ borderColor: "var(--border)" }}>
            {/* Inline SVG rendering or fall back to code block representation */}
            {artifact.content.startsWith("<svg") ? (
              <div
                className="w-full h-full flex items-center justify-center"
                dangerouslySetInnerHTML={{ __html: artifact.content }}
              />
            ) : (
              <pre className="text-xs font-mono text-ink-muted">{artifact.content}</pre>
            )}
          </div>
        ) : (
          <div className="prose prose-invert max-w-none text-sm text-ink-muted leading-relaxed">
            <MarkdownRenderer content={artifact.content} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
