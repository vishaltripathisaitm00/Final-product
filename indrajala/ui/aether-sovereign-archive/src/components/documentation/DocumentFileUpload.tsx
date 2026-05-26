import { useCallback, useRef, useState } from "react";
import { Button, cn } from "@/components/ui";
import { I } from "@/lib/icons";

interface DocumentFileUploadProps {
  value: File | null;
  onChange: (file: File | null) => void;
  maxSize?: number;
  acceptedExtensions?: string[];
}

function fileExtension(file: File): string {
  const ext = file.name.split(".").pop();
  return ext ? `.${ext.toLowerCase()}` : "";
}

function validateFile(file: File, maxSize: number, acceptedExtensions: string[]): string | null {
  if (file.size > maxSize) return `File is larger than ${(maxSize / (1024 * 1024)).toFixed(0)}MB.`;
  if (acceptedExtensions.length > 0 && !acceptedExtensions.includes(fileExtension(file))) {
    return `Unsupported file type. Accepted: ${acceptedExtensions.join(", ")}`;
  }
  return null;
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * TypeScript adaptation of `gui-repo/shadcn-file-upload/src/FileUpload.jsx`.
 * Keeps the source component's validation/drop/list/remove flow, replacing
 * `react-dropzone` with browser drag events so AETHER stays air-gapped safe.
 */
export function DocumentFileUpload({
  value,
  onChange,
  maxSize = 20 * 1024 * 1024,
  acceptedExtensions = [".pdf", ".doc", ".docx", ".pptx", ".xlsx", ".md", ".markdown", ".txt", ".png", ".jpg", ".jpeg"],
}: DocumentFileUploadProps) {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const choose = useCallback((file: File | null | undefined) => {
    if (!file) return;
    const validationError = validateFile(file, maxSize, acceptedExtensions);
    setError(validationError);
    if (!validationError) onChange(file);
  }, [acceptedExtensions, maxSize, onChange]);

  const remove = () => {
    setError(null);
    onChange(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="flex flex-col gap-3">
      {!value && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            choose(event.dataTransfer.files?.[0]);
          }}
          className={cn(
            "flex min-h-[168px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
            dragActive ? "holo-border bg-accent-sky/10" : error ? "border-accent-rose/60" : "border-line hover:border-line-strong hover:bg-bg-glass",
          )}
        >
          <I.attach width={28} height={28} className={dragActive ? "text-accent-sky" : "text-ink-muted"} />
          <span className="font-display text-sm font-semibold text-ink-hi">
            {dragActive ? "Release to upload" : "Select or drag and drop your document here"}
          </span>
          <span className="text-xs text-ink-muted">
            PDF, DOCX, PPTX, XLSX, Markdown, TXT, images up to {Math.round(maxSize / (1024 * 1024))}MB
          </span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(event) => choose(event.target.files?.[0])}
        accept={acceptedExtensions.join(",")}
      />
      {value && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg-glass px-3 py-3 shadow-lift-1">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line-hair bg-bg-deep/60 font-mono text-[10px] uppercase text-accent-sky">
              {fileExtension(value).replace(".", "") || "file"}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-ink-hi">{value.name}</span>
              <span className="block text-xs text-ink-muted">{humanSize(value.size)}</span>
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={remove} aria-label="Remove file">
            <I.close width={14} height={14} />
          </Button>
        </div>
      )}
      {error && <p className="text-xs font-medium text-accent-rose">{error}</p>}
    </div>
  );
}
