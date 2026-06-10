/* ───────────────────────────────────────────────────────────────────────────
 * Code Interpreter — run code, return results (Claude/ChatGPT-class).
 * ───────────────────────────────────────────────────────────────────────────
 * Executes a code snippet (python / node / bash) in an isolated temp directory
 * with a wall-clock timeout and bounded output, then returns stdout/stderr so
 * the agent can compute, analyse data, and reason over real results inline.
 *
 * Sovereign + on-prem: runs on the operator's own machine (Jupyter-grade). Hard
 * guards: per-run temp dir (auto-cleaned), timeout, output cap, and a denylist
 * for obviously destructive shell patterns when language=bash.
 * ─────────────────────────────────────────────────────────────────────────── */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as crypto from "node:crypto";

const pexec = promisify(execFile);

export type CodeLang = "python" | "node" | "bash";

export interface CodeResult {
  ok: boolean;
  language: CodeLang;
  stdout: string;
  stderr: string;
  exit_code: number;
  elapsed_ms: number;
  error?: string;
}

const MAX_OUTPUT = 200_000; // chars returned to the model
const DEFAULT_TIMEOUT = 25_000;

// Block the most obviously destructive shell — code-interpreter, not a root shell.
// No trailing \b — many destructive patterns end in non-word chars (e.g. "/").
const BASH_DENY = /(rm\s+-rf\s+\/(?!tmp)|mkfs|dd\s+if=|:\(\)\s*\{\s*:|shutdown|reboot|init\s+0|>\s*\/dev\/sd|chmod\s+-R\s+777\s+\/|\|\s*(sudo\s+)?(bash|sh)\b)/i;

function langCmd(lang: CodeLang, file: string): { bin: string; args: string[] } {
  switch (lang) {
    case "python": return { bin: "python3", args: [file] };
    case "node":   return { bin: "node", args: [file] };
    case "bash":   return { bin: "bash", args: [file] };
  }
}
const EXT: Record<CodeLang, string> = { python: "py", node: "js", bash: "sh" };

export async function runCode(language: CodeLang, code: string, timeoutMs = DEFAULT_TIMEOUT): Promise<CodeResult> {
  const t0 = Date.now();
  const base = (l: Partial<CodeResult> = {}): CodeResult => ({
    ok: false, language, stdout: "", stderr: "", exit_code: 1, elapsed_ms: Date.now() - t0, ...l,
  });

  if (!code || !code.trim()) return base({ error: "empty code" });
  if (language === "bash" && BASH_DENY.test(code)) {
    return base({ error: "blocked: destructive shell pattern", stderr: "Refused — this looks destructive (rm -rf /, mkfs, fork bomb, pipe-to-shell, etc.)." });
  }

  const dir = path.join(os.tmpdir(), `ij-code-${crypto.randomBytes(6).toString("hex")}`);
  const file = path.join(dir, `main.${EXT[language]}`);
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, code, "utf8");
    const { bin, args } = langCmd(language, file);
    try {
      const { stdout, stderr } = await pexec(bin, args, {
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        cwd: dir,
        env: { ...process.env, PYTHONUNBUFFERED: "1", NODE_NO_WARNINGS: "1" },
      });
      return base({ ok: true, exit_code: 0, stdout: stdout.slice(0, MAX_OUTPUT), stderr: stderr.slice(0, 8000) });
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string; code?: number; killed?: boolean; message?: string };
      const timedOut = err.killed || /timed? ?out/i.test(err.message || "");
      return base({
        ok: false,
        exit_code: typeof err.code === "number" ? err.code : 1,
        stdout: (err.stdout || "").slice(0, MAX_OUTPUT),
        stderr: ((err.stderr || err.message || "") + (timedOut ? `\n[killed: exceeded ${timeoutMs}ms]` : "")).slice(0, 8000),
        error: timedOut ? "timeout" : "runtime_error",
      });
    }
  } catch (e) {
    return base({ error: (e as Error).message });
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
