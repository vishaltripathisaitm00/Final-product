"use client";

import * as React from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Layers,
  Bot,
  ShieldCheck,
  Beaker,
  Cpu,
  BookOpen,
  Brain,
  Activity,
  LineChart,
  Settings,
  Bell,
  Server,
  MessageSquare,
  TrendingUp,
  Users,
  KeyRound,
  Terminal as TerminalIcon,
  Lock,
  KanbanSquare,
  SlidersHorizontal,
  GitBranch,
  GitMerge,
  ShieldAlert,
  Rocket,
  Boxes,
  Library,
} from "lucide-react";

import { Logo } from "@/components/logo";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { useSystemHealth } from "@/stores/systemHealth";
import { useNotifications } from "@/lib/api/hooks";
import type { NotificationListResponse } from "@/lib/api/schemas";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

function useCurrentUser() {
  const [user, setUser] = React.useState({ name: "Operator", email: "operator@indrajala.dev", avatar: "" });
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem("aether.user");
      if (raw) {
        const parsed = JSON.parse(raw) as { username?: string; display_name?: string; email?: string };
        setUser({
          name: parsed.display_name ?? parsed.username ?? "Operator",
          email: parsed.email ?? "operator@indrajala.dev",
          avatar: "",
        });
      }
    } catch { /* ignore */ }
  }, []);
  return user;
}

const navData = {
  navGroups: [
    {
      label: "Command Center",
      items: [
        { title: "Control Center", url: "/control-center", icon: SlidersHorizontal },
        { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
        { title: "Nārada AI", url: "/narada", icon: MessageSquare },
        { title: "Live Activity", url: "/activity", icon: Activity },
        { title: "Insights", url: "/insights", icon: TrendingUp },
      ],
    },
    {
      label: "Operations",
      items: [
        { title: "Cards", url: "/cards", icon: Layers },
        { title: "Kanban", url: "/kanban", icon: KanbanSquare },
        { title: "Diagrams", url: "/diagrams", icon: Boxes },
        { title: "Prompts", url: "/prompts", icon: Library },
        { title: "AI Analytics", url: "/ai-analytics", icon: TrendingUp },
        { title: "Approvals", url: "/approvals", icon: ShieldCheck },
        { title: "Sandbox", url: "/sandbox", icon: Beaker },
        { title: "Terminal", url: "/terminal", icon: TerminalIcon },
      ],
    },
    {
      label: "Infrastructure",
      items: [
        { title: "Platforms", url: "/platforms", icon: Server },
        { title: "Metrics Console", url: "/grafana", icon: LineChart },
      ],
    },
    {
      label: "DevOps Automation",
      items: [
        { title: "Pipelines", url: "/pipelines", icon: GitBranch },
        { title: "GitOps", url: "/gitops", icon: GitMerge },
        { title: "Security Gates", url: "/security-gates", icon: ShieldAlert },
        { title: "Deployments", url: "/deployments", icon: Rocket },
      ],
    },
    {
      label: "Intelligence",
      items: [
        { title: "Agents", url: "/agents", icon: Bot },
        { title: "Models", url: "/models", icon: Cpu },
        { title: "Knowledge", url: "/knowledge", icon: BookOpen },
        { title: "Learning", url: "/learning", icon: Brain },
      ],
    },
    {
      label: "Security",
      items: [
        { title: "Governance", url: "/governance", icon: ShieldCheck },
        { title: "Access Control", url: "/rbac", icon: Lock },
        { title: "Sessions", url: "/sessions", icon: Users },
        { title: "API Keys", url: "/keys", icon: KeyRound },
      ],
    },
    {
      label: "System",
      items: [
        { title: "Notifications", url: "/notifications", icon: Bell },
        { title: "Settings", url: "/settings", icon: Settings },
      ],
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const user = useCurrentUser();
  const sysHealth = useSystemHealth();
  const { data: notifData } = useNotifications(50);

  // Compute unread badge counts
  const unreadNotifs = React.useMemo(() => {
    const typed = notifData as NotificationListResponse | undefined;
    return typed?.items.filter((n) => !n.read).length ?? 0;
  }, [notifData]);

  // Inject badges into nav groups
  const navGroupsWithBadges = React.useMemo(() => navData.navGroups.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      if (item.url === "/cards" && sysHealth.criticalCount > 0)
        return { ...item, badge: sysHealth.criticalCount };
      if (item.url === "/approvals" && sysHealth.activeIncidents > 0)
        return { ...item, badge: sysHealth.activeIncidents };
      if (item.url === "/notifications" && unreadNotifs > 0)
        return { ...item, badge: unreadNotifs };
      return item;
    }),
  })), [sysHealth.criticalCount, sysHealth.activeIncidents, unreadNotifs]);

  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/dashboard" className="gap-3">
                <span className="aurora-halo rounded-full inline-flex">
                  <Logo size={34} />
                </span>
                <span className="aurora-text truncate text-sm font-semibold tracking-[0.16em] optical">
                  INDRAJ<span className="font-normal">Ā</span>LA
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navGroupsWithBadges.map((group) => (
          <NavMain key={group.label} label={group.label} items={group.items} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  );
}
