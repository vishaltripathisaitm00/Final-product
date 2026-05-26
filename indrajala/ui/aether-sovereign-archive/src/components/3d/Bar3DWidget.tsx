import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

interface BarProps {
  position: [number, number, number];
  height: number;
  color: string;
}

function Bar({ position, height, color }: BarProps) {
  return (
    <mesh position={[position[0], height / 2 + position[1], position[2]]}>
      <boxGeometry args={[0.3, height, 0.3]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.3}
        roughness={0.2}
        metalness={0.8}
      />
    </mesh>
  );
}

interface Bar3DWidgetProps {
  data?: Array<{ label: string; value: number; color: string }>;
}

/**
 * Bar3DWidget renders multi-dimensional resource or cluster comparisons in interactive 3D.
 */
export function Bar3DWidget({ data = [] }: Bar3DWidgetProps) {
  const chartData = data.length > 0 ? data : [
    { label: "Cluster A", value: 1.5, color: "var(--sky)" },
    { label: "Cluster B", value: 2.3, color: "var(--mint)" },
    { label: "Cluster C", value: 0.8, color: "var(--amber)" },
    { label: "Cluster D", value: 3.1, color: "var(--rose)" },
  ];

  return (
    <div className="panel panel-fx panel-fx-particles flex flex-col p-4 h-full min-h-[220px]">
      <div className="panel-kicker mb-2">3D MULTI-CLUSTER COMPARISON</div>
      <div className="flex-1 rounded-xl overflow-hidden bg-black/40 border border-border relative">
        <Canvas camera={{ position: [0, 3, 5], fov: 50 }}>
          <ambientLight intensity={0.2} />
          <pointLight position={[10, 10, 10]} intensity={1.5} />
          <directionalLight position={[-5, 5, -5]} intensity={0.5} />

          {chartData.map((bar, i) => (
            <Bar
              key={i}
              position={[i * 0.8 - (chartData.length - 1) * 0.4, 0, 0]}
              height={bar.value}
              color={bar.color}
            />
          ))}

          {/* Floor grid */}
          <gridHelper args={[10, 10, "#444", "#222"]} position={[0, 0, 0]} />

          <OrbitControls enableZoom={false} autoRotate autoRotateSpeed={0.5} />
        </Canvas>
        <div className="absolute bottom-2 right-2 text-[9px] font-mono text-ink-muted bg-black/60 px-2 py-0.5 rounded border border-border">
          Drag to rotate chart
        </div>
      </div>
    </div>
  );
}
