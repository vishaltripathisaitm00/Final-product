"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  UserPlus,
  Shield,
  Crown,
  Eye,
  Wrench,
  Check,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

interface Role {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  permissions: string[];
  accent: string;
}

const ROLES: Role[] = [
  {
    id: "owner",
    name: "Owner",
    icon: Crown,
    description: "Full sovereignty. Can modify every setting, key, and permission.",
    permissions: ["*"],
    accent: "var(--warning)",
  },
  {
    id: "admin",
    name: "Administrator",
    icon: Shield,
    description: "Operational lead. All controls except billing & ownership transfer.",
    permissions: ["cards:*", "agents:*", "platforms:*", "rbac:read", "rbac:write", "approvals:*", "sandbox:*", "settings:*"],
    accent: "var(--primary)",
  },
  {
    id: "operator",
    name: "Operator",
    icon: Wrench,
    description: "SRE / incident commander. Can approve and trigger remediation.",
    permissions: ["cards:*", "agents:read", "agents:dispatch", "platforms:read", "approvals:*", "sandbox:*"],
    accent: "var(--success)",
  },
  {
    id: "viewer",
    name: "Viewer",
    icon: Eye,
    description: "Read-only access. Sees everything, changes nothing.",
    permissions: ["cards:read", "agents:read", "platforms:read", "approvals:read", "sandbox:read"],
    accent: "var(--info)",
  },
];

interface Member {
  id: string;
  email: string;
  name: string;
  roleId: string;
  joined: string;
  lastSeen: string;
}

const SEED_MEMBERS: Member[] = [
  { id: "m1", email: "operator@indrajala.dev", name: "Operator", roleId: "owner", joined: "2026-01-08", lastSeen: "now" },
  { id: "m2", email: "sre@indrajala.dev", name: "SRE Lead", roleId: "operator", joined: "2026-02-14", lastSeen: "12m ago" },
  { id: "m3", email: "viewer@indrajala.dev", name: "Auditor", roleId: "viewer", joined: "2026-03-21", lastSeen: "1h ago" },
];

const STORAGE_KEY = "aether.rbac.members";

export default function RbacPage() {
  const [members, setMembers] = React.useState<Member[]>([]);
  const [inviteOpen, setInviteOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      setMembers(raw ? JSON.parse(raw) : SEED_MEMBERS);
    } catch {
      setMembers(SEED_MEMBERS);
    }
  }, []);

  const persist = (next: Member[]) => {
    setMembers(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };

  const updateRole = (id: string, roleId: string) => {
    persist(members.map((m) => (m.id === id ? { ...m, roleId } : m)));
    toast.success("Role updated");
  };

  const invite = (email: string, roleId: string) => {
    const next: Member = {
      id: crypto.randomUUID(),
      email,
      name: email.split("@")[0],
      roleId,
      joined: new Date().toISOString().slice(0, 10),
      lastSeen: "pending",
    };
    persist([next, ...members]);
    setInviteOpen(false);
    toast.success(`Invitation sent to ${email}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Control"
        description="Roles, permissions, and team members. Every action attributable, every grant revocable."
        icon={ShieldCheck}
        actions={
          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <UserPlus className="size-3.5" />
                <span className="ml-1.5">Invite member</span>
              </Button>
            </DialogTrigger>
            <InviteDialog onSubmit={invite} />
          </Dialog>
        }
      />

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="members">
          <TabsList>
            <TabsTrigger value="members">
              Members <Badge variant="secondary" className="ml-1.5 h-4 text-[10px]">{members.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="roles">
              Roles <Badge variant="secondary" className="ml-1.5 h-4 text-[10px]">{ROLES.length}</Badge>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="members" className="mt-4">
            <Card>
              <CardContent className="p-0 overflow-hidden">
                <div className="divide-y">
                  {members.map((m, i) => {
                    const role = ROLES.find((r) => r.id === m.roleId) ?? ROLES[3];
                    return (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors"
                      >
                        <Avatar className="size-9">
                          <AvatarFallback className="bg-gradient-to-br from-primary/30 to-info/30 text-foreground text-xs">
                            {m.name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium truncate">{m.name}</p>
                            {m.lastSeen === "pending" && (
                              <Badge variant="outline" className="text-[9px] font-mono h-4 px-1.5">PENDING</Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground font-mono truncate">{m.email}</p>
                        </div>
                        <div className="hidden sm:block text-right">
                          <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">last seen</p>
                          <p className="text-xs font-mono">{m.lastSeen}</p>
                        </div>
                        <Select value={m.roleId} onValueChange={(v) => updateRole(m.id, v)}>
                          <SelectTrigger className="w-32 h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ROLES.map((r) => (
                              <SelectItem key={r.id} value={r.id} className="text-xs">
                                {r.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono uppercase shrink-0"
                          style={{ borderColor: role.accent, color: role.accent }}
                        >
                          {role.name}
                        </Badge>
                      </motion.div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="roles" className="mt-4">
            <div className="spatial-grid spatial-grid-2">
              {ROLES.map((r, i) => {
                const Icon = r.icon;
                return (
                  <motion.div
                    key={r.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="float-panel z-2"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="size-11 rounded-xl flex items-center justify-center shrink-0"
                        style={{ background: `color-mix(in oklch, ${r.accent} 14%, transparent)`, color: r.accent }}
                      >
                        <Icon className="size-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold">{r.name}</p>
                          <Badge variant="secondary" className="text-[10px] font-mono">
                            {members.filter((m) => m.roleId === r.id).length}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          {r.description}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 pt-3 border-t border-border/40">
                      <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">
                        Permissions
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {r.permissions.map((p) => (
                          <code
                            key={p}
                            className="rounded-md bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono"
                          >
                            {p}
                          </code>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function InviteDialog({ onSubmit }: { onSubmit: (email: string, roleId: string) => void }) {
  const [email, setEmail] = React.useState("");
  const [roleId, setRoleId] = React.useState("viewer");
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Invite team member</DialogTitle>
        <DialogDescription>They&apos;ll receive a sign-in link with their assigned role.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="teammate@indrajala.dev" />
        </div>
        <div className="space-y-1.5">
          <Label>Role</Label>
          <Select value={roleId} onValueChange={setRoleId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button disabled={!email.includes("@")} onClick={() => onSubmit(email, roleId)}>
          <Check className="size-3.5" />
          <span className="ml-1.5">Send invite</span>
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
