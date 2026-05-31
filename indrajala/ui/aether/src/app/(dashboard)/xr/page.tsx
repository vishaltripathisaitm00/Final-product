"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Glasses, Maximize2, RotateCcw } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface XrNode {
  id: string;
  label: string;
  health: "healthy" | "warning" | "critical";
  x: number;
  y: number;
  z: number;
}

interface XrSession {
  active: boolean;
  mode: "inline" | "immersive-vr" | "immersive-ar";
}

// ── Canvas hologram renderer (2-D fallback when WebXR unavailable) ────────────

function HologramCanvas({
  nodes,
  rotation,
}: {
  nodes: XrNode[];
  rotation: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;

    ctx.clearRect(0, 0, W, H);

    // Draw holographic grid
    ctx.strokeStyle = "rgba(0,240,255,0.12)";
    ctx.lineWidth = 1;
    for (let i = 0; i < W; i += 40) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, H);
      ctx.stroke();
    }
    for (let j = 0; j < H; j += 40) {
      ctx.beginPath();
      ctx.moveTo(0, j);
      ctx.lineTo(W, j);
      ctx.stroke();
    }

    // Draw cluster nodes with simulated 3-D rotation
    nodes.forEach((node) => {
      const angle = (node.x * Math.PI) / 180 + rotation;
      const projX = cx + (node.z * 200 * Math.cos(angle) - node.y * 80);
      const projY = cy + node.z * 200 * Math.sin(angle) * 0.4 - node.y * 60;

      const color =
        node.health === "healthy"
          ? "#00f0ff"
          : node.health === "warning"
            ? "#f5a623"
            : "#ef4444";

      // Glow
      const grd = ctx.createRadialGradient(projX, projY, 0, projX, projY, 20);
      grd.addColorStop(0, color.replace(")", ",0.8)").replace("rgb", "rgba"));
      grd.addColorStop(1, "transparent");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(projX, projY, 20, 0, Math.PI * 2);
      ctx.fill();

      // Core circle
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projX, projY, 7, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = "11px 'Geist Mono', monospace";
      ctx.fillText(node.label, projX + 11, projY + 4);
    });

    // Draw connecting lines between adjacent nodes
    ctx.strokeStyle = "rgba(0,240,255,0.25)";
    ctx.lineWidth = 1;
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const aAngle = (a.x * Math.PI) / 180 + rotation;
      const bAngle = (b.x * Math.PI) / 180 + rotation;
      const ax = cx + (a.z * 200 * Math.cos(aAngle) - a.y * 80);
      const ay = cy + a.z * 200 * Math.sin(aAngle) * 0.4 - a.y * 60;
      const bx = cx + (b.z * 200 * Math.cos(bAngle) - b.y * 80);
      const by = cy + b.z * 200 * Math.sin(bAngle) * 0.4 - b.y * 60;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }, [nodes, rotation]);

  return (
    <canvas
      ref={canvasRef}
      width={900}
      height={500}
      className="w-full rounded-lg border border-cyan-500/20 bg-black/60"
      style={{ imageRendering: "pixelated" }}
    />
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

const SAMPLE_NODES: XrNode[] = [
  { id: "n1", label: "control-plane", health: "healthy", x: 0, y: 0, z: 0.9 },
  { id: "n2", label: "node-1", health: "healthy", x: 60, y: 0.3, z: 0.7 },
  { id: "n3", label: "node-2", health: "warning", x: 120, y: -0.2, z: 0.8 },
  { id: "n4", label: "node-3", health: "healthy", x: 180, y: 0.1, z: 0.75 },
  { id: "n5", label: "auth-svc", health: "healthy", x: 240, y: 0.4, z: 0.6 },
  { id: "n6", label: "api-gateway", health: "critical", x: 300, y: -0.3, z: 0.85 },
];

export default function XrPage() {
  const [xrSupported, setXrSupported] = useState<boolean | null>(null);
  const [session, setSession] = useState<XrSession>({
    active: false,
    mode: "inline",
  });
  const [rotation, setRotation] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);

  useEffect(() => {
    // Detect WebXR support
    if (typeof navigator !== "undefined" && "xr" in navigator) {
      // @ts-expect-error — WebXR types not bundled
      navigator.xr?.isSessionSupported("immersive-ar").then((supported: boolean) => {
        setXrSupported(supported);
      }).catch(() => setXrSupported(false));
    } else {
      setXrSupported(false);
    }
  }, []);

  useEffect(() => {
    if (!autoRotate) return;
    const id = setInterval(() => {
      setRotation((r) => r + 0.005);
    }, 16);
    return () => clearInterval(id);
  }, [autoRotate]);

  const launchXr = async () => {
    if (!("xr" in navigator)) return;
    try {
      // @ts-expect-error — WebXR API
      const xr = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["dom-overlay"],
      });
      setSession({ active: true, mode: "immersive-ar" });
      xr.addEventListener("end", () =>
        setSession({ active: false, mode: "inline" })
      );
    } catch (e) {
      console.warn("WebXR session failed:", e);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Glasses className="h-6 w-6 text-cyan-400" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Holographic Cluster View
            </h1>
            <p className="text-sm text-muted-foreground">
              WebXR · Immersive AR infrastructure topology
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant={xrSupported ? "default" : "secondary"}
            className={
              xrSupported
                ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
                : ""
            }
          >
            {xrSupported === null
              ? "Detecting…"
              : xrSupported
                ? "WebXR Available"
                : "WebXR Not Supported"}
          </Badge>
          {session.active && (
            <Badge className="border-green-500/40 bg-green-500/10 text-green-300">
              XR Session Active
            </Badge>
          )}
        </div>
      </div>

      {/* Canvas */}
      <Card className="overflow-hidden border-cyan-500/20 bg-black/40 p-4">
        <HologramCanvas nodes={SAMPLE_NODES} rotation={rotation} />
      </Card>

      {/* Controls */}
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setAutoRotate((v) => !v)}
          className="border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10"
        >
          <RotateCcw className="mr-2 h-4 w-4" />
          {autoRotate ? "Pause Rotation" : "Resume Rotation"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={launchXr}
          disabled={!xrSupported || session.active}
          className="border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-40"
        >
          <Maximize2 className="mr-2 h-4 w-4" />
          Enter AR Mode
        </Button>
      </div>

      {/* Node legend */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {SAMPLE_NODES.map((node) => (
          <Card
            key={node.id}
            className="flex items-center gap-3 border-white/5 bg-white/5 px-4 py-3"
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                backgroundColor:
                  node.health === "healthy"
                    ? "#00f0ff"
                    : node.health === "warning"
                      ? "#f5a623"
                      : "#ef4444",
              }}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{node.label}</p>
              <p className="text-xs capitalize text-muted-foreground">
                {node.health}
              </p>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
