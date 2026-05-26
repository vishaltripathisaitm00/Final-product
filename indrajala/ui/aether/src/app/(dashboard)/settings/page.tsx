"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Settings as SettingsIcon,
  User,
  Bell,
  Palette,
  Plug,
  ShieldCheck,
  Cpu,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTheme } from "next-themes";

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Tune the Aether to your team's operating envelope."
        icon={SettingsIcon}
      />

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="profile">
          <TabsList>
            <TabsTrigger value="profile"><User className="size-3.5 mr-1.5" />Profile</TabsTrigger>
            <TabsTrigger value="appearance"><Palette className="size-3.5 mr-1.5" />Appearance</TabsTrigger>
            <TabsTrigger value="notifications"><Bell className="size-3.5 mr-1.5" />Notifications</TabsTrigger>
            <TabsTrigger value="api"><Plug className="size-3.5 mr-1.5" />API</TabsTrigger>
            <TabsTrigger value="security"><ShieldCheck className="size-3.5 mr-1.5" />Security</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Operator profile</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                <div className="space-y-1.5"><Label>Name</Label><Input defaultValue="Operator" /></div>
                <div className="space-y-1.5"><Label>Email</Label><Input type="email" defaultValue="operator@indrajala.dev" /></div>
                <div className="space-y-1.5"><Label>Role</Label><Input defaultValue="SRE Lead" /></div>
                <Button onClick={() => toast.success("Profile saved")}>Save</Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="appearance" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Appearance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Theme</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">Light, dark, or system.</p>
                  </div>
                  <div className="flex gap-1.5">
                    {(["light", "dark", "system"] as const).map((t) => (
                      <Button
                        key={t}
                        variant={theme === t ? "default" : "outline"}
                        size="sm"
                        onClick={() => setTheme(t)}
                      >
                        {t}
                      </Button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="mt-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Notifications</CardTitle></CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                {[
                  { label: "Critical incidents", desc: "Immediate email + browser push" },
                  { label: "Approval requests", desc: "When the swarm needs HITL" },
                  { label: "Daily digest", desc: "Summary of overnight activity" },
                ].map((n) => (
                  <div key={n.label} className="flex items-start justify-between gap-3">
                    <div>
                      <Label>{n.label}</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">{n.desc}</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="api" className="mt-4">
            <Card>
              <CardHeader><CardTitle className="text-base">API endpoint</CardTitle></CardHeader>
              <CardContent className="space-y-3 max-w-lg">
                <div className="space-y-1.5">
                  <Label>Base URL</Label>
                  <Input defaultValue="http://localhost:3000" className="font-mono" />
                  <p className="text-[11px] text-muted-foreground">
                    The v2 api-server crate. Configure via <code className="font-mono">NEXT_PUBLIC_API_BASE_URL</code>.
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="mt-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Security</CardTitle></CardHeader>
              <CardContent className="space-y-3 max-w-lg">
                <div className="space-y-1.5"><Label>Bearer token</Label><Input type="password" placeholder="Paste your auth token" /></div>
                <Button>Save token</Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
