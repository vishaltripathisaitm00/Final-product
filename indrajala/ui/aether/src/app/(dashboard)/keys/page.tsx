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

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  full: string;
  scope: "read" | "write" | "admin";
  createdAt: string;
  expiresAt: string;
  lastUsed: string;
}

const STORAGE_KEY = "aether.api.keys";

function genKey(): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "ija_";
  for (let i = 0; i < 40; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export default function KeysPage() {
  const [keys, setKeys] = React.useState<ApiKey[]>([]);
  const [open, setOpen] = React.useState(false);
  const [reveal, setReveal] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setKeys(JSON.parse(raw));
    } catch {}
  }, []);

  const persist = (next: ApiKey[]) => {
    setKeys(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };

  const create = (name: string, scope: "read" | "write" | "admin", days: number) => {
    const full = genKey();
    const created: ApiKey = {
      id: crypto.randomUUID(),
      name,
      prefix: full.slice(0, 12),
      full,
      scope,
      createdAt: new Date().toISOString().slice(0, 10),
      expiresAt: new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10),
      lastUsed: "never",
    };
    persist([created, ...keys]);
    setOpen(false);
    setReveal({ [created.id]: true });
    toast.success("Key issued — copy it now, you won't see it again");
  };

  const revoke = (id: string) => {
    persist(keys.filter((k) => k.id !== id));
    toast.success("Key revoked");
  };

  const copy = (k: ApiKey) => {
    navigator.clipboard.writeText(k.full);
    toast.success("Copied to clipboard");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Keys"
        description="Issue keys for programmatic access. Scope every grant, expire by default, audit always."
        icon={KeyRound}
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="size-3.5" />
                <span className="ml-1.5">New key</span>
              </Button>
            </DialogTrigger>
            <CreateKeyDialog onSubmit={create} />
          </Dialog>
        }
      />

      <div className="px-4 lg:px-6">
        {keys.length === 0 ? (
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
                    key={k.id}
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
                        </div>
                        <div className="flex items-center gap-2 mt-2 max-w-full">
                          <code className="rounded-md bg-muted px-2 py-1 text-[11px] font-mono truncate border border-border/60">
                            {reveal[k.id] ? k.full : `${k.prefix}${"•".repeat(28)}`}
                          </code>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 shrink-0"
                            onClick={() => setReveal({ ...reveal, [k.id]: !reveal[k.id] })}
                          >
                            {reveal[k.id] ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                          </Button>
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
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive shrink-0"
                        onClick={() => revoke(k.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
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
}: {
  onSubmit: (name: string, scope: "read" | "write" | "admin", days: number) => void;
}) {
  const [name, setName] = React.useState("");
  const [scope, setScope] = React.useState<"read" | "write" | "admin">("read");
  const [days, setDays] = React.useState("90");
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
          <Label>Label</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ci-deploy-bot" />
        </div>
        <div className="grid grid-cols-2 gap-3">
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
          <div className="space-y-1.5">
            <Label>Expires in</Label>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="7">7 days</SelectItem>
                <SelectItem value="30">30 days</SelectItem>
                <SelectItem value="90">90 days</SelectItem>
                <SelectItem value="180">180 days</SelectItem>
                <SelectItem value="365">365 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button disabled={name.length < 3} onClick={() => onSubmit(name, scope, parseInt(days))}>
          <Check className="size-3.5" />
          <span className="ml-1.5">Issue key</span>
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
