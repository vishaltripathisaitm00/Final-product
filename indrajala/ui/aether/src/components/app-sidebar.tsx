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
  Settings,
  Bell,
  Server,
  MessageSquare,
} from "lucide-react";

import { Logo } from "@/components/logo";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const navData = {
  user: {
    name: "Operator",
    email: "operator@indrajala.dev",
    avatar: "",
  },
  navGroups: [
    {
      label: "Command Center",
      items: [
        { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
        { title: "Nārada AI", url: "/narada", icon: MessageSquare },
        { title: "Live Activity", url: "/activity", icon: Activity },
      ],
    },
    {
      label: "Operations",
      items: [
        { title: "Cards", url: "/cards", icon: Layers },
        { title: "Approvals", url: "/approvals", icon: ShieldCheck },
        { title: "Sandbox", url: "/sandbox", icon: Beaker },
      ],
    },
    {
      label: "Infrastructure",
      items: [
        { title: "Platforms", url: "/platforms", icon: Server },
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
      label: "System",
      items: [
        { title: "Notifications", url: "/notifications", icon: Bell },
        {
          title: "Settings",
          url: "#",
          icon: Settings,
          items: [
            { title: "User", url: "/settings" },
            { title: "Appearance", url: "/settings#appearance" },
            { title: "API", url: "/settings#api" },
            { title: "Security", url: "/settings#security" },
          ],
        },
      ],
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/dashboard" className="gap-3">
                <Logo size={32} />
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-semibold tracking-[0.14em] optical">
                    INDRAJ<span className="font-normal">Ā</span>LA
                  </span>
                  <span className="truncate text-[10px] uppercase tracking-[0.22em] text-muted-foreground font-mono">
                    Aether · v2.0
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navData.navGroups.map((group) => (
          <NavMain key={group.label} label={group.label} items={group.items} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={navData.user} />
      </SidebarFooter>
    </Sidebar>
  );
}
