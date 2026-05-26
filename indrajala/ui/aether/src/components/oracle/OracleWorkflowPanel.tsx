import { useEffect } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { cn } from "@/components/ui";
import { I } from "@/lib/icons";

type StepKind = "plan" | "execute" | "verify";

interface AgentData extends Record<string, unknown> {
  label: string;
  kind: StepKind;
  detail: string;
  isActive: boolean;
  pulse: boolean;
}

const STEP_STYLES: Record<StepKind, { border: string; glow: string; text: string }> = {
  plan: {
    border: "border-accent-sky/40",
    glow: "shadow-[0_0_15px_rgba(56,189,248,0.25)]",
    text: "text-accent-sky",
  },
  execute: {
    border: "border-accent-violet/40",
    glow: "shadow-[0_0_15px_rgba(167,139,250,0.25)]",
    text: "text-accent-violet",
  },
  verify: {
    border: "border-accent-mint/40",
    glow: "shadow-[0_0_15px_rgba(52,211,153,0.25)]",
    text: "text-accent-mint",
  },
};

/** Stateful Node Renderer with real-time breathing animations */
function DynamicAgentNode({ data }: NodeProps<Node<AgentData>>) {
  const styles = STEP_STYLES[data.kind];

  return (
    <div
      className={cn(
        "min-w-[170px] rounded-xl border bg-bg-elevated/95 px-4 py-3 shadow-lift-2 backdrop-blur-xl transition-all duration-300",
        styles.border,
        data.isActive ? styles.glow : "border-border-default/45"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-border-strong-v4 !w-2 !h-2" />
      
      <div className="flex items-center justify-between mb-1">
        <span className={cn("font-mono text-[9px] uppercase tracking-[0.16em]", styles.text)}>
          {data.kind}
        </span>
        {data.isActive && (
          <span className="relative flex h-2 w-2">
            <span className={cn("animate-ping absolute inline-flex h-full w-full rounded-full opacity-75", 
              data.kind === "plan" ? "bg-accent-sky" : data.kind === "execute" ? "bg-accent-violet" : "bg-accent-mint"
            )}></span>
            <span className={cn("relative inline-flex rounded-full h-2 w-2", 
              data.kind === "plan" ? "bg-accent-sky" : data.kind === "execute" ? "bg-accent-violet" : "bg-accent-mint"
            )}></span>
          </span>
        )}
      </div>

      <div className="font-display text-sm font-semibold text-ink-hi mb-1">{data.label}</div>
      <div className="text-[11px] text-ink-muted leading-relaxed font-sans">{data.detail}</div>
      
      <Handle type="source" position={Position.Right} className="!bg-border-strong-v4 !w-2 !h-2" />
    </div>
  );
}

const nodeTypes = { agent: DynamicAgentNode };

interface Props {
  phase: "routing" | "reading" | "calling" | "synthesizing" | "done" | string;
  activeTool: string | null;
  toolCalls?: Array<{ name: string; arguments: unknown; result_preview: string }>;
  iterations?: number;
  onClose: () => void;
}

export function OracleWorkflowPanel({ phase, activeTool, toolCalls = [], iterations = 0, onClose }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<AgentData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    const isPlan = phase === "routing" || phase === "reading";
    const isExecute = phase === "calling" || Boolean(activeTool);
    const isVerify = phase === "synthesizing" || (phase === "done" && toolCalls.length > 0);

    const plannerDetail = isPlan
      ? "Decomposing operational request..."
      : phase === "done"
      ? "Task complete."
      : "Planning stage finished.";

    const executorDetail = activeTool
      ? `Executing ${activeTool}...`
      : toolCalls.length > 0
      ? `Successfully ran ${toolCalls.length} tool(s)`
      : "Waiting for steps...";

    const criticDetail = phase === "synthesizing"
      ? "Aggregating outputs & verifying constraints..."
      : phase === "done"
      ? "Consensus reached."
      : "Pending verification...";

    const nextNodes: Node<AgentData>[] = [
      {
        id: "planner",
        type: "agent",
        position: { x: 20, y: 120 },
        data: {
          label: "Planner / Router",
          kind: "plan",
          detail: plannerDetail,
          isActive: isPlan,
          pulse: isPlan,
        },
      },
      {
        id: "executor",
        type: "agent",
        position: { x: 250, y: 120 },
        data: {
          label: "Executor Engine",
          kind: "execute",
          detail: executorDetail,
          isActive: isExecute,
          pulse: isExecute,
        },
      },
      {
        id: "critic",
        type: "agent",
        position: { x: 480, y: 120 },
        data: {
          label: "Critic Consensus",
          kind: "verify",
          detail: criticDetail,
          isActive: isVerify,
          pulse: isVerify,
        },
      },
    ];

    const nextEdges: Edge[] = [
      {
        id: "planner-executor",
        source: "planner",
        target: "executor",
        animated: isPlan || isExecute,
        style: {
          stroke: isPlan || isExecute ? "var(--accent-primary)" : "rgba(255,255,255,0.12)",
          strokeWidth: 2,
        },
      },
      {
        id: "executor-critic",
        source: "executor",
        target: "critic",
        animated: isExecute || isVerify,
        style: {
          stroke: isExecute || isVerify ? "var(--accent-mint)" : "rgba(255,255,255,0.12)",
          strokeWidth: 2,
        },
      },
      {
        id: "critic-planner",
        source: "critic",
        target: "planner",
        label: iterations > 1 ? `replan (loop ${iterations})` : undefined,
        animated: phase === "calling" && iterations > 1,
        style: {
          stroke: iterations > 1 ? "var(--accent-amber)" : "rgba(255,255,255,0.06)",
          strokeWidth: 1.5,
          strokeDasharray: "4 4",
        },
        labelStyle: {
          fill: "var(--text-secondary)",
          fontSize: "9px",
          fontFamily: "var(--font-mono)",
        },
      },
    ];

    setNodes(nextNodes);
    setEdges(nextEdges);
  }, [phase, activeTool, toolCalls, iterations, setNodes, setEdges]);

  return (
    <div className="claude-artifact-panel">
      <header className="claude-artifact-header">
        <div className="claude-artifact-title-area">
          <I.workflow width={16} height={16} className="text-accent-primary" />
          <span className="claude-artifact-name">Agent Routing Topology</span>
          <span className="claude-artifact-lang">ENGINE</span>
        </div>
        <div className="claude-artifact-actions">
          <button className="claude-artifact-icon-btn claude-artifact-close" onClick={onClose} title="Close workflow panel">
            <I.close width={16} height={16} />
          </button>
        </div>
      </header>

      <div className="claude-artifact-body flex flex-col h-full bg-[#141414]">
        {/* React Flow node canvas */}
        <div className="flex-1 min-h-[350px] relative border-b border-border-default/20">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            fitView
            fitViewOptions={{ padding: 0.15 }}
            proOptions={{ hideAttribution: true }}
            colorMode="dark"
          >
            <Background gap={20} color="#222" />
            <Controls className="!bg-bg-elevated !border-border-default" />
            <MiniMap pannable zoomable className="!bg-bg-elevated/80 !border-border-default" />
          </ReactFlow>
        </div>

        {/* Live operational log list */}
        <div className="p-4 overflow-y-auto max-h-[250px]" style={{ background: "var(--bg-base)" }}>
          <div className="text-eyebrow mb-2 flex items-center gap-2">
            <I.insights width={12} height={12} />
            <span>Agent thought trace logs</span>
          </div>

          <div className="space-y-2 font-mono text-[11px] leading-relaxed">
            <div className="text-ink-muted">
              [00:00:00] <span className="text-accent-sky">Planner</span> Routing operator request using current permission claims...
            </div>
            
            {phase !== "routing" && (
              <div className="text-ink-muted">
                [00:00:01] <span className="text-accent-sky">Planner</span> Active operator permissions accepted. Spawning action list.
              </div>
            )}

            {toolCalls.map((call, idx) => (
              <div key={idx} className="space-y-1">
                <div className="text-accent-violet">
                  [00:00:0{idx+2}] <span className="font-semibold text-accent-violet">Executor</span> Invoked tool `{call.name}` with parameters:
                </div>
                <div className="pl-4 text-ink-muted/80 break-all bg-bg-surface p-1 rounded border border-border-subtle/40">
                  {JSON.stringify(call.arguments)}
                </div>
                <div className="pl-4 text-accent-mint/90">
                  ↳ Returned: {call.result_preview.slice(0, 100)}...
                </div>
              </div>
            ))}

            {activeTool && (
              <div className="text-accent-violet animate-pulse">
                [00:00:0{toolCalls.length+2}] <span className="font-semibold">Executor</span> Working: Running tool `{activeTool}`...
              </div>
            )}

            {phase === "synthesizing" && (
              <div className="text-accent-mint animate-pulse">
                [00:00:0{toolCalls.length+3}] <span className="font-semibold">Critic</span> Verifying tool response schemas and compiling output summary...
              </div>
            )}

            {phase === "done" && (
              <div className="text-accent-mint font-semibold">
                [00:00:0{toolCalls.length+4}] <span className="text-accent-mint">Critic</span> Quorum verification complete. Conveying final response.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
