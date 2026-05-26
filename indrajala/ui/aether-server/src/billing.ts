// ui/aether-server/src/billing.ts — SNE §4 Gate D cloud billing config.
//
// Form scaffolding + persisted storage for cloud billing credentials.
// When credentials are filled in, the cost_advisor / production_audit
// pipelines can layer real $/month numbers on top of the existing
// requests-vs-allocatable heuristics.
//
// Today this module stores credentials and exposes status; the actual
// billing-API call paths (AWS Cost Explorer, GCP Cloud Billing API,
// Azure Cost Management API) are wired here as stubs that return
// `not_yet_implemented`. Activating them = swap each stub for the
// vendor SDK and ship — no protocol change.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const BILLING_DIR = resolve(process.env.AETHER_RUNTIME_DIR ?? ".aether-runtime");
const BILLING_PATH = join(BILLING_DIR, "billing.json");

export type CloudProvider = "aws" | "gcp" | "azure";

export interface BillingCredentials {
  provider?: CloudProvider;
  /** AWS: access_key_id; GCP: service_account_json (paste contents); Azure: subscription_id. */
  primary?: string;
  /** AWS: secret_access_key; GCP: (unused); Azure: tenant_id. */
  secondary?: string;
  /** AWS: region; GCP: project_id; Azure: subscription_id. */
  scope?: string;
  /** Monthly cost ceiling in USD — emit COST_CEILING_BREACH alerts above this. */
  monthly_ceiling_usd?: number;
  enabled?: boolean;
}

let _cache: BillingCredentials | null = null;

async function readStored(): Promise<BillingCredentials> {
  if (_cache) return _cache;
  if (!existsSync(BILLING_PATH)) { _cache = {}; return _cache; }
  try {
    _cache = JSON.parse(await readFile(BILLING_PATH, "utf8")) as BillingCredentials;
  } catch { _cache = {}; }
  return _cache;
}

export async function getBillingConfigMasked(): Promise<BillingCredentials & { source: "stored" | "none" }> {
  const c = await readStored();
  return {
    provider: c.provider,
    primary: c.primary ? "•••" : undefined,
    secondary: c.secondary ? "•••" : undefined,
    scope: c.scope,
    monthly_ceiling_usd: c.monthly_ceiling_usd,
    enabled: c.enabled ?? Boolean(c.provider && c.primary),
    source: c.provider ? "stored" : "none",
  };
}

export async function setBillingConfig(patch: BillingCredentials): Promise<{ ok: boolean; warning?: string }> {
  const current = await readStored();
  const next: BillingCredentials = { ...current, ...patch };
  if (patch.primary === "•••" || patch.primary === "") next.primary = current.primary;
  if (patch.secondary === "•••" || patch.secondary === "") next.secondary = current.secondary;
  if (typeof patch.enabled !== "boolean" && next.provider && next.primary) next.enabled = true;
  await mkdir(BILLING_DIR, { recursive: true });
  await writeFile(BILLING_PATH, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  _cache = next;
  const warning = !next.provider
    ? "Provider not selected — billing remains disabled."
    : !next.primary
      ? "Primary credential missing — billing remains disabled."
      : !next.enabled
        ? "Stored but disabled. Toggle Enable to activate billing queries."
        : undefined;
  return { ok: true, warning };
}

export async function billingConfigured(): Promise<boolean> {
  const c = await readStored();
  return Boolean(c.provider && c.primary && (c.enabled ?? true));
}

/**
 * Fetch the current month's spend. Returns a structured stub when no
 * vendor SDK is wired yet — the shape is stable so call sites don't
 * change when the implementation lands.
 */
export async function fetchMonthlySpendStub(): Promise<{
  provider: CloudProvider | null;
  month: string;
  amount_usd: number | null;
  status: "ok" | "not_configured" | "not_yet_implemented";
  detail?: string;
}> {
  const c = await readStored();
  const month = new Date().toISOString().slice(0, 7);
  if (!c.provider || !c.primary) {
    return { provider: null, month, amount_usd: null, status: "not_configured", detail: "Set provider + primary credential in Settings → Cloud billing." };
  }
  return {
    provider: c.provider,
    month,
    amount_usd: null,
    status: "not_yet_implemented",
    detail: "Credentials stored. Real billing-API integration ships in the next release; cost_advisor falls back to the requests-vs-allocatable heuristic.",
  };
}
