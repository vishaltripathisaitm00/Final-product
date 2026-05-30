"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check, AlertCircle, RefreshCw, Loader2, Trash2, ChevronDown,
  ChevronUp, Eye, EyeOff, Zap, Link2, TestTube2, Plus, X,
  GitBranch, MessageSquare, Database, Figma, FileText, Globe,
  LayoutGrid, Users, CheckCircle2, AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

// ── Auth ──────────────────────────────────────────────────────────────────────

function getToken() {
  return typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
}
function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

// ── API shapes ────────────────────────────────────────────────────────────────

interface CatalogEntry {
  id: string;
  name: string;
  category: string;
  description: string;
  authType: "api_key" | "token" | "key_secret" | "key_secret_domain";
  keyLabel: string;
  secretLabel?: string;
  domainLabel?: string;
  color: string;
  emoji: string;
  capabilities: string[];
}

interface IntegrationStatus {
  id: string;
  name: string;
  configured: boolean;
  maskedKey: string | null;
}

// ── Icon map ──────────────────────────────────────────────────────────────────

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  productivity: <FileText className="size-4" />,
  "version-control": <GitBranch className="size-4" />,
  communication: <MessageSquare className="size-4" />,
  "project-management": <LayoutGrid className="size-4" />,
  design: <Figma className="size-4" />,
  database: <Database className="size-4" />,
  documentation: <FileText className="size-4" />,
  community: <Users className="size-4" />,
};

// ── Integration card ──────────────────────────────────────────────────────────

function IntegrationCard({
  catalog,
  status,
  onSaved,
}: {
  catalog: CatalogEntry;
  status?: IntegrationStatus;
  onSaved: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [key, setKey] = React.useState("");
  const [secret, setSecret] = React.useState("");
  const [domain, setDomain] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [showSecret, setShowSecret] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; message?: string; error?: string } | null>(null);
  const qc = useQueryClient();

  const isConfigured = status?.configured ?? false;

  const saveMut = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/v1/ai/integrations/${catalog.id}/configure`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ key, secret: secret || undefined, domain: domain || undefined }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast.success(`${catalog.name} connected`);
      setKey(""); setSecret(""); setDomain("");
      setExpanded(false);
      onSaved();
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/v1/ai/integrations/${catalog.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast.success(`${catalog.name} disconnected`);
      onSaved();
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/v1/ai/integrations/${catalog.id}/test`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json() as { ok?: boolean; message?: string; error?: string };
      setTestResult({ ok: data.ok ?? false, message: data.message, error: data.error });
    } catch (e) {
      setTestResult({ ok: false, error: String(e) });
    } finally {
      setTesting(false);
    }
  };

  const needsSecret = catalog.authType === "key_secret" || catalog.authType === "key_secret_domain";
  const needsDomain = catalog.authType === "key_secret_domain";

  return (
    <Card className="relative overflow-hidden border border-border/60 bg-card/80 backdrop-blur-sm transition-all hover:border-border">
      {/* Status bar */}
      <div
        className="absolute left-0 top-0 h-full w-0.5"
        style={{ backgroundColor: isConfigured ? "#22c55e" : catalog.color + "40" }}
      />

      <CardHeader className="flex flex-row items-start gap-3 pb-3">
        {/* Emoji icon */}
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-xl text-xl shadow-sm"
          style={{ background: catalog.color + "20", border: `1px solid ${catalog.color}30` }}
        >
          {catalog.emoji}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-sm font-semibold">{catalog.name}</CardTitle>
            {isConfigured ? (
              <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[10px]">
                <CheckCircle2 className="size-3" /> Connected
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">Not connected</Badge>
            )}
            <Badge variant="secondary" className="text-[10px] capitalize">
              {CATEGORY_ICONS[catalog.category]}
              <span className="ml-1">{catalog.category.replace(/-/g, " ")}</span>
            </Badge>
          </div>
          <CardDescription className="mt-1 text-xs line-clamp-2">{catalog.description}</CardDescription>
          {/* Capabilities */}
          <div className="mt-2 flex flex-wrap gap-1">
            {catalog.capabilities.slice(0, 4).map((cap) => (
              <span key={cap} className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{cap}</span>
            ))}
            {catalog.capabilities.length > 4 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">+{catalog.capabilities.length - 4}</span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isConfigured && (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs gap-1"
                onClick={handleTest}
                disabled={testing}
              >
                {testing ? <Loader2 className="size-3 animate-spin" /> : <TestTube2 className="size-3" />}
                Test
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => deleteMut.mutate()}
                disabled={deleteMut.isPending}
              >
                {deleteMut.isPending ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant={isConfigured ? "ghost" : "outline"}
            className="h-8 px-2 text-xs gap-1"
            onClick={() => { setExpanded((e) => !e); setTestResult(null); }}
          >
            {expanded ? <ChevronUp className="size-3" /> : (isConfigured ? <RefreshCw className="size-3" /> : <Plus className="size-3" />)}
            {expanded ? "Close" : isConfigured ? "Update" : "Connect"}
          </Button>
        </div>
      </CardHeader>

      {/* Test result */}
      <AnimatePresence>
        {testResult && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 pb-2"
          >
            <div className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${testResult.ok ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-destructive/10 text-destructive border border-destructive/20"}`}>
              {testResult.ok ? <CheckCircle2 className="size-3.5 mt-0.5 shrink-0" /> : <AlertTriangle className="size-3.5 mt-0.5 shrink-0" />}
              <span>{testResult.ok ? (testResult.message ?? "Connection verified") : (testResult.error ?? "Connection failed")}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Credential form */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            <CardContent className="pt-0 border-t border-border/40 pb-4">
              <div className="mt-4 space-y-3">
                {/* API Key field */}
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">{catalog.keyLabel}</Label>
                  <div className="relative">
                    <Input
                      type={showKey ? "text" : "password"}
                      placeholder={isConfigured ? "••••••••••••••• (leave blank to keep current)" : `Enter ${catalog.keyLabel.toLowerCase()}`}
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      className="pr-9 text-sm font-mono h-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                  </div>
                  {isConfigured && status?.maskedKey && (
                    <p className="text-[10px] text-muted-foreground font-mono">Current: {status.maskedKey}</p>
                  )}
                </div>

                {/* Secret field (for Jira/Confluence email) */}
                {needsSecret && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">{catalog.secretLabel ?? "Email / Secret"}</Label>
                    <div className="relative">
                      <Input
                        type={showSecret ? "text" : "password"}
                        placeholder={isConfigured ? "•••••• (leave blank to keep current)" : `Enter ${catalog.secretLabel?.toLowerCase() ?? "email"}`}
                        value={secret}
                        onChange={(e) => setSecret(e.target.value)}
                        className="pr-9 text-sm h-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showSecret ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>
                )}

                {/* Domain field (for Jira/Confluence) */}
                {needsDomain && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">{catalog.domainLabel ?? "Domain"}</Label>
                    <Input
                      type="text"
                      placeholder="yourcompany.atlassian.net"
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      className="text-sm h-9"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="ghost" size="sm" onClick={() => setExpanded(false)} className="h-8 text-xs">
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => saveMut.mutate()}
                    disabled={saveMut.isPending || (!key && !isConfigured)}
                    className="h-8 text-xs gap-1.5"
                  >
                    {saveMut.isPending ? (
                      <><Loader2 className="size-3 animate-spin" />Connecting…</>
                    ) : (
                      <><Zap className="size-3" />Save & Connect</>
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function IntegrationsPage() {
  const qc = useQueryClient();

  const { data: catalogData, isLoading: catalogLoading } = useQuery({
    queryKey: ["integrations", "catalog"],
    queryFn: async () => {
      const res = await fetch("/api/v1/ai/integrations/catalog", { headers: authHeaders() });
      if (!res.ok) throw new Error("Failed to load catalog");
      return res.json() as Promise<{ integrations: CatalogEntry[] }>;
    },
  });

  const { data: statusData, isLoading: statusLoading, refetch: refetchStatuses } = useQuery({
    queryKey: ["integrations"],
    queryFn: async () => {
      const res = await fetch("/api/v1/ai/integrations", { headers: authHeaders() });
      if (!res.ok) throw new Error("Failed to load statuses");
      return res.json() as Promise<{ integrations: IntegrationStatus[] }>;
    },
    refetchInterval: 30_000,
  });

  const catalog = catalogData?.integrations ?? [];
  const statuses = statusData?.integrations ?? [];
  const statusMap = new Map(statuses.map((s) => [s.id, s]));

  const connected = statuses.filter((s) => s.configured).length;
  const isLoading = catalogLoading || statusLoading;

  const categoryOrder = ["productivity", "version-control", "project-management", "communication", "design", "database", "documentation", "community"];
  const grouped = categoryOrder
    .map((cat) => ({ cat, items: catalog.filter((c) => c.category === cat) }))
    .filter((g) => g.items.length > 0);

  const uncategorised = catalog.filter((c) => !categoryOrder.includes(c.category));
  if (uncategorised.length > 0) grouped.push({ cat: "other", items: uncategorised });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Integrations"
        description="Connect external tools so the AI assistant can take actions on your behalf."
        icon={Link2}
      />

      {/* Summary bar */}
      <div className="flex items-center gap-4 rounded-xl border border-border/60 bg-card/60 px-5 py-3 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-full bg-emerald-500/15">
            <CheckCircle2 className="size-4 text-emerald-400" />
          </div>
          <div>
            <p className="text-lg font-bold leading-none">{connected}</p>
            <p className="text-[11px] text-muted-foreground">Connected</p>
          </div>
        </div>
        <div className="h-6 w-px bg-border" />
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-full bg-muted">
            <Globe className="size-4 text-muted-foreground" />
          </div>
          <div>
            <p className="text-lg font-bold leading-none">{catalog.length}</p>
            <p className="text-[11px] text-muted-foreground">Available</p>
          </div>
        </div>
        <div className="ml-auto">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => { void qc.invalidateQueries({ queryKey: ["integrations"] }); void refetchStatuses(); }}
          >
            <RefreshCw className="size-3" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Integration cards by category */}
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : catalog.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-16 text-center">
          <Link2 className="size-10 text-muted-foreground/30 mb-4" />
          <p className="text-sm text-muted-foreground">No integrations available</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ cat, items }) => (
            <div key={cat}>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-muted-foreground">{CATEGORY_ICONS[cat] ?? <Globe className="size-4" />}</span>
                <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground capitalize">
                  {cat.replace(/-/g, " ")}
                </h3>
                <div className="flex-1 h-px bg-border/60" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((c) => (
                  <IntegrationCard
                    key={c.id}
                    catalog={c}
                    status={statusMap.get(c.id)}
                    onSaved={() => void refetchStatuses()}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
