import { useRef, useEffect, useMemo } from "react";
import { motion } from "framer-motion";

interface Node3D {
  x: number;
  y: number;
  z: number;
  px?: number;
  py?: number;
}

interface Edge3D {
  a: number;
  b: number;
}

export function NeuralCore({
  state = "idle",
  voiceActive = false,
}: {
  state?: "idle" | "thinking" | "success" | "error";
  voiceActive?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Sphere geometry data (Icosahedron base projected to sphere)
  const { nodes, edges } = useMemo(() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const rawNodes: Node3D[] = [
      { x: -1, y: t, z: 0 },
      { x: 1, y: t, z: 0 },
      { x: -1, y: -t, z: 0 },
      { x: 1, y: -t, z: 0 },

      { x: 0, y: -1, z: t },
      { x: 0, y: 1, z: t },
      { x: 0, y: -1, z: -t },
      { x: 0, y: 1, z: -t },

      { x: t, y: 0, z: -1 },
      { x: t, y: 0, z: 1 },
      { x: -t, y: 0, z: -1 },
      { x: -t, y: 0, z: 1 },
    ];

    // Normalize to unit sphere
    const normalizedNodes = rawNodes.map((n) => {
      const len = Math.sqrt(n.x * n.x + n.y * n.y + n.z * n.z);
      return { x: n.x / len, y: n.y / len, z: n.z / len };
    });

    const rawEdges: Edge3D[] = [];
    for (let i = 0; i < normalizedNodes.length; i++) {
      for (let j = i + 1; j < normalizedNodes.length; j++) {
        const ni = normalizedNodes[i];
        const nj = normalizedNodes[j];
        if (!ni || !nj) continue;
        const dx = ni.x - nj.x;
        const dy = ni.y - nj.y;
        const dz = ni.z - nj.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        // Icosahedron edges are ~1.05 length
        if (dist < 1.1) {
          rawEdges.push({ a: i, b: j });
        }
      }
    }

    return { nodes: normalizedNodes, edges: rawEdges };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animFrameId: number;
    let angleX = 0;
    let angleY = 0;

    const render = () => {
      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const radius = canvas.width * 0.35;

      // Adjust rotation speed depending on state
      const speedMultiplier = state === "thinking" ? 2.5 : state === "error" ? 0.3 : 1.0;
      angleX += 0.005 * speedMultiplier;
      angleY += 0.008 * speedMultiplier;

      // Get pulse scale
      const time = Date.now() * 0.003 * speedMultiplier;
      const pulse = 1 + Math.sin(time) * (state === "thinking" ? 0.12 : 0.04);
      const activeRadius = radius * pulse;

      // Projection and rotation
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);

      const projected = nodes.map((n) => {
        // Rotate Y
        let x1 = n.x * cosY - n.z * sinY;
        let z1 = n.z * cosY + n.x * sinY;

        // Rotate X
        let y2 = n.y * cosX - z1 * sinX;
        let z2 = z1 * cosX + n.y * sinX;

        // Perspective projection
        const fov = 350;
        const scale = fov / (fov + z2 * activeRadius);

        return {
          x: cx + x1 * activeRadius * scale,
          y: cy + y2 * activeRadius * scale,
          z: z2,
        };
      });

      // Colors mapping to core states
      let strokeStyle = "rgba(124, 172, 248, 0.25)";
      let nodeColor = "var(--oracle-cyan, #1a73e8)";
      let glowColor = "rgba(124, 172, 248, 0.4)";

      if (state === "thinking") {
        strokeStyle = "rgba(224, 96, 0, 0.35)";
        nodeColor = "var(--oracle-amber, #e06000)";
        glowColor = "rgba(224, 96, 0, 0.5)";
      } else if (state === "success") {
        strokeStyle = "rgba(19, 115, 51, 0.35)";
        nodeColor = "var(--oracle-green, #137333)";
        glowColor = "rgba(19, 115, 51, 0.5)";
      } else if (state === "error") {
        strokeStyle = "rgba(217, 48, 37, 0.35)";
        nodeColor = "var(--oracle-red, #d93025)";
        glowColor = "rgba(217, 48, 37, 0.5)";
      }

      // Draw active voice wave displacements if voiceActive is on
      if (voiceActive) {
        ctx.beginPath();
        ctx.arc(cx, cy, activeRadius * 1.15, 0, Math.PI * 2);
        ctx.strokeStyle = strokeStyle.replace(/[^,]+(?=\))/, "0.1");
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Draw Edges
      ctx.lineWidth = 1.2;
      edges.forEach((edge) => {
        const p1 = projected[edge.a];
        const p2 = projected[edge.b];
        if (!p1 || !p2) return;

        // Depth cueing (opacity based on depth)
        const avgZ = (p1.z + p2.z) / 2;
        const alpha = Math.max(0.1, 1 - (avgZ + 1) / 2);

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = strokeStyle.replace(/[^,]+(?=\))/, String(alpha * 0.5));
        ctx.stroke();
      });

      // Draw Nodes
      projected.forEach((p) => {
        const alpha = Math.max(0.1, 1 - (p.z + 1) / 2);
        const nodeSize = 4 * (1.5 - (p.z + 1) / 2);

        ctx.beginPath();
        ctx.arc(p.x, p.y, nodeSize, 0, Math.PI * 2);
        ctx.fillStyle = nodeColor;
        ctx.globalAlpha = alpha;

        // Glow layer for front nodes
        if (p.z < 0) {
          ctx.shadowBlur = 10;
          ctx.shadowColor = glowColor;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1.0;
      });

      // Overlay status signatures inside the core
      if (state === "success") {
        ctx.font = "bold 20px sans-serif";
        ctx.fillStyle = "var(--oracle-green)";
        ctx.textAlign = "center";
        ctx.fillText("✓", cx, cy + 6);
      } else if (state === "error") {
        ctx.font = "bold 20px sans-serif";
        ctx.fillStyle = "var(--oracle-red)";
        ctx.textAlign = "center";
        ctx.fillText("✕", cx, cy + 6);
      }

      animFrameId = requestAnimationFrame(render);
    };

    render();

    return () => cancelAnimationFrame(animFrameId);
  }, [nodes, edges, state, voiceActive]);

  return (
    <div className="flex flex-col items-center justify-center p-4 font-sans select-none">
      <div className="relative w-[180px] h-[180px] rounded-full border border-dashed border-[var(--oracle-border)] flex items-center justify-center bg-[var(--oracle-surface-alt)] shadow-inner">
        {/* Core Canvas */}
        <canvas
          ref={canvasRef}
          width={180}
          height={180}
          className="absolute inset-0 z-10 pointer-events-none"
        />

        {/* Orbit halo ring */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
          className="absolute w-[164px] h-[164px] rounded-full border border-[var(--oracle-border)] border-t-[var(--oracle-cyan)]"
        />

        {/* Pulse radar overlay */}
        {state === "thinking" && (
          <motion.div
            animate={{ scale: [0.8, 1.4], opacity: [0.6, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
            className="absolute w-[120px] h-[120px] rounded-full border border-[var(--oracle-border-accent)] pointer-events-none"
          />
        )}
      </div>

      <div className="mt-5 text-center">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--oracle-text-dim)]">
          Core State:
        </span>
        <span
          className={`ml-1.5 text-[10px] uppercase tracking-widest font-bold ${
            state === "thinking"
              ? "text-[var(--oracle-amber)]"
              : state === "success"
              ? "text-[var(--oracle-green)]"
              : state === "error"
              ? "text-[var(--oracle-red)]"
              : "text-[var(--oracle-cyan)]"
          }`}
        >
          {state}
        </span>
      </div>
    </div>
  );
}
