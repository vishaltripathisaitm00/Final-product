"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Users,
  Globe,
  Monitor,
  Smartphone,
  X,
  Shield,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface Session {
  id: string;
  user: string;
  device: "desktop" | "mobile";
  browser: string;
  os: string;
  ip: string;
  location: string;
  signedIn: string;
  lastSeen: string;
  current?: boolean;
}

const SEED: Session[] = [
  { id: "s1", user: "operator@indrajala.dev", device: "desktop", browser: "Chrome 134", os: "macOS 14",     ip: "10.0.4.21",   location: "Bengaluru, IN",      signedIn: "2h ago", lastSeen: "now",   current: true },
  { id: "s2", user: "operator@indrajala.dev", device: "mobile",  browser: "Safari 17",  os: "iOS 18",       ip: "10.0.4.66",   location: "Bengaluru, IN",      signedIn: "1d ago", lastSeen: "12m ago" },
  { id: "s3", user: "sre@indrajala.dev",      device: "desktop", browser: "Firefox 130",os: "Linux Fedora", ip: "172.20.13.4", location: "San Francisco, US",  signedIn: "5h ago", lastSeen: "4m ago" },
];

export default function SessionsPage() {
  const [sessions, setSessions] = React.useState<Session[]>(SEED);

  const revoke = (id: string) => {
    setSessions((s) => s.filter((x) => x.id !== id));
    toast.success("Session revoked");
  };

  const revokeAll = () => {
    setSessions((s) => s.filter((x) => x.current));
    toast.success("All other sessions revoked");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sessions"
        description="Every device that's signed in. Revoke anything that looks unfamiliar."
        icon={Users}
        actions={
          <Button variant="outline" size="sm" onClick={revokeAll}>
            <Shield className="size-3.5" />
            <span className="ml-1.5">Revoke all others</span>
          </Button>
        }
      />

      <div className="px-4 lg:px-6">
        <Card className="z-2">
          <CardContent className="p-0 overflow-hidden">
            <div className="divide-y">
              {sessions.map((s, i) => {
                const Icon = s.device === "desktop" ? Monitor : Smartphone;
                return (
                  <motion.div
                    key={s.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="flex items-center gap-4 px-4 py-3.5 hover:bg-accent/30 transition-colors"
                  >
                    <div
                      className="size-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        background: s.current
                          ? "color-mix(in oklch, var(--success) 14%, transparent)"
                          : "color-mix(in oklch, var(--muted-foreground) 12%, transparent)",
                        color: s.current ? "var(--success)" : "var(--muted-foreground)",
                      }}
                    >
                      <Icon className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium truncate">{s.user}</p>
                        {s.current && (
                          <Badge variant="outline" className="font-mono text-[9px] h-4 px-1.5" style={{ borderColor: "var(--success)", color: "var(--success)" }}>
                            CURRENT
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                        {s.browser} · {s.os}
                      </p>
                      <div className="flex items-center gap-3 mt-1 text-[10px] text-muted-foreground font-mono">
                        <span className="flex items-center gap-1"><Globe className="size-3" /> {s.location}</span>
                        <span>·</span>
                        <span>{s.ip}</span>
                      </div>
                    </div>
                    <div className="hidden md:block text-right text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      <p>signed {s.signedIn}</p>
                      <p>active {s.lastSeen}</p>
                    </div>
                    {!s.current && (
                      <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => revoke(s.id)} title="Revoke session">
                        <X className="size-3.5" />
                      </Button>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
