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
  Sparkles,
} from "lucide-react";

import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { SidebarNotification } from "@/components/sidebar-notification";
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
            { title: "User", url: "/settings/user" },
            { title: "Account", url: "/settings/account" },
            { title: "Appearance", url: "/settings/appearance" },
            { title: "Notifications", url: "/settings/notifications" },
            { title: "Connections", url: "/settings/connections" },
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
              <Link href="/dashboard">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-info text-primary-foreground shadow-sm">
                  <Sparkles className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-semibold tracking-tight">
                    INDRAJĀLA
                  </span>
                  <span className="truncate text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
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
        <SidebarNotification />
        <NavUser user={navData.user} />
      </SidebarFooter>
    </Sidebar>
  );
}
