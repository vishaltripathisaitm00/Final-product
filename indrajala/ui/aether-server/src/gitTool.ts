// ui/aether-server/src/gitTool.ts — SNE §7 GitOps (lite)
//
// Shells out to the system `git` binary. No new npm dependency.
// Operates on the SpecStore root (typically `~/.local/share/indrajala` or
// `/var/lib/indrajala`) — each successful commit replaces the
// `.commit.pending` markers with a real SHA in the meta.json.

import { exec as execCb } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { getSpecStore } from "./specStore.js";

const exec = promisify(execCb);

export interface GitCommitResult {
  ok: boolean;
  repo_dir: string;
  initialized: boolean;
  commit_sha?: string;
  message?: string;
  files_changed?: number;
  remote_pushed?: boolean;
  push_output?: string;
  warning?: string;
  error?: string;
  pull_request_url?: string;
}

async function runGit(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string; code: number }> {
  try {
    const cmd = `git ${args.map((a) => JSON.stringify(a)).join(" ")}`;
    const { stdout, stderr } = await exec(cmd, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    return { stdout: stdout.toString(), stderr: stderr.toString(), code: 0 };
  } catch (err) {
    const e = err as { stdout?: Buffer | string; stderr?: Buffer | string; code?: number };
    return {
      stdout: typeof e.stdout === "string" ? e.stdout : e.stdout?.toString() ?? "",
      stderr: typeof e.stderr === "string" ? e.stderr : e.stderr?.toString() ?? "",
      code: typeof e.code === "number" ? e.code : 1,
    };
  }
}

/**
 * Commit pending spec entries. Initializes the git repo on first call
 * (so the operator never has to). When `push:true` and a `remote_url`
 * is configured (or already in the repo's remotes), also pushes to
 * `origin <branch>`.
 */
export async function gitCommitSpecFolder(opts: {
  message?: string;
  push?: boolean;
  remote_url?: string;
  branch?: string;
  author_name?: string;
  author_email?: string;
  open_pr?: boolean;
  pr_base?: string;
  pr_body?: string;
} = {}): Promise<GitCommitResult> {
  const repo = (getSpecStore() as unknown as { root: string }).root;
  if (!existsSync(repo)) {
    return { ok: false, repo_dir: repo, initialized: false, error: "spec_root_missing" };
  }
  const branch = opts.branch ?? "main";

  // Verify git is on PATH.
  const { code: gitOk } = await runGit(repo, ["--version"]);
  if (gitOk !== 0) {
    return { ok: false, repo_dir: repo, initialized: false, error: "git_binary_unavailable", warning: "Install git on the BFF host or run inside a container that ships git." };
  }

  // Init if needed.
  const gitDir = join(repo, ".git");
  const initialized = !existsSync(gitDir);
  if (initialized) {
    await runGit(repo, ["init", "-q", "-b", branch]);
    await runGit(repo, ["config", "user.name", opts.author_name ?? "INDRAJĀLA SNE"]);
    await runGit(repo, ["config", "user.email", opts.author_email ?? "sne@indrajala.local"]);
    // .gitignore for things we never want under version control.
    const gi = join(repo, ".gitignore");
    if (!existsSync(gi)) {
      writeFileSync(gi, ["*.db", "*.db-shm", "*.db-wal", "lmdb/", "managed-prerequisites/", "master.key", "mail/", "reports/", ""].join("\n"), { mode: 0o600 });
    }
  }

  // Stage only the `spec/` tree — never the SQLite/LMDB stores.
  const specDir = join(repo, "spec");
  if (!existsSync(specDir)) {
    return { ok: false, repo_dir: repo, initialized, error: "no_spec_entries" };
  }
  await runGit(repo, ["add", "spec"]);
  if (existsSync(join(repo, ".gitignore"))) {
    await runGit(repo, ["add", ".gitignore"]);
  }
  const statusRes = await runGit(repo, ["status", "--porcelain"]);
  if (!statusRes.stdout.trim()) {
    return { ok: true, repo_dir: repo, initialized, message: "no_changes", files_changed: 0 };
  }
  const filesChanged = statusRes.stdout.trim().split(/\r?\n/).length;

  const msg = opts.message ?? `[SNE] auto-commit ${new Date().toISOString()}`;
  const commitRes = await runGit(repo, ["commit", "-m", msg, "--no-gpg-sign"]);
  if (commitRes.code !== 0) {
    return { ok: false, repo_dir: repo, initialized, error: "commit_failed", message: commitRes.stderr || commitRes.stdout };
  }
  const shaRes = await runGit(repo, ["rev-parse", "HEAD"]);
  const sha = shaRes.stdout.trim();

  // Replace .commit.pending markers with the SHA and stamp meta.json.
  await rewritePendingMarkers(specDir, sha);

  let pushed = false;
  let pushOutput = "";
  let prUrl: string | undefined;
  if (opts.push) {
    if (opts.remote_url) {
      const remotes = await runGit(repo, ["remote"]);
      if (!remotes.stdout.split(/\r?\n/).includes("origin")) {
        await runGit(repo, ["remote", "add", "origin", opts.remote_url]);
      } else {
        await runGit(repo, ["remote", "set-url", "origin", opts.remote_url]);
      }
    }
    const pushRes = await runGit(repo, ["push", "-u", "origin", branch]);
    pushed = pushRes.code === 0;
    pushOutput = (pushRes.stderr || pushRes.stdout).trim();

    // SNE §7 — open a PR via the `gh` CLI when available + a GitHub remote
    // is configured. Graceful no-op otherwise.
    if (pushed && opts.open_pr) {
      prUrl = await maybeOpenGithubPr(repo, branch, msg, opts.pr_base ?? "main", opts.pr_body);
    }
  }

  return {
    ok: true,
    repo_dir: repo,
    initialized,
    commit_sha: sha,
    message: msg,
    files_changed: filesChanged,
    remote_pushed: pushed,
    push_output: opts.push ? pushOutput : undefined,
    pull_request_url: prUrl,
  };
}

async function maybeOpenGithubPr(repo: string, headBranch: string, title: string, baseBranch: string, body?: string): Promise<string | undefined> {
  // Detect gh
  try {
    const { code } = await runCmd(repo, "gh", ["--version"]);
    if (code !== 0) return undefined;
  } catch { return undefined; }

  // Detect GitHub remote
  const { stdout: remoteUrl } = await runGit(repo, ["remote", "get-url", "origin"]);
  if (!/github\.com[:/]/.test(remoteUrl)) return undefined;

  const prTitle = title.startsWith("[SNE]") ? title : `[SNE] ${title}`;
  const prBody = body ?? "Automated commit from INDRAJĀLA Sovereign Neural Engine.\n\nGenerated against the spec-folder snapshot of cluster operations.";
  const { stdout, code } = await runCmd(repo, "gh", [
    "pr", "create",
    "--head", headBranch,
    "--base", baseBranch,
    "--title", prTitle,
    "--body", prBody,
  ]);
  if (code !== 0) return undefined;
  const trimmed = stdout.trim().split(/\r?\n/).reverse().find((line) => line.startsWith("https://"));
  return trimmed;
}

async function runCmd(cwd: string, cmd: string, args: string[]): Promise<{ stdout: string; stderr: string; code: number }> {
  try {
    const escaped = `${cmd} ${args.map((a) => JSON.stringify(a)).join(" ")}`;
    const { stdout, stderr } = await exec(escaped, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    return { stdout: stdout.toString(), stderr: stderr.toString(), code: 0 };
  } catch (err) {
    const e = err as { stdout?: Buffer | string; stderr?: Buffer | string; code?: number };
    return {
      stdout: typeof e.stdout === "string" ? e.stdout : e.stdout?.toString() ?? "",
      stderr: typeof e.stderr === "string" ? e.stderr : e.stderr?.toString() ?? "",
      code: typeof e.code === "number" ? e.code : 1,
    };
  }
}

async function rewritePendingMarkers(specDir: string, sha: string): Promise<void> {
  // Walk every <platform>/<folder>/ and stamp meta.json.commit_sha plus
  // remove .commit.pending. Best-effort; one bad entry doesn't fail the
  // whole commit.
  const platformDirs = readdirSync(specDir).filter((p) => statSync(join(specDir, p)).isDirectory());
  for (const p of platformDirs) {
    const pdir = join(specDir, p);
    const entries = readdirSync(pdir).filter((e) => statSync(join(pdir, e)).isDirectory());
    for (const e of entries) {
      const meta = join(pdir, e, "meta.json");
      const pending = join(pdir, e, ".commit.pending");
      try {
        if (existsSync(meta)) {
          const obj = JSON.parse(readFileSync(meta, "utf8"));
          if (!obj.commit_sha) {
            obj.commit_sha = sha;
            writeFileSync(meta, `${JSON.stringify(obj, null, 2)}\n`, { mode: 0o600 });
          }
        }
        if (existsSync(pending)) {
          // Replace marker content with the SHA, keep the file as proof.
          writeFileSync(pending, `committed\n${sha}\n${new Date().toISOString()}\n`, { mode: 0o600 });
        }
      } catch { /* skip bad entry */ }
    }
  }
  // Silence unused-import warning.
  void dirname;
}
