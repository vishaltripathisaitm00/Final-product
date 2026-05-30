/**
 * INDRAJĀLA Integration Credential Store
 *
 * AES-256-GCM encrypted storage for external API integration keys.
 * Mirrors aiEngine.ts credential pattern — no plaintext at rest.
 *
 * Supported integrations: Notion, GitHub, Slack, Linear, Figma,
 *   Jira, Airtable, Trello, Discord, Google Calendar, Google Sheets,
 *   Confluence, Canva, Zapier.
 */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// ── Encryption (AES-256-GCM, same key derivation as aiEngine) ────────────────
const _ENC_KEY = scryptSync(
  process.env.INDRAJALA_ENCRYPTION_KEY ?? "indrajala-default-dev-key-change-me",
  "indrajala-integration-salt-v1",
  32,
);

function _encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", _ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc1:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

function _decrypt(ciphertext: string): string {
  if (!ciphertext.startsWith("enc1:")) return ciphertext;
  const parts = ciphertext.split(":");
  const ivH = parts[1] ?? ""; const tagH = parts[2] ?? ""; const dataH = parts[3] ?? "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", _ENC_KEY, Buffer.from(ivH, "hex"));
    decipher.setAuthTag(Buffer.from(tagH, "hex"));
    return decipher.update(Buffer.from(dataH, "hex")).toString("utf8") + decipher.final("utf8");
  } catch { return ""; }
}

// ── Storage ───────────────────────────────────────────────────────────────────
const runtimeRoot = path.resolve(process.env.AETHER_RUNTIME_DIR ?? ".aether-runtime");
const configPath  = path.join(runtimeRoot, "integrations.json");

interface StoredIntegrations {
  credentials?: Record<string, string>; // id → encrypted value
  extra?: Record<string, string>;       // id_secret, id_domain etc.
}

let _writeQueue: Promise<void> = Promise.resolve();

async function readStore(): Promise<StoredIntegrations> {
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed = JSON.parse(raw) as StoredIntegrations;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && (e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}

async function writeStore(store: StoredIntegrations): Promise<void> {
  await mkdir(runtimeRoot, { recursive: true });
  await writeFile(configPath, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
}

async function updateStore<T>(mutator: (s: StoredIntegrations) => { next: StoredIntegrations; value: T }): Promise<T> {
  const task = _writeQueue.then(async () => {
    const s = await readStore();
    const { next, value } = mutator(s);
    await writeStore(next);
    return value;
  });
  _writeQueue = task.then(() => undefined, () => undefined);
  return task;
}

// ── Public catalog ────────────────────────────────────────────────────────────
export interface IntegrationCatalogEntry {
  id: string;
  name: string;
  category: "productivity" | "devops" | "communication" | "data" | "design" | "automation";
  description: string;
  authType: "api_key" | "token" | "key_secret" | "key_secret_domain";
  keyLabel: string;
  secretLabel?: string;
  domainLabel?: string;
  docsUrl: string;
  color: string;
  emoji: string;
  capabilities: string[];
}

export const INTEGRATION_CATALOG: IntegrationCatalogEntry[] = [
  {
    id: "notion", name: "Notion", category: "productivity",
    description: "Search pages, create documents, query databases in your Notion workspace",
    authType: "api_key", keyLabel: "Integration Token (secret_...)",
    docsUrl: "https://www.notion.so/my-integrations",
    color: "#000000", emoji: "📝",
    capabilities: ["notion_search", "notion_create_page", "notion_get_page", "notion_list_databases"],
  },
  {
    id: "github", name: "GitHub", category: "devops",
    description: "List repos, create issues, search code, read PRs across your GitHub account",
    authType: "token", keyLabel: "Personal Access Token (ghp_...)",
    docsUrl: "https://github.com/settings/tokens",
    color: "#24292e", emoji: "🐙",
    capabilities: ["github_list_repos", "github_get_repo", "github_list_issues", "github_create_issue", "github_search_code"],
  },
  {
    id: "slack", name: "Slack", category: "communication",
    description: "Send messages, list channels, read recent messages in your Slack workspace",
    authType: "token", keyLabel: "Bot Token (xoxb-...)",
    docsUrl: "https://api.slack.com/apps",
    color: "#4A154B", emoji: "💬",
    capabilities: ["slack_list_channels", "slack_send_message", "slack_get_messages"],
  },
  {
    id: "linear", name: "Linear", category: "devops",
    description: "List and create issues, manage sprints and roadmap in Linear",
    authType: "api_key", keyLabel: "API Key (lin_api_...)",
    docsUrl: "https://linear.app/settings/api",
    color: "#5E6AD2", emoji: "📐",
    capabilities: ["linear_list_issues", "linear_create_issue"],
  },
  {
    id: "figma", name: "Figma", category: "design",
    description: "List files, get file structure and metadata from your Figma projects",
    authType: "token", keyLabel: "Personal Access Token",
    docsUrl: "https://www.figma.com/settings",
    color: "#F24E1E", emoji: "🎨",
    capabilities: ["figma_list_files", "figma_get_file"],
  },
  {
    id: "jira", name: "Jira", category: "devops",
    description: "Search issues, create tickets, manage boards in Jira Cloud",
    authType: "key_secret_domain", keyLabel: "Atlassian Email", secretLabel: "API Token", domainLabel: "Jira Domain (e.g. myco.atlassian.net)",
    docsUrl: "https://id.atlassian.com/manage-profile/security/api-tokens",
    color: "#0052CC", emoji: "🎯",
    capabilities: ["jira_search_issues", "jira_create_issue"],
  },
  {
    id: "airtable", name: "Airtable", category: "data",
    description: "List bases, read and create records in any Airtable table",
    authType: "token", keyLabel: "Personal Access Token (pat...)",
    docsUrl: "https://airtable.com/account",
    color: "#18BFFF", emoji: "🗃️",
    capabilities: ["airtable_list_bases", "airtable_list_records", "airtable_create_record"],
  },
  {
    id: "confluence", name: "Confluence", category: "productivity",
    description: "Search and read pages in Confluence Cloud spaces",
    authType: "key_secret_domain", keyLabel: "Atlassian Email", secretLabel: "API Token", domainLabel: "Confluence Domain",
    docsUrl: "https://id.atlassian.com/manage-profile/security/api-tokens",
    color: "#0052CC", emoji: "📚",
    capabilities: ["confluence_search", "confluence_get_page"],
  },
  {
    id: "discord", name: "Discord", category: "communication",
    description: "Send messages and manage channels via Discord bot",
    authType: "token", keyLabel: "Bot Token",
    docsUrl: "https://discord.com/developers/applications",
    color: "#5865F2", emoji: "🎮",
    capabilities: ["discord_send_message", "discord_list_channels"],
  },
  {
    id: "canva", name: "Canva", category: "design",
    description: "List and search your Canva designs",
    authType: "api_key", keyLabel: "API Key",
    docsUrl: "https://www.canva.com/developers/",
    color: "#00C4CC", emoji: "🖼️",
    capabilities: ["canva_list_designs", "canva_search_designs"],
  },
];

// ── Credential CRUD ───────────────────────────────────────────────────────────
export async function getIntegrationCredential(id: string): Promise<string | null> {
  const s = await readStore();
  const enc = s.credentials?.[id];
  if (!enc) return null;
  const plain = _decrypt(enc);
  return plain || null;
}

export async function setIntegrationCredential(id: string, value: string): Promise<void> {
  await updateStore((s) => ({
    next: { ...s, credentials: { ...(s.credentials ?? {}), [id]: _encrypt(value) } },
    value: undefined,
  }));
}

export async function deleteIntegrationCredential(id: string): Promise<void> {
  await updateStore((s) => {
    const creds = { ...(s.credentials ?? {}) };
    delete creds[id];
    const extra = { ...(s.extra ?? {}) };
    delete extra[`${id}_secret`];
    delete extra[`${id}_domain`];
    return { next: { ...s, credentials: creds, extra }, value: undefined };
  });
}

export async function setIntegrationExtra(id: string, field: "secret" | "domain", value: string): Promise<void> {
  await updateStore((s) => ({
    next: { ...s, extra: { ...(s.extra ?? {}), [`${id}_${field}`]: _encrypt(value) } },
    value: undefined,
  }));
}

export async function getIntegrationExtra(id: string, field: "secret" | "domain"): Promise<string | null> {
  const s = await readStore();
  const enc = s.extra?.[`${id}_${field}`];
  if (!enc) return null;
  const plain = _decrypt(enc);
  return plain || null;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  emoji: string;
  color: string;
  category: string;
  configured: boolean;
  masked_key: string | null;
  capabilities: string[];
  authType: string;
  keyLabel: string;
  secretLabel?: string;
  domainLabel?: string;
  docsUrl: string;
  description: string;
}

export async function listIntegrationStatuses(): Promise<IntegrationStatus[]> {
  const s = await readStore();
  return Promise.all(
    INTEGRATION_CATALOG.map(async (entry) => {
      const enc = s.credentials?.[entry.id];
      const hasKey = !!(enc && _decrypt(enc));
      let masked: string | null = null;
      if (hasKey) {
        const plain = _decrypt(enc!);
        masked = plain.length > 8
          ? `${plain.slice(0, 4)}${"•".repeat(Math.min(8, plain.length - 8))}${plain.slice(-4)}`
          : "••••••••";
      }
      return {
        id: entry.id, name: entry.name, emoji: entry.emoji, color: entry.color,
        category: entry.category, configured: hasKey, masked_key: masked,
        capabilities: entry.capabilities, authType: entry.authType,
        keyLabel: entry.keyLabel, secretLabel: entry.secretLabel,
        domainLabel: entry.domainLabel, docsUrl: entry.docsUrl,
        description: entry.description,
      };
    })
  );
}

export async function getConfiguredIntegrationIds(): Promise<Set<string>> {
  const statuses = await listIntegrationStatuses();
  return new Set(statuses.filter((s) => s.configured).map((s) => s.id));
}

// ── Test connection ───────────────────────────────────────────────────────────
export async function testIntegration(id: string): Promise<{ ok: boolean; info?: string; error?: string; latency_ms: number }> {
  const start = Date.now();
  const key = await getIntegrationCredential(id);
  if (!key) return { ok: false, error: "Not configured", latency_ms: 0 };

  try {
    switch (id) {
      case "notion": {
        const r = await fetch("https://api.notion.com/v1/users/me", {
          headers: { "Authorization": `Bearer ${key}`, "Notion-Version": "2022-06-28" },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { name?: string; type?: string };
        if (!r.ok) return { ok: false, error: `Notion API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `Connected as ${d.name ?? d.type ?? "bot"}`, latency_ms: Date.now() - start };
      }
      case "github": {
        const r = await fetch("https://api.github.com/user", {
          headers: { "Authorization": `Bearer ${key}`, "Accept": "application/vnd.github.v3+json" },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { login?: string; public_repos?: number };
        if (!r.ok) return { ok: false, error: `GitHub API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `@${d.login} · ${d.public_repos ?? 0} repos`, latency_ms: Date.now() - start };
      }
      case "slack": {
        const r = await fetch("https://slack.com/api/auth.test", {
          headers: { "Authorization": `Bearer ${key}` },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { ok: boolean; team?: string; user?: string; error?: string };
        if (!d.ok) return { ok: false, error: d.error ?? "Slack auth failed", latency_ms: Date.now() - start };
        return { ok: true, info: `${d.user ?? "bot"} · ${d.team ?? "workspace"}`, latency_ms: Date.now() - start };
      }
      case "linear": {
        const q = "query { viewer { name email } }";
        const r = await fetch("https://api.linear.app/graphql", {
          method: "POST",
          headers: { "Authorization": key, "Content-Type": "application/json" },
          body: JSON.stringify({ query: q }),
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { data?: { viewer?: { name?: string; email?: string } }; errors?: unknown[] };
        if (d.errors || !d.data?.viewer) return { ok: false, error: "Linear authentication failed", latency_ms: Date.now() - start };
        return { ok: true, info: `${d.data.viewer.name ?? d.data.viewer.email ?? "member"}`, latency_ms: Date.now() - start };
      }
      case "figma": {
        const r = await fetch("https://api.figma.com/v1/me", {
          headers: { "X-Figma-Token": key },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { handle?: string; email?: string };
        if (!r.ok) return { ok: false, error: `Figma API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `${d.handle ?? d.email ?? "user"}`, latency_ms: Date.now() - start };
      }
      case "jira": {
        const secret = await getIntegrationExtra(id, "secret");
        const domain = await getIntegrationExtra(id, "domain");
        if (!secret || !domain) return { ok: false, error: "Missing API token or domain", latency_ms: Date.now() - start };
        const auth = Buffer.from(`${key}:${secret}`).toString("base64");
        const r = await fetch(`https://${domain}/rest/api/3/myself`, {
          headers: { "Authorization": `Basic ${auth}`, "Accept": "application/json" },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { displayName?: string; emailAddress?: string };
        if (!r.ok) return { ok: false, error: `Jira API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `${d.displayName ?? d.emailAddress ?? "user"} · ${domain}`, latency_ms: Date.now() - start };
      }
      case "airtable": {
        const r = await fetch("https://api.airtable.com/v0/meta/whoami", {
          headers: { "Authorization": `Bearer ${key}` },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { id?: string; email?: string };
        if (!r.ok) return { ok: false, error: `Airtable API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `${d.email ?? d.id ?? "user"}`, latency_ms: Date.now() - start };
      }
      case "confluence": {
        const secret = await getIntegrationExtra(id, "secret");
        const domain = await getIntegrationExtra(id, "domain");
        if (!secret || !domain) return { ok: false, error: "Missing API token or domain", latency_ms: Date.now() - start };
        const auth = Buffer.from(`${key}:${secret}`).toString("base64");
        const r = await fetch(`https://${domain}/wiki/rest/api/user/current`, {
          headers: { "Authorization": `Basic ${auth}` },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { displayName?: string };
        if (!r.ok) return { ok: false, error: `Confluence API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `${d.displayName ?? "user"} · ${domain}`, latency_ms: Date.now() - start };
      }
      case "discord": {
        const r = await fetch("https://discord.com/api/v10/users/@me", {
          headers: { "Authorization": `Bot ${key}` },
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json() as { username?: string; discriminator?: string };
        if (!r.ok) return { ok: false, error: `Discord API ${r.status}`, latency_ms: Date.now() - start };
        return { ok: true, info: `${d.username ?? "bot"}#${d.discriminator ?? "0000"}`, latency_ms: Date.now() - start };
      }
      default:
        return { ok: false, error: `No test available for ${id}`, latency_ms: Date.now() - start };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), latency_ms: Date.now() - start };
  }
}
