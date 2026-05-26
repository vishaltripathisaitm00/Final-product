// AETHER — Agentic Workflow Canvas (Dify-style node graph).
//
// A pannable / zoomable node-graph of INDRAJĀLA's multi-agent orchestration
// (Planner → Executor → Critic, with the Critic's replan edge), built on
// React Flow. Nodes are draggable and connectable, so an operator can sketch
// or inspect an agent workflow visually rather than reading a linear trail.

import { useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  addEdge,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type Connection,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { cn } from "@/components/ui";

type AgentKind = "plan" | "execute" | "verify" | "tool";

interface AgentData extends Record<string, unknown> {
  label: string;
  kind: AgentKind;
  detail: string;
}

const KIND_TONE: Record<AgentKind, string> = {
  plan: "border-accent-sky/50 text-accent-sky",
  execute: "border-accent-violet/50 text-accent-violet",
  verify: "border-accent-mint/50 text-accent-mint",
  tool: "border-accent-gold/50 text-accent-gold",
};

/** A single agent step, signature-themed. */
function AgentNode({ data }: NodeProps<Node<AgentData>>) {
  return (
    <div
      className={cn(
        "min-w-[150px] rounded-xl border bg-bg-elevated/95 px-3 py-2 shadow-lift-2 backdrop-blur-xl",
        KIND_TONE[data.kind],
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-accent-sky" />
      <div className="font-mono text-[9px] uppercase tracking-[0.16em] opacity-70">
        {data.kind}
      </div>
      <div className="font-display text-sm font-semibold text-ink-hi">{data.label}</div>
      <div className="text-[11px] text-ink-muted">{data.detail}</div>
      <Handle type="source" position={Position.Right} className="!bg-accent-sky" />
    </div>
  );
}

const nodeTypes = { agent: AgentNode };

const initialNodes: Node<AgentData>[] = [
  {
    id: "planner",
    type: "agent",
    position: { x: 0, y: 80 },
    data: { label: "Planner", kind: "plan", detail: "Decomposes the goal" },
  },
  {
    id: "executor",
    type: "agent",
    position: { x: 260, y: 80 },
    data: { label: "Executor", kind: "execute", detail: "Runs domain steps" },
  },
  {
    id: "critic",
    type: "agent",
    position: { x: 520, y: 80 },
    data: { label: "Critic", kind: "verify", detail: "Quorum consensus" },
  },
];

const initialEdges: Edge[] = [
  { id: "planner-executor", source: "planner", target: "executor", animated: true },
  { id: "executor-critic", source: "executor", target: "critic", animated: true },
  {
    id: "critic-planner",
    source: "critic",
    target: "planner",
    label: "replan",
    style: { stroke: "var(--accent-amber)" },
  },
];

/** Interactive workflow canvas — pan, zoom, drag, connect. */
export function WorkflowCanvas() {
  const [nodes, , onNodesChange] = useNodesState<Node<AgentData>>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const onConnect = useCallback(
    (connection: Connection) => setEdges((eds) => addEdge(connection, eds)),
    [setEdges],
  );

  return (
    <div className="ij-jewel h-[600px] overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        fitView
        proOptions={{ hideAttribution: true }}
        colorMode="dark"
      >
        <Background gap={22} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}
