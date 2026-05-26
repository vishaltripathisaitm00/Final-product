import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { AuthRole, AuthUser } from "./types";
import { normalizeRole } from "./auth";

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  role: AuthRole;
  capabilities: Record<string, boolean>;
  source: "rust" | "local" | null;
  customPermissions: string[];
  isAuthenticated: boolean;
  setSession: (input: { token: string; user: AuthUser; capabilities?: Record<string, boolean>; source?: "rust" | "local" }) => void;
  patchUser: (user: Partial<AuthUser>) => void;
  clearSession: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      role: "viewer",
      capabilities: {},
      source: null,
      customPermissions: [],
      isAuthenticated: false,
      setSession: ({ token, user, capabilities = {}, source = "local" }) => {
        const role = normalizeRole(user.role_key ?? user.role);
        set({ token, user: { ...user, role }, role, capabilities, source, isAuthenticated: true });
      },
      patchUser: (user) => {
        const current = get().user;
        if (!current) return;
        const next = { ...current, ...user, role: normalizeRole(user.role ?? current.role) };
        set({ user: next, role: next.role });
      },
      clearSession: () => set({ token: null, user: null, role: "viewer", capabilities: {}, source: null, customPermissions: [], isAuthenticated: false }),
    }),
    {
      name: "aether.auth",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        role: state.role,
        capabilities: state.capabilities,
        source: state.source,
        customPermissions: state.customPermissions,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);

export function authToken() {
  return useAuth.getState().token;
}
