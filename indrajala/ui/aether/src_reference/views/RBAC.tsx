import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { defaultPermissions, hasPermission, roleDescriptions, roleLabels } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { I } from "@/lib/icons";
import { Modal } from "@/components/Modal";
import { DataTable } from "@/components/DataTable";
import type { AuthRole, AuthUser, CustomRole } from "@/lib/types";

const ROLE_OPTIONS: AuthRole[] = ["super_admin", "admin", "security_admin", "infra_admin", "devops_admin", "operator", "viewer", "auditor", "custom"];
const TABS = ["users", "roles", "permissions", "audit", "security"] as const;
type Tab = (typeof TABS)[number];

export function RBAC() {
  const qc = useQueryClient();
  const role = useAuth((state) => state.role);
  const customPermissions = useAuth((state) => state.customPermissions);
  const canViewRbac = hasPermission(role, "rbac_view", customPermissions);
  const canViewAudit = hasPermission(role, "audit_view", customPermissions);
  const canManage = hasPermission(role, "rbac_manage", customPermissions);
  const push = useToasts((state) => state.push);
  const setCtx = useSelection((state) => state.setCtx);
  const setDrawer = useUI((state) => state.setDrawer);
  const [tab, setTab] = useState<Tab>("users");
  const [userOpen, setUserOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [userForm, setUserForm] = useState({ username: "", password: "", role: "viewer" as AuthRole, email: "", display_name: "", active: true });
  const [roleForm, setRoleForm] = useState({ name: "", description: "", permissions: [] as string[] });

  const users = useQuery({ queryKey: ["rbac-users"], queryFn: api.rbacUsers, enabled: canViewRbac });
  const roles = useQuery({ queryKey: ["rbac-roles"], queryFn: api.rbacRoles });
  const audit = useQuery({ queryKey: ["rbac-audit"], queryFn: api.rbacAudit, enabled: canViewAudit });

  const createUser = useMutation({
    mutationFn: api.createRbacUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rbac-users"] });
      setUserOpen(false);
      resetUserForm();
      push({ title: "User created", tone: "ok" });
    },
    onError: (err) => push({ title: "User create failed", body: err instanceof Error ? err.message : "Check RBAC permissions.", tone: "err" }),
  });

  const updateUser = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<AuthUser> & { password?: string } }) => api.updateRbacUser(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rbac-users"] });
      setUserOpen(false);
      resetUserForm();
      push({ title: "User updated", tone: "ok" });
    },
    onError: (err) => push({ title: "User update failed", body: err instanceof Error ? err.message : "Check RBAC permissions.", tone: "err" }),
  });

  const deleteUser = useMutation({
    mutationFn: api.deleteRbacUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rbac-users"] });
      push({ title: "User deleted", tone: "ok" });
    },
    onError: (err) => push({ title: "Delete failed", body: err instanceof Error ? err.message : "Check RBAC permissions.", tone: "err" }),
  });

  const createRole = useMutation({
    mutationFn: api.createCustomRole,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rbac-roles"] });
      setRoleOpen(false);
      setRoleForm({ name: "", description: "", permissions: [] });
      push({ title: "Custom role created", tone: "ok" });
    },
    onError: (err) => push({ title: "Role create failed", body: err instanceof Error ? err.message : "Check role form.", tone: "err" }),
  });

  const stats = useMemo(() => {
    const list = users.data ?? [];
    return {
      total: list.length,
      active: list.filter((user) => user.active).length,
      admins: list.filter((user) => ["super_admin", "admin"].includes(user.role)).length,
      customRoles: roles.data?.custom.length ?? 0,
    };
  }, [roles.data, users.data]);
  const visibleTabs = useMemo(() => TABS.filter((item) => item !== "audit" || canViewAudit), [canViewAudit]);
  const activeTab = visibleTabs.includes(tab) ? tab : "users";

  const resetUserForm = () => {
    setEditingUser(null);
    setUserForm({ username: "", password: "", role: "viewer", email: "", display_name: "", active: true });
  };

  const editUser = (user: AuthUser) => {
    setEditingUser(user);
    setUserForm({ username: user.username, password: "", role: user.role, email: user.email ?? "", display_name: user.display_name ?? "", active: user.active });
    setUserOpen(true);
  };

  const inspect = (title: string, data: unknown) => {
    setCtx({ title, kind: "info", data });
    setDrawer("open");
  };

  const saveUser = () => {
    const payload = {
      username: userForm.username.trim(),
      password: userForm.password,
      role: userForm.role,
      email: userForm.email.trim(),
      display_name: userForm.display_name.trim(),
      active: userForm.active,
    };
    if (editingUser) {
      const { username: _username, ...rest } = payload;
      updateUser.mutate({ id: editingUser.id, data: Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== "")) as Partial<AuthUser> & { password?: string } });
    } else {
      createUser.mutate(payload);
    }
  };

  return (
    <div className="flex flex-col gap-5 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="panel-kicker">System · RBAC</div>
          <h1 className="mt-1 font-display text-3xl md:text-4xl font-bold tracking-tight text-ink-hi">RBAC Command Center</h1>
          <p className="mt-1 max-w-3xl text-ink-muted">Users, roles, permissions, audit trails, and role-based panel visibility.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => { users.refetch(); audit.refetch(); roles.refetch(); }}><I.refresh width={14} height={14} /> Sync</button>
          {canManage && <button className="btn btn-sm btn-primary" onClick={() => { resetUserForm(); setUserOpen(true); }}><I.plus width={14} height={14} /> User</button>}
        </div>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Metric label="Users" value={stats.total} tone="info" />
        <Metric label="Active" value={stats.active} tone="ok" />
        <Metric label="Admins" value={stats.admins} tone="violet" />
        <Metric label="Custom roles" value={stats.customRoles} tone="gold" />
      </section>

      <section className="panel">
        <div className="panel-h flex-wrap">
          <div>
            <div className="panel-kicker">Access</div>
            <div className="panel-title">Identity and permission controls</div>
          </div>
          <div className="tabs">
            {visibleTabs.map((item) => (
              <button key={item} className="tab" aria-selected={activeTab === item} onClick={() => setTab(item)}>{item}</button>
            ))}
          </div>
        </div>
        <div className="panel-b">
          {activeTab === "users" && (
            <DataTable
              data={users.data ?? []}
              rowKey={(user) => user.id}
              onRowClick={(user) => inspect(`User · ${user.username}`, user)}
              emptyMessage={users.isError ? "You need RBAC view permission or a valid super admin token." : "No users returned."}
              columns={[
                { key: "username", label: "user", render: (user) => <span className="font-semibold text-ink-hi">{user.display_name || user.username}</span> },
                { key: "role", label: "role", render: (user) => <span className="chip info">{roleLabels[user.role] ?? user.role}</span> },
                { key: "email", label: "email", render: (user) => <span className="text-ink-muted">{user.email ?? "—"}</span> },
                { key: "active", label: "active", render: (user) => <span className={`chip ${user.active ? "ok" : "warn"}`}>{user.active ? "active" : "disabled"}</span> },
                {
                  key: "actions",
                  label: "actions",
                  render: (user) => canManage ? (
                    <div className="flex flex-wrap gap-1.5" onClick={(event) => event.stopPropagation()}>
                      <button className="btn btn-sm" onClick={() => editUser(user)}>Edit</button>
                      <button className="btn btn-sm btn-danger" disabled={deleteUser.isPending} onClick={() => deleteUser.mutate(user.id)}>Delete</button>
                    </div>
                  ) : <span className="text-ink-faint">read-only</span>,
                },
              ]}
              pageSize={10}
            />
          )}

          {activeTab === "roles" && (
            <div className="flex flex-col gap-4">
              <div className="flex justify-end">{canManage && <button className="btn btn-sm btn-primary" onClick={() => setRoleOpen(true)}><I.plus width={14} height={14} /> Custom role</button>}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {ROLE_OPTIONS.filter((item) => item !== "custom").map((item) => <RoleCard key={item} role={item} />)}
                {(roles.data?.custom ?? []).map((item) => <CustomRoleCard key={item.id} role={item} />)}
              </div>
            </div>
          )}

          {activeTab === "permissions" && <PermissionMatrix currentRole={role} customPermissions={customPermissions} />}

          {activeTab === "audit" && (
            <DataTable
              data={(audit.data ?? []) as Record<string, unknown>[]}
              rowKey={(row) => String(row.id ?? `${row.actor}:${row.action}:${row.ts ?? row.timestamp}`)}
              onRowClick={(row) => inspect("Audit entry", row)}
              emptyMessage={audit.isError ? "Audit requires auditor/security/super-admin access." : "No audit entries."}
              columns={[
                { key: "ts", label: "time", render: (row) => <span className="font-mono text-xs">{String(row.ts ?? row.timestamp ?? "—")}</span> },
                { key: "actor", label: "actor", render: (row) => <span className="font-semibold text-ink-hi">{String(row.actor ?? row.username ?? "system")}</span> },
                { key: "role", label: "role", render: (row) => <span className="chip">{String(row.role ?? "—")}</span> },
                { key: "action", label: "action", render: (row) => <span>{String(row.action ?? "—")}</span> },
                { key: "success", label: "result", render: (row) => <span className={`chip ${row.success === false ? "err" : "ok"}`}>{row.success === false ? "denied" : "ok"}</span> },
              ]}
              pageSize={12}
            />
          )}

          {activeTab === "security" && <SecurityPolicy />}
        </div>
      </section>

      <Modal open={userOpen && canManage} onClose={() => setUserOpen(false)} title={editingUser ? "Edit user" : "Create user"} actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setUserOpen(false)}>Cancel</button>
          <button className="btn btn-sm btn-primary" disabled={!canManage || createUser.isPending || updateUser.isPending || (!editingUser && (!userForm.username.trim() || !userForm.password))} onClick={saveUser}>
            {editingUser ? "Save user" : "Create user"}
          </button>
        </>
      }>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Username"><input className="input" disabled={!!editingUser} value={userForm.username} onChange={(event) => setUserForm((next) => ({ ...next, username: event.target.value }))} /></Field>
          <Field label="Display name"><input className="input" value={userForm.display_name} onChange={(event) => setUserForm((next) => ({ ...next, display_name: event.target.value }))} /></Field>
          <Field label="Email"><input className="input" value={userForm.email} onChange={(event) => setUserForm((next) => ({ ...next, email: event.target.value }))} /></Field>
          <Field label={editingUser ? "New password" : "Password"}><input className="input" type="password" value={userForm.password} onChange={(event) => setUserForm((next) => ({ ...next, password: event.target.value }))} placeholder={editingUser ? "leave unchanged" : "Required"} /></Field>
          <Field label="Role">
            <select className="input" value={userForm.role} onChange={(event) => setUserForm((next) => ({ ...next, role: event.target.value as AuthRole }))}>
              {ROLE_OPTIONS.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}
            </select>
          </Field>
          <label className="flex items-center justify-between rounded-2xl border px-4 py-3" style={{ borderColor: "var(--border)" }}>
            <span className="text-sm font-semibold text-ink-hi">Active user</span>
            <button role="switch" aria-checked={userForm.active} className="switch" onClick={(event) => { event.preventDefault(); setUserForm((next) => ({ ...next, active: !next.active })); }} />
          </label>
        </div>
      </Modal>

      <Modal open={roleOpen && canManage} onClose={() => setRoleOpen(false)} title="Create custom role" wide actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setRoleOpen(false)}>Cancel</button>
          <button className="btn btn-sm btn-primary" disabled={!roleForm.name.trim() || createRole.isPending} onClick={() => createRole.mutate(roleForm)}>Create role</button>
        </>
      }>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Role name"><input className="input" value={roleForm.name} onChange={(event) => setRoleForm((next) => ({ ...next, name: event.target.value }))} /></Field>
            <Field label="Description"><input className="input" value={roleForm.description} onChange={(event) => setRoleForm((next) => ({ ...next, description: event.target.value }))} /></Field>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[420px] overflow-auto pr-1">
            {defaultPermissions.map((permission) => (
              <label key={permission.id} className="rounded-2xl border px-4 py-3 cursor-pointer hover:bg-bg-glassHi transition" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-ink-hi">{permission.name}</div>
                    <div className="text-xs text-ink-muted">{permission.description}</div>
                  </div>
                  <input type="checkbox" checked={roleForm.permissions.includes(permission.id)} onChange={() => setRoleForm((next) => ({ ...next, permissions: toggle(next.permissions, permission.id) }))} />
                </div>
              </label>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone: "ok" | "info" | "violet" | "gold" }) {
  return <button className="panel panel-fx panel-fx-scan tilt-3d panel-b text-left"><span className={`chip ${tone}`}>{label}</span><div className="mt-3 font-display text-2xl font-bold text-ink-hi">{value}</div></button>;
}

function RoleCard({ role }: { role: AuthRole }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="rounded-3xl border bg-bg-glass p-4" style={{ borderColor: "var(--border)" }}>
      <div className="chip info">{role}</div>
      <div className="mt-3 text-lg font-semibold text-ink-hi">{roleLabels[role]}</div>
      <p className="mt-1 text-sm text-ink-muted">{roleDescriptions[role]}</p>
      <div className="mt-3 text-xs font-mono text-ink-faint">{defaultPermissions.filter((permission) => hasPermission(role, permission.id)).length} permissions</div>
    </motion.div>
  );
}

function CustomRoleCard({ role }: { role: CustomRole }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="rounded-3xl border bg-bg-glass p-4" style={{ borderColor: "var(--border)" }}>
      <div className="chip gold">custom</div>
      <div className="mt-3 text-lg font-semibold text-ink-hi">{role.name}</div>
      <p className="mt-1 text-sm text-ink-muted">{role.description}</p>
      <div className="mt-3 text-xs font-mono text-ink-faint">{role.permissions.length} permissions · {role.userCount} users</div>
    </motion.div>
  );
}

function PermissionMatrix({ currentRole, customPermissions }: { currentRole: AuthRole; customPermissions: string[] }) {
  const categories = Array.from(new Set(defaultPermissions.map((permission) => permission.category)));
  return (
    <div className="flex flex-col gap-4">
      {categories.map((category) => (
        <div key={category} className="rounded-3xl border p-4" style={{ borderColor: "var(--border)" }}>
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold uppercase tracking-[.16em] text-ink-muted">{category}</div>
            <span className="chip info">{roleLabels[currentRole]}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {defaultPermissions.filter((permission) => permission.category === category).map((permission) => (
              <div key={permission.id} className="rounded-2xl border px-4 py-3" style={{ borderColor: "var(--hairline)" }}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-ink-hi">{permission.name}</div>
                    <div className="text-xs text-ink-muted">{permission.description}</div>
                  </div>
                  <span className={`chip ${hasPermission(currentRole, permission.id, customPermissions) ? "ok" : ""}`}>{hasPermission(currentRole, permission.id, customPermissions) ? "allowed" : "hidden"}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SecurityPolicy() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {[
        ["MFA", "Required for super-admin and security-admin sessions"],
        ["Password policy", "Minimum 8 chars with uppercase, digit, and symbol"],
        ["Session limit", "Workspace policy enforces concurrent session caps"],
        ["Audit trail", "RBAC, login, user changes, and backend actions are tracked"],
      ].map(([title, body]) => (
        <div key={title} className="rounded-3xl border bg-bg-glass p-4" style={{ borderColor: "var(--border)" }}>
          <span className="chip ok">enforced</span>
          <div className="mt-3 text-lg font-semibold text-ink-hi">{title}</div>
          <p className="mt-1 text-sm text-ink-muted">{body}</p>
        </div>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label><span className="mb-1.5 block font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted">{label}</span>{children}</label>;
}

function toggle(items: string[], value: string) {
  return items.includes(value) ? items.filter((item) => item !== value) : [...items, value];
}
