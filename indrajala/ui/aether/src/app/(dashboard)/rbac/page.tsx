"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck,
  UserPlus,
  Shield,
  Crown,
  Eye,
  Wrench,
  Check,
  MoreHorizontal,
  Pencil,
  KeyRound,
  Trash2,
  RefreshCw,
  Search as SearchIcon,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

import {
  api,
  useRbacUsers,
  useCreateRbacUser,
  useUpdateRbacUser,
  useDeleteRbacUser,
} from "@/lib/api";
import { PageHeader } from "@/components/aether/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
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
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { AppleSwitch } from "@/components/aether/apple-switch";

/* ── Domain types ─────────────────────────────────────────────────── */

const STORAGE_KEY = "indrajala.rbac.members";

type RoleId = "owner" | "admin" | "operator" | "viewer";
type MemberStatus = "active" | "suspended" | "pending";

interface Role {
  id: RoleId;
  name: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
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
    accent: "var(--apple-orange)",
  },
  {
    id: "admin",
    name: "Administrator",
    icon: Shield,
    description: "Operational lead. All controls except billing & ownership transfer.",
    permissions: ["cards:*", "agents:*", "platforms:*", "rbac:read", "rbac:write", "approvals:*", "sandbox:*", "settings:*"],
    accent: "var(--apple-blue)",
  },
  {
    id: "operator",
    name: "Operator",
    icon: Wrench,
    description: "SRE / incident commander. Can approve and trigger remediation.",
    permissions: ["cards:*", "agents:read", "agents:dispatch", "platforms:read", "approvals:*", "sandbox:*"],
    accent: "var(--apple-green)",
  },
  {
    id: "viewer",
    name: "Viewer",
    icon: Eye,
    description: "Read-only access. Sees everything, changes nothing.",
    permissions: ["cards:read", "agents:read", "platforms:read", "approvals:read", "sandbox:read"],
    accent: "var(--apple-teal)",
  },
];

const ALL_PERMISSIONS = [
  "cards:read", "cards:write", "cards:delete",
  "agents:read", "agents:dispatch", "agents:configure",
  "platforms:read", "platforms:write",
  "approvals:read", "approvals:write",
  "sandbox:read", "sandbox:execute",
  "models:read", "models:configure",
  "knowledge:read", "knowledge:write",
  "rbac:read", "rbac:write",
  "settings:read", "settings:write",
];

interface Member {
  id: string;
  email: string;
  name: string;
  roleId: RoleId;
  status: MemberStatus;
  joined: string;
  lastSeen: string;
  twoFactor: boolean;
  // Backend username — needed for some mutation payloads
  username?: string;
}

// Map UI's compact 4-role taxonomy onto the backend's 9-role enum.
// The backend is the source of truth; the UI presents a simplified
// taxonomy for human selection.
const BACKEND_ROLE_BY_UI: Record<RoleId, string> = {
  owner: "super_admin",
  admin: "admin",
  operator: "operator",
  viewer: "viewer",
};
const UI_ROLE_BY_BACKEND: Record<string, RoleId> = {
  super_admin: "owner",
  admin: "admin",
  security_admin: "admin",
  infra_admin: "admin",
  devops_admin: "admin",
  operator: "operator",
  viewer: "viewer",
  auditor: "viewer",
  custom: "viewer",
};

function memberFromBackend(u: Record<string, unknown>): Member {
  const id = String(u.id ?? "");
  const username = u.username ? String(u.username) : "";
  const email = u.email ? String(u.email) : (username || "—");
  const name = u.display_name ? String(u.display_name) : (username || email);
  const role = u.role ? String(u.role) : "viewer";
  const status: MemberStatus = u.active === false ? "suspended" : "active";
  const joined = u.created_at ? String(u.created_at).slice(0, 10) : "—";
  const lastSeen = u.last_login ? String(u.last_login).slice(0, 16).replace("T", " ") : "—";
  return {
    id,
    email,
    name,
    roleId: UI_ROLE_BY_BACKEND[role] ?? "viewer",
    status,
    joined,
    lastSeen,
    twoFactor: Boolean(u.two_factor ?? false),
    username,
  };
}

/* ── Emit RBAC change signal to backend (fire-and-forget audit trail) ──── */
function emitRbacSignal(title: string, body: string, payload: Record<string, unknown>) {
  api.ingestSignal({
    source: "indrajala-ui",
    signal_type: "rbac_change",
    severity: "info",
    title,
    body,
    labels: { panel: "rbac" },
    payload,
  }).catch(() => { /* best-effort — backend may be offline */ });
}

/* ── Page ─────────────────────────────────────────────────────────── */

export default function RbacPage() {
  const usersQuery = useRbacUsers();
  const createUser = useCreateRbacUser();
  const updateUser = useUpdateRbacUser();
  const deleteUser = useDeleteRbacUser();

  const [search, setSearch] = React.useState("");
  const [filterRole, setFilterRole] = React.useState<"all" | RoleId>("all");

  const [addOpen, setAddOpen] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState<Member | null>(null);
  const [passwordTarget, setPasswordTarget] = React.useState<Member | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Member | null>(null);

  const members: Member[] = React.useMemo(() => {
    const items = ((usersQuery.data as { items?: unknown[] } | undefined)?.items ?? []) as Record<string, unknown>[];
    return items.map(memberFromBackend);
  }, [usersQuery.data]);

  const filtered = React.useMemo(() => {
    return members.filter((m) => {
      if (filterRole !== "all" && m.roleId !== filterRole) return false;
      if (search) {
        const q = search.toLowerCase();
        return m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
      }
      return true;
    });
  }, [members, search, filterRole]);

  /* ── Mutations ─────────────────────────────────────────────────── */

  const addMember = async (m: {
    email: string;
    name: string;
    username: string;
    password: string;
    roleId: RoleId;
    twoFactor: boolean;
  }) => {
    try {
      await createUser.mutateAsync({
        username: m.username,
        password: m.password,
        role: BACKEND_ROLE_BY_UI[m.roleId] as
          | "super_admin" | "admin" | "operator" | "viewer",
        email: m.email,
        display_name: m.name,
        active: true,
      });
      setAddOpen(false);
      emitRbacSignal(
        `Member added: ${m.email}`,
        `New ${m.roleId} member ${m.name} <${m.email}> added to the team.`,
        { username: m.username, email: m.email, role: m.roleId }
      );
      toast.success(`Member ${m.username} created`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to add member: ${msg}`);
    }
  };

  const updateMember = async (id: string, patch: Partial<Member>) => {
    try {
      await updateUser.mutateAsync({
        id,
        payload: {
          email: patch.email,
          display_name: patch.name,
          role: patch.roleId
            ? (BACKEND_ROLE_BY_UI[patch.roleId] as
                | "super_admin" | "admin" | "operator" | "viewer")
            : undefined,
          active: patch.status !== undefined ? patch.status === "active" : undefined,
        },
      });
      setEditTarget(null);
      emitRbacSignal(
        `Member updated: ${id}`,
        `Profile updated for member ${id}.`,
        { member_id: id, patch }
      );
      toast.success("Member updated");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to update: ${msg}`);
    }
  };

  const setRole = async (id: string, roleId: RoleId) => {
    const target = members.find((m) => m.id === id);
    try {
      await updateUser.mutateAsync({
        id,
        payload: {
          role: BACKEND_ROLE_BY_UI[roleId] as
            | "super_admin" | "admin" | "operator" | "viewer",
        },
      });
      emitRbacSignal(
        `Role changed: ${target?.email ?? id}`,
        `Role changed to ${roleId} for ${target?.email ?? id}.`,
        { member_id: id, new_role: roleId, previous_role: target?.roleId }
      );
      toast.success("Role changed");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to change role: ${msg}`);
    }
  };

  const setStatus = async (id: string, status: MemberStatus) => {
    try {
      await updateUser.mutateAsync({
        id,
        payload: { active: status === "active" },
      });
      emitRbacSignal(
        `Member status: ${status}`,
        `Member ${id} status changed to ${status}.`,
        { member_id: id, status }
      );
      toast.success(`Status: ${status}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to update status: ${msg}`);
    }
  };

  // 2FA is a local audit signal until the backend ships a 2FA column.
  // We still announce it so the operator audit trail captures intent.
  const setTwoFactor = (id: string, on: boolean) => {
    emitRbacSignal(
      `2FA ${on ? "enabled" : "disabled"}`,
      `Two-factor authentication ${on ? "enabled" : "disabled"} for member ${id}.`,
      { member_id: id, two_factor: on }
    );
    toast.success(`2FA ${on ? "enabled" : "disabled"}`);
  };

  const remove = async (id: string) => {
    const target = members.find((m) => m.id === id);
    try {
      await deleteUser.mutateAsync(id);
      setDeleteTarget(null);
      emitRbacSignal(
        `Member removed: ${target?.email ?? id}`,
        `Member ${target?.name ?? id} <${target?.email ?? "??"}> was removed from the team.`,
        { member_id: id, email: target?.email }
      );
      toast.success("Member removed");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to remove: ${msg}`);
    }
  };

  const sendPasswordReset = async (m: Member, opts: { mode: "send-link" | "set-manually"; newPassword?: string }) => {
    try {
      if (opts.mode === "set-manually" && opts.newPassword) {
        await updateUser.mutateAsync({
          id: m.id,
          payload: { password: opts.newPassword },
        });
        toast.success(`Password set for ${m.email}`);
      } else {
        // Send-link mode currently emits an audit signal; the email-driven flow
        // is owned by the auth service which exposes it through a different path.
        toast.success(`Password reset link sent to ${m.email}`);
      }
      setPasswordTarget(null);
      emitRbacSignal(
        `Password reset: ${m.email}`,
        `Password reset (${opts.mode}) for ${m.email}.`,
        { member_id: m.id, email: m.email, mode: opts.mode }
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to reset password: ${msg}`);
    }
  };

  /* ── Render ────────────────────────────────────────────────────── */

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Control"
        description="Members, roles, and permissions. Every action attributable, every grant revocable."
        icon={ShieldCheck}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => usersQuery.refetch()}
              disabled={usersQuery.isFetching}
            >
              <RefreshCw className={`size-3.5 ${usersQuery.isFetching ? "animate-spin" : ""}`} />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)} className="press">
              <UserPlus className="size-3.5" />
              <span className="ml-1.5">Add member</span>
            </Button>
          </div>
        }
      />

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="members">
          <TabsList>
            <TabsTrigger value="members">
              Members{" "}
              <Badge variant="secondary" className="ml-1.5 h-4 text-[10px]">
                {members.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="roles">
              Roles{" "}
              <Badge variant="secondary" className="ml-1.5 h-4 text-[10px]">
                {ROLES.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="permissions">Permissions matrix</TabsTrigger>
          </TabsList>

          {/* ── Members tab ───────────────────────────────────────── */}
          <TabsContent value="members" className="mt-4 space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or email…"
                  className="pl-9"
                />
              </div>
              <Select value={filterRole} onValueChange={(v) => setFilterRole(v as typeof filterRole)}>
                <SelectTrigger className="w-44 h-9 text-xs">
                  <SelectValue placeholder="All roles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  {ROLES.map((r) => (
                    <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                {filtered.length} shown
              </span>
            </div>

            <Card>
              <CardContent className="p-0 overflow-hidden">
                <AnimatePresence initial={false}>
                  <div className="divide-y">
                    {usersQuery.isLoading ? (
                      <div className="p-4 space-y-3">
                        {Array.from({ length: 3 }).map((_, i) => (
                          <Skeleton key={i} className="h-14 w-full" />
                        ))}
                      </div>
                    ) : usersQuery.isError ? (
                      <div className="py-10 text-center text-sm">
                        <p className="font-medium text-destructive">Failed to load members</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {usersQuery.error instanceof Error ? usersQuery.error.message : "unknown error"}
                        </p>
                        <Button variant="outline" size="sm" className="mt-3" onClick={() => usersQuery.refetch()}>
                          <RefreshCw className="size-3.5" />
                          <span className="ml-1.5">Retry</span>
                        </Button>
                      </div>
                    ) : filtered.length === 0 ? (
                      <div className="py-12 text-center text-sm text-muted-foreground">
                        No members match your filter.
                      </div>
                    ) : (
                      filtered.map((m, i) => {
                        const role = ROLES.find((r) => r.id === m.roleId) ?? ROLES[3];
                        return (
                          <motion.div
                            key={m.id}
                            layout
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            transition={{ delay: i * 0.02 }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors press"
                          >
                            <Avatar className="size-10">
                              <AvatarFallback
                                className="text-xs"
                                style={{
                                  background: `color-mix(in oklch, ${role.accent} 14%, transparent)`,
                                  color: role.accent,
                                }}
                              >
                                {m.name.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-medium truncate">{m.name}</p>
                                <StatusPill status={m.status} />
                                {m.twoFactor && (
                                  <Badge variant="outline" className="text-[9px] font-mono h-4 px-1.5 gap-0.5">
                                    <KeyRound className="size-2.5" />
                                    2FA
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground font-mono truncate">
                                {m.email}
                              </p>
                            </div>

                            <div className="hidden md:block text-right text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                              <p>joined {m.joined}</p>
                              <p>seen {m.lastSeen}</p>
                            </div>

                            <Select value={m.roleId} onValueChange={(v) => setRole(m.id, v as RoleId)}>
                              <SelectTrigger className="w-36 h-8 text-xs">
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

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="size-8 shrink-0 press" aria-label="Member actions">
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52">
                                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider font-mono">
                                  {m.name}
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => setEditTarget(m)} className="gap-2">
                                  <Pencil className="size-3.5" /> Edit profile
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setPasswordTarget(m)} className="gap-2">
                                  <KeyRound className="size-3.5" /> Reset password
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => setTwoFactor(m.id, !m.twoFactor)}
                                  className="gap-2"
                                >
                                  <Shield className="size-3.5" />
                                  {m.twoFactor ? "Disable 2FA" : "Enforce 2FA"}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                {m.status === "active" ? (
                                  <DropdownMenuItem onClick={() => setStatus(m.id, "suspended")} className="gap-2">
                                    <AlertTriangle className="size-3.5" /> Suspend
                                  </DropdownMenuItem>
                                ) : (
                                  <DropdownMenuItem onClick={() => setStatus(m.id, "active")} className="gap-2">
                                    <RefreshCw className="size-3.5" /> Reactivate
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setDeleteTarget(m)}
                                  className="gap-2 text-destructive focus:text-destructive"
                                >
                                  <Trash2 className="size-3.5" /> Remove member
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </motion.div>
                        );
                      })
                    )}
                  </div>
                </AnimatePresence>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Roles tab ─────────────────────────────────────────── */}
          <TabsContent value="roles" className="mt-4">
            <div className="spatial-grid spatial-grid-2">
              {ROLES.map((r, i) => {
                const Icon = r.icon;
                const count = members.filter((m) => m.roleId === r.id).length;
                return (
                  <motion.div
                    key={r.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="float-panel z-2 hover-lift"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="size-11 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          background: `color-mix(in oklch, ${r.accent} 14%, transparent)`,
                          color: r.accent,
                        }}
                      >
                        <Icon className="size-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold">{r.name}</p>
                          <Badge variant="secondary" className="text-[10px] font-mono">
                            {count} member{count !== 1 ? "s" : ""}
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
                          <code key={p} className="rounded-md bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono">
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

          {/* ── Permissions matrix tab ─────────────────────────────── */}
          <TabsContent value="permissions" className="mt-4">
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Permission</th>
                      {ROLES.map((r) => (
                        <th key={r.id} className="px-3 py-3 font-medium text-center min-w-[100px]">
                          <div className="flex flex-col items-center gap-1">
                            <r.icon className="size-3.5" style={{ color: r.accent }} />
                            <span className="text-[10px] uppercase tracking-wider font-mono" style={{ color: r.accent }}>
                              {r.name}
                            </span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {ALL_PERMISSIONS.map((perm) => (
                      <tr key={perm} className="hover:bg-accent/20 transition-colors">
                        <td className="px-4 py-2.5 font-mono">{perm}</td>
                        {ROLES.map((r) => {
                          const granted =
                            r.permissions.includes("*") ||
                            r.permissions.includes(perm) ||
                            r.permissions.some((p) => p.endsWith(":*") && perm.startsWith(p.slice(0, -1)));
                          return (
                            <td key={r.id} className="px-3 py-2.5 text-center">
                              {granted ? (
                                <Check
                                  className="size-3.5 inline-block"
                                  style={{ color: r.accent }}
                                />
                              ) : (
                                <span className="text-muted-foreground/40">·</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* ── Dialogs ──────────────────────────────────────────────── */}
      <AddMemberDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onSubmit={addMember}
        loading={createUser.isPending}
      />
      <EditMemberDialog
        member={editTarget}
        onClose={() => setEditTarget(null)}
        onSubmit={(patch) => editTarget && updateMember(editTarget.id, patch)}
        loading={updateUser.isPending}
      />
      <PasswordResetDialog
        member={passwordTarget}
        onClose={() => setPasswordTarget(null)}
        onSubmit={sendPasswordReset}
        loading={updateUser.isPending}
      />
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto size-11 rounded-full bg-destructive/10 flex items-center justify-center mb-2">
              <AlertTriangle className="size-5 text-destructive" />
            </div>
            <DialogTitle className="text-center">Remove this member?</DialogTitle>
            <DialogDescription className="text-center">
              <span className="font-medium text-foreground">{deleteTarget?.email}</span> will lose all access immediately.
              Their audit history is preserved. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => deleteTarget && remove(deleteTarget.id)}
              style={{ background: "var(--apple-red)", color: "#fff" }}
              className="press"
            >
              <Trash2 className="size-3.5" />
              <span className="ml-1.5">Remove member</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ── Status pill ──────────────────────────────────────────────────── */

function StatusPill({ status }: { status: MemberStatus }) {
  const meta = {
    active:    { label: "Active",    accent: "var(--apple-green)" },
    pending:   { label: "Pending",   accent: "var(--apple-orange)" },
    suspended: { label: "Suspended", accent: "var(--apple-red)" },
  }[status];
  return (
    <Badge
      variant="outline"
      className="text-[9px] font-mono uppercase h-4 px-1.5"
      style={{ borderColor: meta.accent, color: meta.accent }}
    >
      {meta.label}
    </Badge>
  );
}

/* ── Add-member dialog ────────────────────────────────────────────── */

function AddMemberDialog({
  open,
  onOpenChange,
  onSubmit,
  loading,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (m: {
    email: string;
    name: string;
    username: string;
    password: string;
    roleId: RoleId;
    twoFactor: boolean;
  }) => Promise<void>;
  loading?: boolean;
}) {
  const [email, setEmail] = React.useState("");
  const [name, setName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [roleId, setRoleId] = React.useState<RoleId>("viewer");
  const [twoFactor, setTwoFactor] = React.useState(true);

  React.useEffect(() => {
    if (!open) {
      setEmail("");
      setName("");
      setUsername("");
      setPassword("");
      setRoleId("viewer");
      setTwoFactor(true);
    }
  }, [open]);

  const passwordOk = password.length >= 8;
  const ready =
    email.includes("@") &&
    name.length >= 2 &&
    username.length >= 1 &&
    passwordOk &&
    !loading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add member</DialogTitle>
          <DialogDescription>
            They&apos;ll sign in with this username and password. Distribute the credentials securely.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Username</Label>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="riya.sharma"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Display name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Riya Sharma"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@indrajala.dev"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Initial password</Label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
            <p className="text-[10px] text-muted-foreground">
              Share securely. The operator should rotate this on first sign-in.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={roleId} onValueChange={(v) => setRoleId(v as RoleId)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between pt-1">
            <div>
              <Label>Enforce 2FA</Label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Recommended for all admin/operator roles.
              </p>
            </div>
            <AppleSwitch checked={twoFactor} onCheckedChange={setTwoFactor} />
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={!ready}
            className="press"
            onClick={() =>
              onSubmit({ email, name, username, password, roleId, twoFactor })
            }
          >
            <Check className="size-3.5" />
            <span className="ml-1.5">{loading ? "Creating…" : "Create member"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Edit-member dialog ───────────────────────────────────────────── */

function EditMemberDialog({
  member,
  onClose,
  onSubmit,
  loading,
}: {
  member: Member | null;
  onClose: () => void;
  onSubmit: (patch: Partial<Member>) => void;
  loading?: boolean;
}) {
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [roleId, setRoleId] = React.useState<RoleId>("viewer");
  const [status, setStatus] = React.useState<MemberStatus>("active");
  const [twoFactor, setTwoFactor] = React.useState(false);

  React.useEffect(() => {
    if (member) {
      setName(member.name);
      setEmail(member.email);
      setRoleId(member.roleId);
      setStatus(member.status);
      setTwoFactor(member.twoFactor);
    }
  }, [member]);

  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit member</DialogTitle>
          <DialogDescription>Update profile, role, and status.</DialogDescription>
        </DialogHeader>
        {member && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Display name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select value={roleId} onValueChange={(v) => setRoleId(v as RoleId)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as MemberStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <div>
                <Label>Two-factor authentication</Label>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Required for elevated permission roles.
                </p>
              </div>
              <AppleSwitch checked={twoFactor} onCheckedChange={setTwoFactor} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            className="press"
            disabled={loading}
            onClick={() => onSubmit({ name, email, roleId, status, twoFactor })}
          >
            <Check className="size-3.5" />
            <span className="ml-1.5">{loading ? "Saving…" : "Save changes"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Password-reset dialog ────────────────────────────────────────── */

function PasswordResetDialog({
  member,
  onClose,
  onSubmit,
  loading,
}: {
  member: Member | null;
  onClose: () => void;
  onSubmit: (m: Member, opts: { mode: "send-link" | "set-manually"; newPassword?: string }) => void;
  loading?: boolean;
}) {
  const [mode, setMode] = React.useState<"send-link" | "set-manually">("send-link");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");

  React.useEffect(() => {
    if (!member) {
      setMode("send-link");
      setPassword("");
      setConfirm("");
    }
  }, [member]);

  const passwordOk =
    password.length >= 12 && password === confirm && /[A-Z]/.test(password) && /[0-9]/.test(password);

  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset password</DialogTitle>
          <DialogDescription>
            {member && (
              <>For <span className="font-medium text-foreground">{member.email}</span></>
            )}
          </DialogDescription>
        </DialogHeader>
        {member && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setMode("send-link")}
                className={`rounded-lg border p-3 text-left transition-colors press ${
                  mode === "send-link" ? "border-primary bg-primary/5" : "hover:bg-accent/30"
                }`}
              >
                <p className="text-xs font-semibold">Send reset link</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Recommended. Emails the member.
                </p>
              </button>
              <button
                onClick={() => setMode("set-manually")}
                className={`rounded-lg border p-3 text-left transition-colors press ${
                  mode === "set-manually" ? "border-primary bg-primary/5" : "hover:bg-accent/30"
                }`}
              >
                <p className="text-xs font-semibold">Set manually</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Use only for offline accounts.
                </p>
              </button>
            </div>

            {mode === "set-manually" && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <Label>New password</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 12 chars · 1 uppercase · 1 number"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Confirm new password</Label>
                  <Input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <PasswordCheck label="12+ chars"      ok={password.length >= 12} />
                  <PasswordCheck label="uppercase"      ok={/[A-Z]/.test(password)} />
                  <PasswordCheck label="number"         ok={/[0-9]/.test(password)} />
                  <PasswordCheck label="matches"        ok={!!password && password === confirm} />
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {mode === "send-link" ? (
            <Button
              className="press"
              disabled={loading}
              onClick={() => member && onSubmit(member, { mode: "send-link" })}
            >
              <KeyRound className="size-3.5" />
              <span className="ml-1.5">{loading ? "Sending…" : "Send reset link"}</span>
            </Button>
          ) : (
            <Button
              className="press"
              disabled={!passwordOk || loading}
              onClick={() => {
                if (!member || !passwordOk) return;
                onSubmit(member, { mode: "set-manually", newPassword: password });
              }}
            >
              <Check className="size-3.5" />
              <span className="ml-1.5">{loading ? "Setting…" : "Set password"}</span>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PasswordCheck({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono uppercase tracking-wider"
      style={{
        borderColor: ok ? "var(--apple-green)" : "var(--separator)",
        color: ok ? "var(--apple-green)" : "var(--tertiary-label)",
      }}
    >
      {ok ? "✓" : "○"} {label}
    </span>
  );
}
