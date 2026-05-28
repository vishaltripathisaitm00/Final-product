"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  KeyRound,
  Plus,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  Calendar,
  Check,
  RefreshCw,
  RotateCw,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useKeys,
  useCreateKey,
  useRevokeKey,
  useRotateKey,
} from "@/lib/api";

interface DisplayKey {
  id: string;
  name: string;
  prefix: string;
  full?: string;
  scope: string;
  createdAt: string;
  expiresAt: string;
  lastUsed: string;
  status: string;
}

const FRESH_KEY_STORAGE = "aether.api.keys.fresh";

function loadFreshKeys(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(FRESH_KEY_STORAGE);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveFreshKey(id: string, full: string) {
  if (typeof window === "undefined") return;
  try {
    const cur = loadFreshKeys();
    cur[id] = full;
    window.localStorage.setItem(FRESH_KEY_STORAGE, JSON.stringify(cur));
  } catch {}
}

function dropFreshKey(id: string) {
  if (typeof window === "undefined") return;
  try {
    const cur = loadFreshKeys();
    delete cur[id];
    window.localStorage.setItem(FRESH_KEY_STORAGE, JSON.stringify(cur));
  } catch {}
}

function normalize(rawKey: Record<string, unknown>, freshFull?: string): DisplayKey {
  const id = String(rawKey.id ?? rawKey.key_id ?? rawKey.prefix ?? "");
  const prefix = String(rawKey.prefix ?? rawKey.preview ?? id.slice(0, 12) ?? "ija_");
  const scopeArr = Array.isArray(rawKey.scope) ? rawKey.scope.map(String) : [];
  const scope = scopeArr[0] ?? String(rawKey.scope ?? "read");
  const createdRaw = rawKey.createdAt ?? rawKey.created_at;
  const expiresRaw = rawKey.expiresAt ?? rawKey.expires_at;
  const lastUsedRaw = rawKey.lastUsed ?? rawKey.last_used;
  return {
    id,
    name: String(rawKey.owner ?? rawKey.name ?? "untitled"),
    prefix,
    full: freshFull,
    scope,
    createdAt: createdRaw ? String(createdRaw).slice(0, 10) : "—",
    expiresAt: expiresRaw ? String(expiresRaw).slice(0, 10) : "never",
    lastUsed: lastUsedRaw ? String(lastUsedRaw) : "never",
    status: String(rawKey.status ?? "active"),
  };
}

export default function KeysPage() {
  const keysQuery = useKeys();
  const createKey = useCreateKey();
  const revokeKey = useRevokeKey();
  const rotateKey = useRotateKey();

  const [open, setOpen] = React.useState(false);
  const [reveal, setReveal] = React.useState<Record<string, boolean>>({});
  const [fresh, setFresh] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    setFresh(loadFreshKeys());
  }, []);

  const rawKeys = (() => {
    const data = keysQuery.data as { items?: unknown[]; keys?: unknown[] } | undefined;
    const arr = data?.items ?? data?.keys ?? [];
    return Array.isArray(arr) ? (arr as Record<string, unknown>[]) : [];
  })();
  const keys: DisplayKey[] = rawKeys.map((k) => normalize(k, fresh[String(k.id ?? k.key_id ?? k.prefix ?? "")]));

  const create = async (owner: string, scope: "read" | "write" | "admin") => {
    try {
      const result = (await createKey.mutateAsync({ scope: [scope], owner })) as Record<string, unknown>;
      const id = String(result.id ?? result.key_id ?? "");
      const full = String(result.token ?? result.key ?? result.api_key ?? result.full ?? "");
      if (id && full) {
        saveFreshKey(id, full);
        setFresh((prev) => ({ ...prev, [id]: full }));
        setReveal((prev) => ({ ...prev, [id]: true }));
      }
      setOpen(false);
      toast.success("Key issued — copy it now, you won't see it again");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to issue key: ${msg}`);
    }
  };

  const revoke = async (id: string) => {
    try {
      await revokeKey.mutateAsync(id);
      dropFreshKey(id);
      setFresh((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      toast.success("Key revoked");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to revoke: ${msg}`);
    }
  };

  const rotate = async (id: string) => {
    try {
      const result = (await rotateKey.mutateAsync(id)) as Record<string, unknown>;
      const full = String(result.token ?? result.key ?? result.api_key ?? result.full ?? "");
      if (full) {
        saveFreshKey(id, full);
        setFresh((prev) => ({ ...prev, [id]: full }));
        setReveal((prev) => ({ ...prev, [id]: true }));
      }
      toast.success("Key rotated — copy the new value now");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to rotate: ${msg}`);
    }
  };

  const copy = (k: DisplayKey) => {
    const txt = k.full ?? k.prefix;
    navigator.clipboard.writeText(txt);
    toast.success("Copied to clipboard");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Keys"
        description="Issue keys for programmatic access. Scope every grant, expire by default, audit always."
        icon={KeyRound}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => keysQuery.refetch()}
              disabled={keysQuery.isFetching}
            >
              <RefreshCw className={`size-3.5 ${keysQuery.isFetching ? "animate-spin" : ""}`} />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="size-3.5" />
                  <span className="ml-1.5">New key</span>
                </Button>
              </DialogTrigger>
              <CreateKeyDialog onSubmit={create} loading={createKey.isPending} />
            </Dialog>
          </div>
        }
      />

      <div className="px-4 lg:px-6">
        {keysQuery.isLoading ? (
          <Card className="z-1">
            <CardContent className="py-4 space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </CardContent>
          </Card>
        ) : keysQuery.isError ? (
          <Card className="border-destructive/40 bg-destructive/5 z-1">
            <CardContent className="py-10 text-center text-sm">
              <p className="font-medium text-destructive">Failed to load keys</p>
              <p className="text-xs text-muted-foreground mt-1">
                {keysQuery.error instanceof Error ? keysQuery.error.message : "unknown error"}
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => keysQuery.refetch()}>
                <RefreshCw className="size-3.5" />
                <span className="ml-1.5">Retry</span>
              </Button>
            </CardContent>
          </Card>
        ) : keys.length === 0 ? (
          <Card className="border-dashed z-1">
            <CardContent className="py-16 text-center">
              <KeyRound className="size-8 mx-auto text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">No API keys yet.</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => setOpen(true)}>
                <Plus className="size-3.5" />
                <span className="ml-1.5">Issue first key</span>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="z-2">
            <CardContent className="p-0 overflow-hidden">
              <div className="divide-y">
                {keys.map((k, i) => (
                  <motion.div
                    key={k.id || `${k.prefix}-${i}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="px-4 py-3 hover:bg-accent/30 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-medium truncate">{k.name}</p>
                          <Badge
                            variant="outline"
                            className="text-[10px] font-mono uppercase h-4 px-1.5"
                            style={{
                              borderColor:
                                k.scope === "admin" ? "var(--destructive)" :
                                k.scope === "write" ? "var(--warning)" :
                                                      "var(--info)",
                              color:
                                k.scope === "admin" ? "var(--destructive)" :
                                k.scope === "write" ? "var(--warning)" :
                                                      "var(--info)",
                            }}
                          >
                            {k.scope}
                          </Badge>
                          {k.status !== "active" && (
                            <Badge variant="outline" className="text-[9px] font-mono uppercase h-4 px-1.5">
                              {k.status}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-2 max-w-full">
                          <code className="rounded-md bg-muted px-2 py-1 text-[11px] font-mono truncate border border-border/60">
                            {k.full && reveal[k.id]
                              ? k.full
                              : `${k.prefix}${"•".repeat(28)}`}
                          </code>
                          {k.full && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 shrink-0"
                              onClick={() => setReveal({ ...reveal, [k.id]: !reveal[k.id] })}
                              title="Toggle reveal"
                            >
                              {reveal[k.id] ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="size-7 shrink-0" onClick={() => copy(k)}>
                            <Copy className="size-3" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-3 mt-2 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="size-3" /> issued {k.createdAt}
                          </span>
                          <span>·</span>
                          <span>expires {k.expiresAt}</span>
                          <span>·</span>
                          <span>last used {k.lastUsed}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-foreground"
                          onClick={() => rotate(k.id)}
                          disabled={rotateKey.isPending}
                          title="Rotate key"
                        >
                          <RotateCw className={`size-3.5 ${rotateKey.isPending ? "animate-spin" : ""}`} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-destructive"
                          onClick={() => revoke(k.id)}
                          disabled={revokeKey.isPending}
                          title="Revoke key"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function CreateKeyDialog({
  onSubmit,
  loading,
}: {
  onSubmit: (name: string, scope: "read" | "write" | "admin") => Promise<void>;
  loading?: boolean;
}) {
  const [name, setName] = React.useState("");
  const [scope, setScope] = React.useState<"read" | "write" | "admin">("read");
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Issue an API key</DialogTitle>
        <DialogDescription>
          The full key is shown once. Copy it immediately — Indrajāla stores only the prefix.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Owner / label</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ci-deploy-bot"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Scope</Label>
          <Select value={scope} onValueChange={(v) => setScope(v as "read" | "write" | "admin")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="read">Read</SelectItem>
              <SelectItem value="write">Write</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button disabled={name.length < 3 || loading} onClick={() => onSubmit(name, scope)}>
          <Check className="size-3.5" />
          <span className="ml-1.5">{loading ? "Issuing…" : "Issue key"}</span>
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
