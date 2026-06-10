"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  CreditCard, Cloud, DollarSign, ShieldCheck, Loader2, CheckCircle2,
  AlertTriangle, Save, KeyRound,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { AppleSwitch as Switch } from "@/components/aether/apple-switch";

type CloudProvider = "aws" | "gcp" | "azure";

interface BillingConfig {
  provider?: CloudProvider;
  primary?: string;
  secondary?: string;
  scope?: string;
  monthly_ceiling_usd?: number;
  enabled?: boolean;
  source?: "stored" | "none";
}
interface BillingStatus { configured: boolean; spend?: { ok?: boolean; status?: string; amount_usd?: number } }

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("aether.token") ?? "" : "";
  const res = await fetch(`/api/v1${path}`, {
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string; message?: string };
    throw new Error(err.error ?? err.message ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// Per-provider field labels (the backend maps these to primary/secondary/scope).
const PROVIDER_FIELDS: Record<CloudProvider, { label: string; icon: string; primary: string; secondary?: string; scope: string; primaryHint: string }> = {
  aws: { label: "Amazon Web Services", icon: "☁️", primary: "Access Key ID", secondary: "Secret Access Key", scope: "Region", primaryHint: "AKIA..." },
  gcp: { label: "Google Cloud", icon: "🌐", primary: "Service Account JSON", scope: "Project ID", primaryHint: "paste the full service-account JSON" },
  azure: { label: "Microsoft Azure", icon: "🔷", primary: "Subscription ID", secondary: "Tenant ID", scope: "Subscription ID", primaryHint: "00000000-0000-..." },
};

export default function BillingSettingsPage() {
  const qc = useQueryClient();
  const [provider, setProvider] = React.useState<CloudProvider>("aws");
  const [primary, setPrimary] = React.useState("");
  const [secondary, setSecondary] = React.useState("");
  const [scope, setScope] = React.useState("");
  const [ceiling, setCeiling] = React.useState<string>("");
  const [enabled, setEnabled] = React.useState(true);

  const config = useQuery<BillingConfig>({
    queryKey: ["billing-config"],
    queryFn: () => apiFetch<BillingConfig>("/billing/config"),
  });
  const status = useQuery<BillingStatus>({
    queryKey: ["billing-status"],
    queryFn: () => apiFetch<BillingStatus>("/billing/status"),
    refetchInterval: 60_000,
  });

  // Hydrate form from stored config (masked secrets stay blank until re-entered).
  React.useEffect(() => {
    const c = config.data;
    if (!c) return;
    if (c.provider) setProvider(c.provider);
    if (c.scope) setScope(c.scope);
    if (typeof c.monthly_ceiling_usd === "number") setCeiling(String(c.monthly_ceiling_usd));
    if (typeof c.enabled === "boolean") setEnabled(c.enabled);
  }, [config.data]);

  const save = useMutation({
    mutationFn: () => apiFetch<{ ok: boolean; warning?: string }>("/billing/config", {
      method: "POST",
      body: JSON.stringify({
        provider,
        ...(primary.trim() ? { primary: primary.trim() } : {}),
        ...(secondary.trim() ? { secondary: secondary.trim() } : {}),
        ...(scope.trim() ? { scope: scope.trim() } : {}),
        ...(ceiling.trim() ? { monthly_ceiling_usd: Number(ceiling) } : {}),
        enabled,
      }),
    }),
    onSuccess: (r) => {
      toast.success("Billing configuration saved", { description: r.warning });
      setPrimary(""); setSecondary("");
      qc.invalidateQueries({ queryKey: ["billing-config"] });
      qc.invalidateQueries({ queryKey: ["billing-status"] });
    },
    onError: (e) => toast.error("Failed to save", { description: (e as Error).message }),
  });

  const f = PROVIDER_FIELDS[provider];
  const configured = config.data?.source === "stored";

  return (
    <div className="mx-auto w-full max-w-3xl px-4">
      <PageHeader
        title="Cloud Billing"
        description="Connect a cloud provider so Nārada layers real $/month cost intelligence onto resource analysis and emits budget-ceiling alerts."
      />

      {/* Status banner */}
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="mb-5">
          <CardContent className="flex items-center gap-3 py-4">
            {configured ? (
              <CheckCircle2 className="size-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="size-5 text-amber-400 shrink-0" />
            )}
            <div className="flex-1">
              <p className="text-sm font-medium">
                {configured ? `Connected — ${PROVIDER_FIELDS[config.data!.provider ?? "aws"].label}` : "Not configured"}
              </p>
              <p className="text-xs text-muted-foreground">
                {configured
                  ? "Cost intelligence active. Re-enter credentials below to update."
                  : "Add credentials to enable real cost numbers. Until then, analysis uses request-vs-allocatable heuristics."}
              </p>
            </div>
            {status.data?.spend?.amount_usd != null && (
              <Badge variant="outline" className="font-mono">${status.data.spend.amount_usd}/mo</Badge>
            )}
          </CardContent>
        </Card>
      </motion.div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Cloud className="size-4 text-primary" /> Provider Credentials</CardTitle>
          <CardDescription>Stored encrypted at rest. Secrets are write-only — they never leave the server unmasked.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Provider selector */}
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(PROVIDER_FIELDS) as CloudProvider[]).map((p) => (
              <button
                key={p}
                onClick={() => setProvider(p)}
                className={`rounded-xl border p-3 text-center transition-all ${provider === p ? "nav-glow border-primary/50" : "hover:border-primary/30"}`}
              >
                <div className="text-xl">{PROVIDER_FIELDS[p].icon}</div>
                <div className="mt-1 text-xs font-medium">{PROVIDER_FIELDS[p].label}</div>
              </button>
            ))}
          </div>

          {/* Primary credential */}
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> {f.primary}</Label>
            {provider === "gcp" ? (
              <textarea
                value={primary}
                onChange={(e) => setPrimary(e.target.value)}
                placeholder={f.primaryHint}
                rows={4}
                className="w-full rounded-lg border bg-background/70 px-3 py-2 text-sm font-mono resize-y focus:border-primary/50 focus:ring-2 focus:ring-primary/20 outline-none"
              />
            ) : (
              <Input type="password" value={primary} onChange={(e) => setPrimary(e.target.value)} placeholder={configured ? "•••••••• (stored — re-enter to change)" : f.primaryHint} />
            )}
          </div>

          {/* Secondary credential (aws/azure) */}
          {f.secondary && (
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> {f.secondary}</Label>
              <Input type="password" value={secondary} onChange={(e) => setSecondary(e.target.value)} placeholder={configured ? "•••••••• (stored)" : ""} />
            </div>
          )}

          {/* Scope */}
          <div className="space-y-1.5">
            <Label>{f.scope}</Label>
            <Input value={scope} onChange={(e) => setScope(e.target.value)} placeholder={provider === "aws" ? "us-east-1" : provider === "gcp" ? "my-project-id" : "subscription-id"} />
          </div>

          {/* Monthly ceiling */}
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5"><DollarSign className="size-3.5" /> Monthly budget ceiling (USD)</Label>
            <Input type="number" min={0} value={ceiling} onChange={(e) => setCeiling(e.target.value)} placeholder="e.g. 5000 — alerts fire above this" />
          </div>

          {/* Enabled */}
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <div>
                <p className="text-sm font-medium">Enable cost intelligence</p>
                <p className="text-xs text-muted-foreground">Layer live $ numbers onto resource analysis</p>
              </div>
            </div>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>

          <div className="flex justify-end pt-1">
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save Billing Configuration
            </Button>
          </div>
        </CardContent>
      </Card>

      <p className="mt-4 text-center text-[11px] text-muted-foreground/60 flex items-center justify-center gap-1.5">
        <CreditCard className="size-3" /> Credentials are stored locally on your sovereign instance — never sent to any third party except the cloud provider's own billing API.
      </p>
    </div>
  );
}
