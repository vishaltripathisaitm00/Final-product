/**
 * useToolRenderer.tsx — Hook that maps tool names from AG-UI events to
 * the correct tool-ui component.
 *
 * Reference: oracle.md §5.2 — useToolRenderer hook.
 * Wraps the registry from ToolCallRenderer.tsx for use in hooks context.
 */

import type { FC } from "react";
import type { ToolRendererProps } from "@/components/oracle/ToolCallRenderer";

import { ApprovalToolCard } from "@/components/oracle/tool-renderers/ApprovalToolCard";
import { DataTableCard } from "@/components/oracle/tool-renderers/DataTableCard";
import { CodeBlockCard } from "@/components/oracle/tool-renderers/CodeBlockCard";
import { StatsDisplayCard } from "@/components/oracle/tool-renderers/StatsDisplayCard";
import { PlanTrackerCard } from "@/components/oracle/tool-renderers/PlanTrackerCard";
import { ChartCard } from "@/components/oracle/tool-renderers/ChartCard";

// Same registry as ToolCallRenderer — keep in sync.
const REGISTRY: Record<string, FC<ToolRendererProps>> = {
  kubectl_apply: ApprovalToolCard,
  kubectl_patch: ApprovalToolCard,
  kubectl_delete: ApprovalToolCard,
  apply_fix: ApprovalToolCard,
  kubectl_get: DataTableCard,
  kubectl_describe: DataTableCard,
  list_resources: DataTableCard,
  fetch_metrics: DataTableCard,
  kubectl_logs: CodeBlockCard,
  fetch_logs: CodeBlockCard,
  read_file: CodeBlockCard,
  execute_command: CodeBlockCard,
  web_search: StatsDisplayCard,
  cluster_health: StatsDisplayCard,
  node_status: StatsDisplayCard,
  diagnose: PlanTrackerCard,
  create_plan: PlanTrackerCard,
  healing_plan: PlanTrackerCard,
  predict: ChartCard,
  forecast: ChartCard,
  anomaly_detect: ChartCard,
};

export interface UseToolRendererResult {
  /** The matched component, or null if no specialized renderer exists. */
  Component: FC<ToolRendererProps> | null;
  /** Whether a specialized renderer was found (vs. generic fallback). */
  hasSpecializedRenderer: boolean;
  /** Convenience: render the component with the given payload. */
  render: (payload: ToolRendererProps) => React.ReactElement | null;
}

/**
 * Maps a tool name from an AG-UI event to the correct tool-ui component.
 *
 * Usage:
 * ```tsx
 * const { Component, render } = useToolRenderer("kubectl_get");
 * if (Component) return <Component name="kubectl_get" status="success" result={data} />;
 * // or: return render({ name: "kubectl_get", status: "success", result: data });
 * ```
 */
export function useToolRenderer(toolName: string): UseToolRendererResult {
  const Component = REGISTRY[toolName] ?? null;

  return {
    Component,
    hasSpecializedRenderer: Component !== null,
    render: (payload: ToolRendererProps) => {
      const Comp = REGISTRY[payload.name] ?? REGISTRY[toolName];
      if (!Comp) return null;
      return <Comp {...payload} />;
    },
  };
}
