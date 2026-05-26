import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

interface TreeNode {
  id: string;
  label: string;
  type: "cluster" | "namespace" | "deployment" | "pod" | "service" | "configmap";
  status?: "healthy" | "degraded" | "error";
  children?: TreeNode[];
}

const MOCK_TREE: TreeNode[] = [
  {
    id: "cluster-prod",
    label: "prod-cluster-01",
    type: "cluster",
    status: "healthy",
    children: [
      {
        id: "ns-default",
        label: "default",
        type: "namespace",
        children: [
          {
            id: "dep-api",
            label: "api-gateway",
            type: "deployment",
            status: "healthy",
            children: [
              { id: "pod-api-1", label: "api-gateway-7b8f6-xkp2q", type: "pod", status: "healthy" },
              { id: "pod-api-2", label: "api-gateway-7b8f6-m3k9r", type: "pod", status: "healthy" },
            ],
          },
          {
            id: "dep-auth",
            label: "auth-service",
            type: "deployment",
            status: "healthy",
            children: [
              { id: "pod-auth-1", label: "auth-service-5c4d2-rw7pq", type: "pod", status: "healthy" },
            ],
          },
        ],
      },
      {
        id: "ns-monitoring",
        label: "monitoring",
        type: "namespace",
        children: [
          {
            id: "dep-prom",
            label: "prometheus",
            type: "deployment",
            status: "degraded",
            children: [
              { id: "pod-prom-1", label: "prometheus-server-0", type: "pod", status: "degraded" },
            ],
          },
        ],
      },
      {
        id: "ns-data",
        label: "data-layer",
        type: "namespace",
        children: [
          {
            id: "dep-db",
            label: "postgres-replica",
            type: "deployment",
            status: "error",
            children: [
              { id: "pod-db-1", label: "postgres-replica-0", type: "pod", status: "error" },
              { id: "pod-db-2", label: "postgres-replica-1", type: "pod", status: "healthy" },
            ],
          },
        ],
      },
    ],
  },
];

const typeIcon: Record<string, keyof typeof I> = {
  cluster: "net",
  namespace: "assets",
  deployment: "recovery",
  pod: "cpu",
  service: "connector",
  configmap: "docs",
};

const statusColor: Record<string, string> = {
  healthy: "var(--mint)",
  degraded: "var(--amber)",
  error: "var(--rose)",
};

interface TreeItemProps {
  node: TreeNode;
  depth: number;
  onSelect: (node: TreeNode) => void;
  selectedId: string | null;
}

function TreeItem({ node, depth, onSelect, selectedId }: TreeItemProps) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = node.children && node.children.length > 0;
  const IconComponent = I[typeIcon[node.type] ?? "docs"];
  const isSelected = selectedId === node.id;

  return (
    <div>
      <div
        className={`flex items-center gap-1.5 py-1 px-2 rounded-lg cursor-pointer transition-colors text-xs ${
          isSelected
            ? "bg-[rgba(77,196,255,0.15)] text-ink-hi"
            : "hover:bg-bg-glass text-ink-muted hover:text-ink-hi"
        }`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => {
          onSelect(node);
          if (hasChildren) setExpanded(!expanded);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onSelect(node);
        }}
      >
        {/* Expand/collapse caret */}
        {hasChildren ? (
          <motion.span
            animate={{ rotate: expanded ? 90 : 0 }}
            transition={{ duration: 0.15 }}
            className="text-ink-muted w-3 h-3 flex items-center justify-center"
          >
            ▸
          </motion.span>
        ) : (
          <span className="w-3" />
        )}

        {/* Icon */}
        <IconComponent width={13} height={13} style={{ color: statusColor[node.status ?? "healthy"] ?? "var(--text-secondary)" }} />

        {/* Label */}
        <span className="truncate font-mono text-[11px]">{node.label}</span>

        {/* Status dot */}
        {node.status && (
          <span
            className="ml-auto w-1.5 h-1.5 rounded-full flex-shrink-0"
            style={{ backgroundColor: statusColor[node.status] }}
          />
        )}
      </div>

      <AnimatePresence>
        {expanded && hasChildren && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden"
          >
            {node.children!.map((child) => (
              <TreeItem
                key={child.id}
                node={child}
                depth={depth + 1}
                onSelect={onSelect}
                selectedId={selectedId}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface ResourceTreeProps {
  platformId?: string;
}

/**
 * ResourceTree — IDE-style platform resource explorer.
 * Displays cluster → namespace → deployment → pod hierarchy with status indicators.
 */
export function ResourceTree({ platformId: _platformId }: ResourceTreeProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<TreeNode | null>(null);

  const handleSelect = (node: TreeNode) => {
    setSelectedId(node.id);
    setSelectedNode(node);
  };

  return (
    <div className="panel panel-b flex flex-col h-full min-h-[400px]">
      <div
        className="flex items-center justify-between px-3 py-2 border-b"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <I.net width={14} height={14} className="text-accent-sky" />
          <span className="text-[10px] font-mono uppercase tracking-widest text-ink-muted font-bold">
            Resource Explorer
          </span>
        </div>
        <button className="btn btn-xs btn-ghost">
          <I.refresh width={12} height={12} />
        </button>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Tree */}
        <div className="w-72 border-r overflow-y-auto py-2" style={{ borderColor: "var(--border)" }}>
          {MOCK_TREE.map((node) => (
            <TreeItem
              key={node.id}
              node={node}
              depth={0}
              onSelect={handleSelect}
              selectedId={selectedId}
            />
          ))}
        </div>

        {/* Detail panel */}
        <div className="flex-1 p-4 overflow-y-auto">
          {selectedNode ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-ink-hi">{selectedNode.label}</span>
                {selectedNode.status && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase text-black"
                    style={{ backgroundColor: statusColor[selectedNode.status] }}
                  >
                    {selectedNode.status}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded-lg bg-bg-glass border" style={{ borderColor: "var(--border)" }}>
                  <span className="text-ink-muted block text-[9px] uppercase">Type</span>
                  <span className="text-ink-hi font-mono capitalize">{selectedNode.type}</span>
                </div>
                <div className="p-2 rounded-lg bg-bg-glass border" style={{ borderColor: "var(--border)" }}>
                  <span className="text-ink-muted block text-[9px] uppercase">Children</span>
                  <span className="text-ink-hi font-mono">{selectedNode.children?.length ?? 0}</span>
                </div>
              </div>

              {/* Context actions */}
              <div className="flex flex-wrap gap-1.5 mt-2">
                <button className="btn btn-xs btn-ghost">
                  <I.search width={12} height={12} /> Describe
                </button>
                <button className="btn btn-xs btn-ghost">
                  <I.events width={12} height={12} /> Logs
                </button>
                <button className="btn btn-xs btn-ghost">
                  <I.devtools width={12} height={12} /> Exec
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-ink-muted opacity-50">
              <I.net width={32} height={32} />
              <span className="mt-2 text-xs">Select a resource to view details</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
