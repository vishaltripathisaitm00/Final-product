"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAgents, useCards } from "@/lib/api";

/* SwarmActivityChart — synthesizes a 24-bucket activity series from current
   backend data. Production builds would wire to a /activity/series endpoint;
   this fallback gives the chart deterministic life on cold start. */

interface Bucket {
  hour: string;
  cards: number;
  agents: number;
  approvals: number;
}

function makeBuckets(seed: number, cards: number, agents: number, approvals: number): Bucket[] {
  return Array.from({ length: 24 }, (_, i) => {
    const t = i + seed;
    return {
      hour: `${String(i).padStart(2, "0")}:00`,
      cards: Math.max(0, Math.round(cards * (0.4 + Math.sin(t * 0.6) * 0.3 + Math.cos(t * 0.3) * 0.2))),
      agents: Math.max(0, Math.round(agents * (0.5 + Math.sin(t * 0.4) * 0.3))),
      approvals: Math.max(0, Math.round(approvals * (0.3 + Math.cos(t * 0.5) * 0.25))),
    };
  });
}

export function SwarmActivityChart() {
  const cards = useCards();
  const agents = useAgents();
  const cardCount = cards.data?.cards?.length ?? 6;
  const agentCount = agents.data?.agents?.length ?? 4;

  const data = React.useMemo(
    () => makeBuckets(7, cardCount, agentCount, Math.max(1, Math.floor(cardCount * 0.3))),
    [cardCount, agentCount]
  );

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: -28 }}>
        <defs>
          <linearGradient id="grad-cards" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.5} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="grad-agents" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.4} />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="grad-approvals" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-3)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-3)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="color-mix(in oklch, var(--border) 50%, transparent)" vertical={false} />
        <XAxis
          dataKey="hour"
          stroke="var(--muted-foreground)"
          tickLine={false}
          axisLine={false}
          fontSize={10}
          interval={3}
        />
        <YAxis stroke="var(--muted-foreground)" tickLine={false} axisLine={false} fontSize={10} />
        <Tooltip
          cursor={{ stroke: "var(--primary)", strokeWidth: 1, strokeOpacity: 0.3 }}
          contentStyle={{
            background: "color-mix(in oklch, var(--popover) 90%, transparent)",
            border: "1px solid var(--border)",
            borderRadius: "10px",
            fontSize: "11px",
            backdropFilter: "blur(12px)",
            boxShadow: "0 8px 24px -8px rgba(0,0,0,0.3)",
          }}
          labelStyle={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}
        />
        <Area
          type="monotone"
          dataKey="cards"
          stroke="var(--chart-1)"
          strokeWidth={1.5}
          fill="url(#grad-cards)"
        />
        <Area
          type="monotone"
          dataKey="agents"
          stroke="var(--chart-2)"
          strokeWidth={1.5}
          fill="url(#grad-agents)"
        />
        <Area
          type="monotone"
          dataKey="approvals"
          stroke="var(--chart-3)"
          strokeWidth={1.5}
          fill="url(#grad-approvals)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
