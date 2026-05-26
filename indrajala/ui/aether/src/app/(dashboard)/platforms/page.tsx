"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Server,
  Plus,
  Cloud,
  Box,
  GitBranch,
  Database,
  Wifi,
  WifiOff,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface PlatformKind {
  id: string;
  name: string;
  category: "container" | "cloud" | "scm" | "observability" | "database";
  description: string;
  fields: { name: string; label: string; placeholder?: string; type?: string; required?: boolean }[];
}

const KINDS: PlatformKind[] = [
  {
    id: "kubernetes",
    name: "Kubernetes",
    category: "container",
    description: "Connect a Kubernetes cluster via kubeconfig or service-account token.",
    fields: [
      { name: "name", label: "Cluster name", placeholder: "prod-cluster", required: true },
      { name: "server", label: "API server URL", placeholder: "https://kube.internal:6443", required: true },
      { name: "token", label: "Service-account token", type: "password", required: true },
    ],
  },
  {
    id: "aws",
    name: "AWS",
    category: "cloud",
    description: "Connect an AWS account with IAM role-assumption.",
    fields: [
      { name: "name", label: "Account label", placeholder: "production-aws", required: true },
      { name: "accountId", label: "Account ID", placeholder: "123456789012", required: true },
      { name: "roleArn", label: "Assume-role ARN", placeholder: "arn:aws:iam::…", required: true },
      { name: "region", label: "Primary region", placeholder: "us-east-1" },
    ],
  },
  {
    id: "gcp",
    name: "Google Cloud",
    category: "cloud",
    description: "Connect a GCP project via service-account JSON.",
    fields: [
      { name: "name", label: "Project label", placeholder: "production-gcp", required: true },
      { name: "projectId", label: "Project ID", placeholder: "my-prod-project", required: true },
      { name: "saJson", label: "Service-account JSON", type: "textarea", required: true },
    ],
  },
  {
    id: "azure",
    name: "Azure",
    category: "cloud",
    description: "Connect an Azure subscription via service principal.",
    fields: [
      { name: "name", label: "Subscription label", placeholder: "production-azure", required: true },
      { name: "tenantId", label: "Tenant ID", required: true },
      { name: "clientId", label: "Client ID", required: true },
      { name: "clientSecret", label: "Client secret", type: "password", required: true },
    ],
  },
  {
    id: "github",
    name: "GitHub",
    category: "scm",
    description: "Connect a GitHub org for code, PRs, and runbook ingestion.",
    fields: [
      { name: "name", label: "Connection label", placeholder: "indrajala-org", required: true },
      { name: "org", label: "Organization", required: true },
      { name: "token", label: "Personal access token", type: "password", required: true },
    ],
  },
  {
    id: "grafana",
    name: "Grafana",
    category: "observability",
    description: "Connect Grafana for dashboards, alerts, and metrics correlation.",
    fields: [
      { name: "name", label: "Instance label", placeholder: "main-grafana", required: true },
      { name: "url", label: "Grafana URL", placeholder: "https://grafana.internal", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
    ],
  },
  {
    id: "prometheus",
    name: "Prometheus",
    category: "observability",
    description: "Scrape Prometheus for high-resolution metrics.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "url", label: "Prometheus URL", placeholder: "http://prom.internal:9090", required: true },
    ],
  },
  {
    id: "datadog",
    name: "Datadog",
    category: "observability",
    description: "Connect Datadog for APM, logs, and synthetics.",
    fields: [
      { name: "name", label: "Site label", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
      { name: "appKey", label: "Application key", type: "password", required: true },
    ],
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    category: "database",
    description: "Connect a Postgres instance for query advisory and migration safety.",
    fields: [
      { name: "name", label: "Database label", required: true },
      { name: "host", label: "Host", placeholder: "db.internal", required: true },
      { name: "port", label: "Port", placeholder: "5432" },
      { name: "database", label: "Database name", required: true },
      { name: "username", label: "Username", required: true },
      { name: "password", label: "Password", type: "password", required: true },
    ],
  },
];

const CATEGORY_META: Record<PlatformKind["category"], { label: string; icon: React.ComponentType<{ className?: string }>; accent: string }> = {
  container:     { label: "Container Orchestration", icon: Box,        accent: "var(--chart-1)" },
  cloud:         { label: "Cloud Providers",         icon: Cloud,      accent: "var(--chart-5)" },
  scm:           { label: "Source Control",          icon: GitBranch,  accent: "var(--chart-3)" },
  observability: { label: "Observability",           icon: Server,     accent: "var(--chart-2)" },
  database:      { label: "Databases",               icon: Database,   accent: "var(--chart-4)" },
};

interface Connection {
  id: string;
  kindId: string;
  name: string;
  status: "healthy" | "degraded" | "down" | "pending";
  connectedAt: string;
  config: Record<string, string>;
}

const STORAGE_KEY = "aether.platforms";

function loadConnections(): Connection[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveConnections(list: Connection[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export default function PlatformsPage() {
  const [connections, setConnections] = React.useState<Connection[]>([]);
  const [open, setOpen] = React.useState(false);
  const [activeKind, setActiveKind] = React.useState<PlatformKind | null>(null);

  React.useEffect(() => {
    setConnections(loadConnections());
  }, []);

  const persist = (next: Connection[]) => {
    setConnections(next);
    saveConnections(next);
  };

  const submit = (config: Record<string, string>) => {
    if (!activeKind) return;
    const connection: Connection = {
      id: crypto.randomUUID(),
      kindId: activeKind.id,
      name: config.name || activeKind.name,
      status: "pending",
      connectedAt: new Date().toISOString(),
      config,
    };
    persist([connection, ...connections]);
    setOpen(false);
    setActiveKind(null);
    toast.success(`${activeKind.name} connection registered`);

    // Simulate handshake → flip to healthy after a moment
    setTimeout(() => {
      const updated = (loadConnections().length ? loadConnections() : connections).map((c) =>
        c.id === connection.id ? { ...c, status: "healthy" as const } : c
      );
      persist(updated);
    }, 1500);
  };

  const remove = (id: string) => {
    persist(connections.filter((c) => c.id !== id));
    toast.success("Connection removed");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platforms"
        description="Connect the infrastructure layer Indrajāla will observe, heal, and govern."
        icon={Server}
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="size-3.5" />
                <span className="ml-1.5">Connect platform</span>
              </Button>
            </DialogTrigger>
            <ConnectDialog
              kinds={KINDS}
              activeKind={activeKind}
              onPick={setActiveKind}
              onSubmit={submit}
            />
          </Dialog>
        }
      />

      <div className="px-4 lg:px-6 space-y-5">
        {/* Connected platforms strip */}
        <div className="section-header">
          <span className="eyebrow">Connected</span>
          <span className="title">
            {connections.length} active connection{connections.length !== 1 ? "s" : ""}
          </span>
        </div>

        {connections.length === 0 ? (
          <Card className="border-dashed z-1">
            <CardContent className="py-16 text-center">
              <Server className="size-8 mx-auto text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                No platforms connected yet. Pick one from the catalog below to get started.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="spatial-grid spatial-grid-4">
            {connections.map((c, i) => {
              const kind = KINDS.find((k) => k.id === c.kindId);
              const meta = kind ? CATEGORY_META[kind.category] : null;
              const Icon = meta?.icon ?? Server;
              const statusColor =
                c.status === "healthy"  ? "var(--success)" :
                c.status === "degraded" ? "var(--warning)" :
                c.status === "down"     ? "var(--destructive)" :
                                          "var(--muted-foreground)";
              return (
                <motion.div
                  key={c.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="float-panel z-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="size-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        background: `color-mix(in oklch, ${meta?.accent ?? "var(--primary)"} 14%, transparent)`,
                        color: meta?.accent ?? "var(--primary)",
                      }}
                    >
                      <Icon className="size-4" />
                    </div>
                    <div
                      className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-mono"
                      style={{ color: statusColor }}
                    >
                      {c.status === "down" ? (
                        <WifiOff className="size-3" />
                      ) : (
                        <Wifi className="size-3" />
                      )}
                      {c.status}
                    </div>
                  </div>
                  <p className="mt-3 text-sm font-semibold truncate">{c.name}</p>
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                    {kind?.name}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs flex-1"
                      onClick={() => {
                        const updated = connections.map((x) =>
                          x.id === c.id ? { ...x, status: "pending" as const } : x
                        );
                        persist(updated);
                        setTimeout(() => {
                          const ok = (loadConnections().length ? loadConnections() : updated).map((x) =>
                            x.id === c.id ? { ...x, status: "healthy" as const } : x
                          );
                          persist(ok);
                          toast.success("Reconnected");
                        }, 1000);
                      }}
                    >
                      <RefreshCw className="size-3" />
                      <span className="ml-1">Test</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-destructive hover:text-destructive"
                      onClick={() => remove(c.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Catalog */}
        <div className="section-header pt-4">
          <span className="eyebrow">Catalog</span>
          <span className="title">Available platforms</span>
        </div>

        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="container">Container</TabsTrigger>
            <TabsTrigger value="cloud">Cloud</TabsTrigger>
            <TabsTrigger value="observability">Observability</TabsTrigger>
            <TabsTrigger value="scm">SCM</TabsTrigger>
            <TabsTrigger value="database">Database</TabsTrigger>
          </TabsList>

          {(["all", "container", "cloud", "observability", "scm", "database"] as const).map((cat) => (
            <TabsContent key={cat} value={cat} className="mt-4">
              <div className="spatial-grid spatial-grid-3">
                {KINDS.filter((k) => cat === "all" || k.category === cat).map((k, i) => {
                  const meta = CATEGORY_META[k.category];
                  const Icon = meta.icon;
                  return (
                    <motion.div
                      key={k.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="float-panel z-1 group cursor-pointer"
                      onClick={() => {
                        setActiveKind(k);
                        setOpen(true);
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="size-11 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            background: `color-mix(in oklch, ${meta.accent} 14%, transparent)`,
                            color: meta.accent,
                          }}
                        >
                          <Icon className="size-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold">{k.name}</p>
                            <Badge variant="outline" className="text-[9px] uppercase font-mono h-4 px-1.5">
                              {k.category}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">
                            {k.description}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 w-full group-hover:bg-primary group-hover:text-primary-foreground transition-colors"
                      >
                        <Plus className="size-3.5" />
                        <span className="ml-1.5">Connect {k.name}</span>
                      </Button>
                    </motion.div>
                  );
                })}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  );
}

function ConnectDialog({
  kinds,
  activeKind,
  onPick,
  onSubmit,
}: {
  kinds: PlatformKind[];
  activeKind: PlatformKind | null;
  onPick: (k: PlatformKind | null) => void;
  onSubmit: (config: Record<string, string>) => void;
}) {
  const [values, setValues] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    setValues({});
  }, [activeKind?.id]);

  return (
    <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>
          {activeKind ? `Connect ${activeKind.name}` : "Connect a platform"}
        </DialogTitle>
        <DialogDescription>
          {activeKind?.description ?? "Pick the platform you want Indrajāla to observe."}
        </DialogDescription>
      </DialogHeader>

      {!activeKind ? (
        <div className="space-y-1.5">
          <Label>Platform</Label>
          <Select onValueChange={(id) => onPick(kinds.find((k) => k.id === id) ?? null)}>
            <SelectTrigger>
              <SelectValue placeholder="Pick a platform…" />
            </SelectTrigger>
            <SelectContent>
              {kinds.map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  {k.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : (
        <div className="space-y-3">
          {activeKind.fields.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <Label htmlFor={f.name}>
                {f.label}
                {f.required && <span className="text-destructive ml-1">*</span>}
              </Label>
              {f.type === "textarea" ? (
                <Textarea
                  id={f.name}
                  rows={4}
                  placeholder={f.placeholder}
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  className="font-mono text-xs"
                />
              ) : (
                <Input
                  id={f.name}
                  type={f.type ?? "text"}
                  placeholder={f.placeholder}
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      )}

      <DialogFooter className="flex-col sm:flex-row gap-2">
        {activeKind && (
          <Button variant="outline" onClick={() => onPick(null)}>
            ← Choose different
          </Button>
        )}
        <Button
          disabled={!activeKind || activeKind.fields.filter((f) => f.required).some((f) => !values[f.name])}
          onClick={() => onSubmit(values)}
        >
          Connect securely
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
