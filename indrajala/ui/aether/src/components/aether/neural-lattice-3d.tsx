"use client";

/**
 * NeuralLattice3D — Pure-canvas quantum neural network visualisation.
 *
 * Zero external dependencies. Uses custom perspective projection with:
 *   - Quantum amplitude pulsing (nodes glow proportional to |ψ|²)
 *   - Hadamard-inspired edge weight colouring
 *   - Autonomous slow rotation in 3D (Euler angles)
 *   - Health-reactive colour: green(ok) → amber(warn) → red(critical)
 *   - Hover detection in projected 2D space
 */

import * as React from "react";
import { cn } from "@/lib/utils";

export interface LatticeNode {
  id:       string;
  label:    string;
  status:   "ok" | "warn" | "critical" | "unknown";
  /** Quantum amplitude [0, 1] — drives glow intensity */
  amplitude?: number;
  /** Group for layout clustering */
  group?: number;
}

export interface LatticeEdge {
  from:    string;
  to:      string;
  /** Edge weight [0, 1] — drives opacity + Hadamard colour shift */
  weight?: number;
}

interface Props {
  nodes:   LatticeNode[];
  edges:   LatticeEdge[];
  width?:  number;
  height?: number;
  className?: string;
  onNodeClick?: (id: string) => void;
}

// ── 3D geometry helpers ───────────────────────────────────────────────────────

type Vec3 = { x: number; y: number; z: number };

function rotateY(v: Vec3, a: number): Vec3 {
  const ca = Math.cos(a), sa = Math.sin(a);
  return { x: v.x * ca + v.z * sa, y: v.y, z: -v.x * sa + v.z * ca };
}

function rotateX(v: Vec3, a: number): Vec3 {
  const ca = Math.cos(a), sa = Math.sin(a);
  return { x: v.x, y: v.y * ca - v.z * sa, z: v.y * sa + v.z * ca };
}

function project(v: Vec3, fov: number, cx: number, cy: number): { x: number; y: number; scale: number } {
  const z = v.z + fov;
  const scale = fov / (z || 0.001);
  return { x: v.x * scale + cx, y: v.y * scale + cy, scale };
}

// ── Node placement — Fibonacci sphere + group clustering ──────────────────────

function placeNodes(nodes: LatticeNode[], radius: number): Vec3[] {
  const phi = Math.PI * (3 - Math.sqrt(5));
  return nodes.map((n, i) => {
    const groupOffset = ((n.group ?? 0) % 4) * 0.2;
    const y = (1 - (i / (nodes.length - 1 || 1)) * 2) * (radius * (0.8 + groupOffset));
    const r = Math.sqrt(Math.max(0, 1 - (y / radius) ** 2)) * radius;
    const theta = phi * i;
    return { x: r * Math.cos(theta), y, z: r * Math.sin(theta) };
  });
}

// ── Colour palette ────────────────────────────────────────────────────────────

const STATUS_HUE: Record<LatticeNode["status"], number> = {
  ok:       142, // emerald
  warn:     38,  // amber
  critical: 0,   // red
  unknown:  220, // blue-grey
};

function nodeColour(n: LatticeNode, alpha = 1): string {
  const h = STATUS_HUE[n.status];
  const s = n.status === "unknown" ? 20 : 80;
  const l = n.status === "ok" ? 52 : n.status === "warn" ? 55 : 50;
  return `hsla(${h},${s}%,${l}%,${alpha})`;
}

function edgeColour(w: number): string {
  // Hadamard-inspired: high-weight edges shift from cyan (constructive) to violet (interference)
  const h = Math.round(180 + w * 90);
  return `hsla(${h},70%,60%,${0.15 + w * 0.35})`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function NeuralLattice3D({ nodes, edges, width = 520, height = 380, className, onNodeClick }: Props) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const rafRef    = React.useRef<number>(0);
  const angleRef  = React.useRef({ y: 0, x: 0.3 });
  const hoverRef  = React.useRef<string | null>(null);

  // Place nodes once on mount / when node list changes
  const positions3D = React.useMemo(() => placeNodes(nodes, Math.min(width, height) * 0.3), [nodes, width, height]);

  // Build adjacency map for O(1) edge lookup
  const edgeMap = React.useMemo(() => {
    const m = new Map<string, { to: string; weight: number }[]>();
    for (const e of edges) {
      const w = e.weight ?? 0.5;
      if (!m.has(e.from)) m.set(e.from, []);
      m.get(e.from)!.push({ to: e.to, weight: w });
    }
    return m;
  }, [edges]);

  // Index node id → position for edge lookup
  const nodeIndex = React.useMemo(() => {
    const idx = new Map<string, number>();
    nodes.forEach((n, i) => idx.set(n.id, i));
    return idx;
  }, [nodes]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cx = width / 2, cy = height / 2;
    const fov = Math.min(width, height) * 1.1;
    let t = 0;

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      // Very slow rotation
      angleRef.current.y += 0.003;

      // Rotate all positions
      const projected = positions3D.map(pos => {
        const rv = rotateX(rotateY(pos, angleRef.current.y), angleRef.current.x);
        return project(rv, fov, cx, cy);
      });

      // Sort by z so farther nodes draw first (painter's algorithm)
      const order = nodes.map((_, i) => i).sort((a, b) => projected[a]!.scale - projected[b]!.scale);

      // Draw edges
      for (const fromIdx of order) {
        const fromNode = nodes[fromIdx]!;
        const fromP    = projected[fromIdx]!;
        const conns    = edgeMap.get(fromNode.id) ?? [];
        for (const { to, weight } of conns) {
          const toIdx = nodeIndex.get(to);
          if (toIdx === undefined) continue;
          const toP = projected[toIdx]!;
          ctx.beginPath();
          ctx.moveTo(fromP.x, fromP.y);
          ctx.lineTo(toP.x, toP.y);
          ctx.strokeStyle = edgeColour(weight);
          ctx.lineWidth = Math.max(0.5, weight * fromP.scale * 1.5);
          ctx.stroke();
        }
      }

      // Draw nodes
      t += 0.02;
      for (const i of order) {
        const node = nodes[i]!;
        const p    = projected[i]!;
        const amp  = node.amplitude ?? 0.5;
        const r    = Math.max(4, p.scale * 18 * (0.85 + amp * 0.15));
        const pulse = 1 + amp * 0.15 * Math.sin(t * 2 + i * 0.7);
        const isHovered = hoverRef.current === node.id;
        const displayR = r * pulse * (isHovered ? 1.3 : 1);

        // Glow ring (quantum amplitude halo)
        if (amp > 0.1 || node.status !== "unknown") {
          const grd = ctx.createRadialGradient(p.x, p.y, displayR * 0.5, p.x, p.y, displayR * 2.5);
          grd.addColorStop(0, nodeColour(node, 0.25 * amp));
          grd.addColorStop(1, nodeColour(node, 0));
          ctx.beginPath();
          ctx.arc(p.x, p.y, displayR * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = grd;
          ctx.fill();
        }

        // Node body
        const bodyGrd = ctx.createRadialGradient(p.x - displayR * 0.3, p.y - displayR * 0.3, 0, p.x, p.y, displayR);
        bodyGrd.addColorStop(0, nodeColour(node, 0.95));
        bodyGrd.addColorStop(1, nodeColour(node, 0.55));
        ctx.beginPath();
        ctx.arc(p.x, p.y, displayR, 0, Math.PI * 2);
        ctx.fillStyle = bodyGrd;
        ctx.fill();

        // Outline
        ctx.beginPath();
        ctx.arc(p.x, p.y, displayR, 0, Math.PI * 2);
        ctx.strokeStyle = nodeColour(node, isHovered ? 1 : 0.7);
        ctx.lineWidth = isHovered ? 2 : 1;
        ctx.stroke();

        // Label — only render if node is large enough (not occluded)
        if (displayR > 10) {
          ctx.font = `${Math.max(9, Math.round(displayR * 0.65))}px "Geist Mono", monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.fillText(node.label.slice(0, 6), p.x, p.y);
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [nodes, positions3D, edgeMap, nodeIndex, width, height]);

  // Hover detection in projected 2D space
  const handleMouseMove = React.useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const cx = width / 2, cy = height / 2;
    const fov = Math.min(width, height) * 1.1;

    let closest: string | null = null;
    let minDist = Infinity;
    positions3D.forEach((pos, i) => {
      const rv = rotateX(rotateY(pos, angleRef.current.y), angleRef.current.x);
      const p  = project(rv, fov, cx, cy);
      const r  = Math.max(4, p.scale * 18);
      const d  = Math.hypot(mx - p.x, my - p.y);
      if (d < r * 2 && d < minDist) { minDist = d; closest = nodes[i]!.id; }
    });
    hoverRef.current = closest;
  }, [nodes, positions3D, width, height]);

  const handleClick = React.useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (hoverRef.current && onNodeClick) onNodeClick(hoverRef.current);
  }, [onNodeClick]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={cn("block cursor-crosshair", className)}
      onMouseMove={handleMouseMove}
      onClick={handleClick}
      style={{ imageRendering: "crisp-edges" }}
    />
  );
}
