// ui/aether-server/src/email.ts — INDRAJĀLA
//
// Nodemailer wrapper for outbound mail. Approval requests, major-incident
// alerts, and on-demand reports all funnel through `sendMail()`.
//
// Configuration is purely env-driven so the BFF can be deployed alongside
// any SMTP provider without code changes:
//
//   INDRAJALA_SMTP_HOST          (required to enable email)
//   INDRAJALA_SMTP_PORT          default 587
//   INDRAJALA_SMTP_USER          username
//   INDRAJALA_SMTP_PASS          password / app token
//   INDRAJALA_SMTP_FROM          From: header. Default "no-reply@indrajala.local"
//   INDRAJALA_SMTP_SECURE        "true" forces TLS-on-connect (port 465 typically)
//
// If host is unset, `sendMail()` falls into a dry-run mode that records
// the message to /tmp so the rest of the product (approval/incident flow)
// remains testable without an SMTP account.

import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

// ─── Persisted config ────────────────────────────────────────────────────────
//
// Stored on disk so the operator can configure SMTP via the UI without
// setting env vars. Env vars still override when present, which is the
// usual deploy-time / secret-manager pattern.

const SMTP_CONFIG_DIR = resolve(process.env.AETHER_RUNTIME_DIR ?? ".aether-runtime");
const SMTP_CONFIG_PATH = join(SMTP_CONFIG_DIR, "smtp.json");

export interface SmtpStoredConfig {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  /** Stored cleartext in this single file with 0o600 mode. Move to a real
   *  secret manager when promoting beyond single-host installs. */
  pass?: string;
  from?: string;
  enabled?: boolean;
}

let _cache: SmtpStoredConfig | null = null;

async function readStoredConfig(): Promise<SmtpStoredConfig> {
  if (_cache) return _cache;
  if (!existsSync(SMTP_CONFIG_PATH)) { _cache = {}; return _cache; }
  try {
    const raw = await readFile(SMTP_CONFIG_PATH, "utf8");
    _cache = JSON.parse(raw) as SmtpStoredConfig;
  } catch {
    _cache = {};
  }
  return _cache;
}

export async function getSmtpConfigMasked(): Promise<SmtpStoredConfig & { source: "env" | "stored" | "none" }> {
  if (process.env.INDRAJALA_SMTP_HOST) {
    return {
      host: process.env.INDRAJALA_SMTP_HOST,
      port: Number(process.env.INDRAJALA_SMTP_PORT ?? 587),
      secure: (process.env.INDRAJALA_SMTP_SECURE ?? "").toLowerCase() === "true",
      user: process.env.INDRAJALA_SMTP_USER,
      pass: process.env.INDRAJALA_SMTP_PASS ? "•••" : undefined,
      from: process.env.INDRAJALA_SMTP_FROM,
      enabled: true,
      source: "env",
    };
  }
  const c = await readStoredConfig();
  return {
    host: c.host,
    port: c.port,
    secure: c.secure,
    user: c.user,
    pass: c.pass ? "•••" : undefined,
    from: c.from,
    enabled: c.enabled ?? Boolean(c.host),
    source: c.host ? "stored" : "none",
  };
}

export async function setSmtpConfig(patch: SmtpStoredConfig): Promise<{ ok: boolean; warning?: string }> {
  const current = await readStoredConfig();
  const next: SmtpStoredConfig = { ...current, ...patch };
  // Treat masked "•••" placeholder as "keep existing password".
  if (patch.pass === "•••" || patch.pass === "") next.pass = current.pass;
  // Auto-enable when host is now populated (this is what the operator
  // expects after typing in their SMTP details and hitting Save).
  if (typeof patch.enabled !== "boolean" && next.host) next.enabled = true;
  await mkdir(SMTP_CONFIG_DIR, { recursive: true });
  await writeFile(SMTP_CONFIG_PATH, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  _cache = next;
  _transporter = undefined; // force re-build on next sendMail
  const warning = !next.host
    ? "Host is empty — emails will continue to fall through to /tmp dry-run."
    : !next.enabled
      ? "Stored, but `enabled=false`. Toggle 'Enable real delivery' and save again."
      : undefined;
  return { ok: true, warning };
}

export interface MailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

export interface MailMessage {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  cc?: string | string[];
  attachments?: MailAttachment[];
  /** Tag used for the dry-run filename + audit trail. */
  category?: "approval" | "incident" | "report" | "test" | "other";
}

export interface MailResult {
  ok: boolean;
  transport: "smtp" | "dry-run";
  message_id?: string;
  dry_run_path?: string;
  error?: string;
}

let _transporter: Transporter | null | undefined;

async function resolveSmtpSettings(): Promise<{ host?: string; port: number; secure: boolean; user?: string; pass?: string; from: string; enabled: boolean }> {
  if (process.env.INDRAJALA_SMTP_HOST) {
    return {
      host: process.env.INDRAJALA_SMTP_HOST,
      port: Number(process.env.INDRAJALA_SMTP_PORT ?? 587),
      secure: (process.env.INDRAJALA_SMTP_SECURE ?? "").toLowerCase() === "true",
      user: process.env.INDRAJALA_SMTP_USER,
      pass: process.env.INDRAJALA_SMTP_PASS,
      from: process.env.INDRAJALA_SMTP_FROM ?? "INDRAJĀLA <no-reply@indrajala.local>",
      enabled: true,
    };
  }
  const c = await readStoredConfig();
  return {
    host: c.host,
    port: c.port ?? 587,
    secure: Boolean(c.secure),
    user: c.user,
    pass: c.pass,
    from: c.from ?? "INDRAJĀLA <no-reply@indrajala.local>",
    enabled: c.enabled ?? Boolean(c.host),
  };
}

async function getTransporter(): Promise<{ tx: Transporter | null; from: string }> {
  const s = await resolveSmtpSettings();
  if (_transporter !== undefined) return { tx: _transporter, from: normalizeFrom(s.from, s.user) };
  if (!s.host || !s.enabled) { _transporter = null; return { tx: null, from: normalizeFrom(s.from, s.user) }; }
  // ── TLS sanity ─────────────────────────────────────────────────────
  // Port 465: implicit TLS-on-connect (secure=true is required).
  // Port 587: STARTTLS only — secure MUST be false; requireTLS=true
  //           tells nodemailer to refuse the connection if STARTTLS fails.
  // Port 25:  plain SMTP. Avoid.
  const secure = s.port === 465 ? true : s.port === 587 ? false : Boolean(s.secure);
  const requireTLS = s.port === 587;
  _transporter = nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure,
    requireTLS,
    auth: s.user && s.pass ? { user: s.user, pass: s.pass } : undefined,
    // Surface verifies up the stack so the UI test can show a real error.
    logger: false,
  });
  return { tx: _transporter, from: normalizeFrom(s.from, s.user) };
}

/** Coerce `From` into the RFC-5322 `"Name" <addr>` form nodemailer expects. */
function normalizeFrom(raw: string, fallbackUser?: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return `INDRAJĀLA <${fallbackUser ?? "no-reply@indrajala.local"}>`;
  // Already in `"Name" <addr>` form? Keep it.
  if (/<[^>]+@[^>]+>/.test(trimmed)) return trimmed;
  // Bare email? Wrap with brand.
  if (/^\S+@\S+\.\S+$/.test(trimmed)) return `INDRAJĀLA <${trimmed}>`;
  // `"Name" addr@…` (missing angles) — add them.
  const m = trimmed.match(/^(.*?)\s+(\S+@\S+\.\S+)\s*$/);
  if (m) return `${m[1]!.trim()} <${m[2]}>`;
  return trimmed;
}

export async function emailConfigured(): Promise<boolean> {
  const s = await resolveSmtpSettings();
  return Boolean(s.host && s.enabled);
}

export async function sendMail(msg: MailMessage): Promise<MailResult> {
  const { tx: transporter, from } = await getTransporter();
  if (transporter) {
    try {
      // For test category, verify connectivity first so we get a clean
      // auth / network error before we even build the message.
      if (msg.category === "test") {
        await transporter.verify();
      }
      const info = await transporter.sendMail({
        from,
        to: msg.to,
        cc: msg.cc,
        subject: msg.subject,
        text: msg.text ?? stripHtml(msg.html),
        html: msg.html,
        attachments: msg.attachments,
      });
      return { ok: true, transport: "smtp", message_id: info.messageId };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      // Common SMTP failures translated to plain English so the operator
      // doesn't have to grep the BFF log.
      let hint = raw;
      if (/EAUTH|535|Username and Password not accepted/i.test(raw)) {
        hint = "SMTP auth failed (EAUTH). Gmail requires an APP PASSWORD (16-char token from https://myaccount.google.com/apppasswords) — your normal password will not work.";
      } else if (/ECONNECTION|ETIMEDOUT|EAI_AGAIN/i.test(raw)) {
        hint = "Could not reach the SMTP host. Check host/port and outbound firewall.";
      } else if (/wrong version number|SSL routines/i.test(raw)) {
        hint = "TLS mismatch — port 587 uses STARTTLS (uncheck 'TLS on connect'); port 465 uses TLS-on-connect (check it).";
      } else if (/ENOTFOUND/i.test(raw)) {
        hint = "DNS lookup failed for the SMTP host. Typo in the hostname?";
      }
      return { ok: false, transport: "smtp", error: hint };
    }
  }

  // Dry-run path: write a transcript file so flows are testable offline.
  const dir = "/tmp/indrajala/mail";
  await mkdir(dir, { recursive: true }).catch(() => undefined);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(dir, `${stamp}-${msg.category ?? "other"}.html`);
  const transcript = [
    `<!-- DRY-RUN: SMTP not configured. Set INDRAJALA_SMTP_HOST to deliver. -->`,
    `<!-- To: ${arrayify(msg.to).join(", ")} -->`,
    msg.cc ? `<!-- Cc: ${arrayify(msg.cc).join(", ")} -->` : "",
    `<!-- Subject: ${msg.subject} -->`,
    msg.html,
  ].filter(Boolean).join("\n");
  try {
    await writeFile(file, transcript, { mode: 0o600 });
    if (msg.attachments) {
      for (const att of msg.attachments) {
        await writeFile(join(dir, `${stamp}-${att.filename}`), att.content as Buffer | string, { mode: 0o600 });
      }
    }
    return { ok: true, transport: "dry-run", dry_run_path: file };
  } catch (err) {
    return { ok: false, transport: "dry-run", error: err instanceof Error ? err.message : String(err) };
  }
}

function arrayify(v: string | string[]): string[] {
  return Array.isArray(v) ? v : [v];
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+\n/g, "\n")
    .trim();
}
