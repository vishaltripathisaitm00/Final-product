"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Shield, ShieldCheck, ShieldAlert, ShieldOff, Activity, Clock, Award } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";

export type TrustTier = "UNTRUSTED" | "RESTRICTED" | "SUPERVISED" | "TRUSTED" | "AUTONOMOUS";

export interface AgentTrustCardProps {
  agentId: string;
  displayName: string;
  tier: TrustTier;
  trustScore: number;
  actionsExecuted: number;
  successRate: number;
  lastSeen?: string;
  specialization?: string;
  promoted?: boolean;
  onClick?: () => void;
}

const TIER_CONFIG: Record<TrustTier, { color: string; icon: React.ElementType; label: string; bg: string }> = {
  UNTRUSTED:  { color: "#FF3B30", icon: ShieldOff,   label: "Untrusted",  bg: "rgba(255,59,48,0.08)" },
  RESTRICTED: { color: "#FF9500", icon: ShieldAlert,  label: "Restricted", bg: "rgba(255,149,0,0.08)" },
  SUPERVISED: { color: "#0071E3", icon: Shield,        label: "Supervised", bg: "rgba(0,113,227,0.08)" },
  TRUSTED:    { color: "#34C759", icon: ShieldCheck,   label: "Trusted",    bg: "rgba(52,199,89,0.08)" },
  AUTONOMOUS: { color: "#AF52DE", icon: Award,         label: "Autonomous", bg: "rgba(175,82,222,0.08)" },
};

export function AgentTrustCard({
  agentId,
  displayName,
  tier,
  trustScore,
  actionsExecuted,
  successRate,
  lastSeen,
  specialization,
  promoted,
  onClick,
}: AgentTrustCardProps) {
  const cfg = TIER_CONFIG[tier];
  const Icon = cfg.icon;

  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>
        <motion.div
          layout
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.25 }}
          onClick={onClick}
          role="button"
          aria-label={`Agent ${displayName}, trust tier ${cfg.label}`}
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && onClick?.()}
          className="relative rounded-xl border bg-card p-4 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ borderColor: `color-mix(in oklch, ${cfg.color} 20%, transparent)` }}
        >
          {promoted && (
            <span className="absolute top-2 right-2 text-[9px] uppercase tracking-widest font-semibold px-1.5 py-0.5 rounded-full" style={{ background: cfg.bg, color: cfg.color }}>
              Promoted
            </span>
          )}

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: cfg.bg, color: cfg.color }}>
              <Icon className="size-4" aria-hidden />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{displayName}</p>
              <p className="text-[10px] font-mono text-muted-foreground truncate">{agentId}</p>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Trust</span>
              <span className="text-xs font-mono tabular-nums" style={{ color: cfg.color }}>{trustScore}%</span>
            </div>
            <Progress value={trustScore} className="h-1" style={{ "--progress-fg": cfg.color } as React.CSSProperties} />
          </div>

          <div className="mt-3 flex items-center justify-between">
            <Badge variant="outline" className="text-[9px] h-4 font-medium" style={{ borderColor: cfg.color, color: cfg.color }}>
              {cfg.label}
            </Badge>
            {specialization && (
              <span className="text-[9px] text-muted-foreground truncate max-w-[100px]">{specialization}</span>
            )}
          </div>
        </motion.div>
      </HoverCardTrigger>

      <HoverCardContent className="w-64 p-4" side="top">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Icon className="size-4" style={{ color: cfg.color }} aria-hidden />
            <span className="text-sm font-semibold">{displayName}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground flex items-center gap-1">
                <Activity className="size-2.5" aria-hidden /> Actions
              </p>
              <p className="text-sm font-mono tabular-nums">{actionsExecuted.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">Success</p>
              <p className="text-sm font-mono tabular-nums">{successRate.toFixed(1)}%</p>
            </div>
          </div>

          {lastSeen && (
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Clock className="size-3" aria-hidden />
              Last seen {lastSeen}
            </div>
          )}

          <div className="pt-2 border-t">
            <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">Tier</p>
            <p className="text-xs font-medium mt-0.5" style={{ color: cfg.color }}>{cfg.label}</p>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
