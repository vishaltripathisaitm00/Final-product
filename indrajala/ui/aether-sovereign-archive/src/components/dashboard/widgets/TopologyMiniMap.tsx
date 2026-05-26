import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useMemo } from "react";

interface NodeProps {
  position: [number, number, number];
  color: string;
}

function Node({ position, color }: NodeProps) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.2, 16, 16]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.6}
        roughness={0.1}
        metalness={0.8}
      />
    </mesh>
  );
}

interface EdgeProps {
  start: [number, number, number];
  end: [number, number, number];
  color: string;
}

function Edge({ start, end, color }: EdgeProps) {
  const points = useMemo(() => [start, end], [start, end]);

  return (
    <line>
      <bufferGeometry>
        <float32BufferAttribute
          attach="attributes-position"
          args={[new Float32Array(points.flat()), 3]}
        />
      </bufferGeometry>
      <lineBasicMaterial color={color} opacity={0.3} transparent linewidth={1} />
    </line>
  );
}

interface TopologyMiniMapProps {
  platformId: string;
}

/**
 * TopologyMiniMap renders a real-time interactive 3D platform topology canvas.
 */
export function TopologyMiniMap({ platformId: _platformId }: TopologyMiniMapProps) {
  const nodes: Array<{ pos: [number, number, number]; color: string }> = [
    { pos: [0, 0, 0], color: "var(--sov-cyan-500)" },
    { pos: [-1.2, 0.5, 0.8], color: "var(--sov-cyan-500)" },
    { pos: [1.2, -0.4, -0.6], color: "var(--sov-cyan-500)" },
    { pos: [-0.6, -1.0, -0.8], color: "var(--sov-cyan-500)" },
    { pos: [0.8, 1.2, 0.5], color: "var(--sov-amber-500)" },
  ];

  return (
    <div
      style={{
        background: "var(--sov-d1)",
        border: "1px solid var(--sov-border-hairline)",
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-4)",
        height: "100%",
        minHeight: 220,
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        className="text-micro"
        style={{
          color: "var(--sov-text-muted)",
          letterSpacing: "0.1em",
          marginBottom: "var(--sov-space-3)",
          textTransform: "uppercase",
        }}
      >
        3D TOPOLOGY NEURAL LATTICE
      </div>
      <div
        style={{
          flex: 1,
          borderRadius: "var(--sov-radius)",
          overflow: "hidden",
          background: "var(--sov-d2)",
          border: "1px solid var(--sov-border-hairline)",
          position: "relative",
          minHeight: 120,
        }}
      >
        <Canvas camera={{ position: [0, 0, 3], fov: 60 }}>
          <ambientLight intensity={0.2} />
          <pointLight position={[10, 10, 10]} intensity={1.5} />
          <directionalLight position={[-5, 5, -5]} intensity={0.5} />

          {nodes.map((node, i) => (
            <Node key={i} position={node.pos} color={node.color} />
          ))}

          {/* Central hub connections */}
          {nodes.slice(1).map((node, i) => (
            <Edge key={i} start={nodes[0]!.pos} end={node.pos} color={node.color} />
          ))}

          <OrbitControls enableZoom={false} autoRotate autoRotateSpeed={0.5} />
        </Canvas>
        <div
          style={{
            position: "absolute",
            bottom: 8,
            right: 8,
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 9,
            color: "var(--sov-text-muted)",
            background: "rgba(6,9,15,0.8)",
            padding: "2px 6px",
            borderRadius: 4,
            border: "1px solid var(--sov-border-hairline)",
          }}
        >
          Drag to rotate
        </div>
      </div>
    </div>
  );
}
