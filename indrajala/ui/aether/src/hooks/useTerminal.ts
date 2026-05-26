import { useCallback, useRef } from "react";

export interface TerminalHandle {
  /** Write a string to the terminal output buffer. */
  write: (data: string) => void;
  /** Clear the terminal viewport. */
  clear: () => void;
  /** Resize the terminal to the given dimensions. */
  resize: (cols: number, rows: number) => void;
  /** Focus the terminal input. */
  focus: () => void;
}

/**
 * useTerminal — imperative handle for driving an xterm.js Terminal instance.
 *
 * Usage:
 *   const { ref, terminal } = useTerminal();
 *   <div ref={ref} />
 *   terminal.write("Hello\r\n");
 */
export function useTerminal() {
  const termRef = useRef<import("@xterm/xterm").Terminal | null>(null);

  const attach = useCallback((term: import("@xterm/xterm").Terminal | null) => {
    termRef.current = term;
  }, []);

  const handle: TerminalHandle = {
    write: (data) => termRef.current?.write(data),
    clear: () => termRef.current?.clear(),
    resize: (cols, rows) => termRef.current?.resize(cols, rows),
    focus: () => termRef.current?.focus(),
  };

  return { attach, terminal: handle };
}
