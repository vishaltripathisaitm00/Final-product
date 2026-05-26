// AETHER v4 — NeuralLattice (Interactive 3D Cosmic R3F Constellation)
//
// Animated platform-topology constellation with real 3D depth and WebGL rendering.
// Implemented via React Three Fiber (R3F) and Three.js with full fallback mechanisms.
//
// Layers (back → front):
//   1. Twinkling 3D particle vortex - 800+ nodes orbiting the space using R3F useFrame.
//   2. Pulsating 3D central hub - wireframe geodesic sphere with active health colors.
//   3. Floating 3D platform nodes - active status colors with multi-level glowing materials.
//   4. Interactive OrbitControls - allows user to rotate, zoom, and explore the constellation in real 3D.
//   5. Emissive light trails - linking active platforms to the central core.

import React, { useMemo, useState, useEffect, useRef, useId } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useSelector } from "@legendapp/state/react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Points, PointMaterial } from "@react-three/drei";
import * as THREE from "three";
import { HoverTip } from "../HoverTip";
import { fmtInt, fmtRelative } from "@/lib/utils";
import type { Platform } from "@/lib/types";
import { systemHealth$ } from "@/stores/systemHealth";

type HealthState = "healthy" | "warning" | "critical" | "unknown";

interface Props {
  platforms: Platform[];
  hub: { healthy: number; degraded: number; down: number; total: number };
  healthState?: HealthState;
}

const HEALTH_ACCENT: Record<HealthState, string> = {
  healthy: "#06b6d4",
  warning: "#f59e0b",
  critical: "#ef4444",
  unknown: "#06b6d4",
};

// WebGL availability check helper
function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch (e) {
    return false;
  }
}

export function NeuralLattice({ platforms, hub, healthState = "healthy" }: Props) {
  const [hasWebGL, setHasWebGL] = useState(false);

  useEffect(() => {
    setHasWebGL(isWebGLAvailable());
  }, []);

  if (hasWebGL) {
    return <NeuralLattice3D platforms={platforms} hub={hub} healthState={healthState} />;
  } else {
    return <NeuralLattice2D platforms={platforms} hub={hub} healthState={healthState} />;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3D React Three Fiber (R3F) Core Implementation
// ─────────────────────────────────────────────────────────────────────────────

function ThreeScene({
  platforms,
  accentColor,
  nav,
  hoverId,
  setHoverId,
}: {
  platforms: Platform[];
  accentColor: string;
  nav: (path: string) => void;
  hoverId: string | null;
  setHoverId: (id: string | null) => void;
}) {
  const hubRef = useRef<THREE.Mesh>(null);

  // Pulsate central hub scale
  useFrame(({ clock }) => {
    if (hubRef.current) {
      const scale = 1.0 + Math.sin(clock.getElapsedTime() * 3) * 0.08;
      hubRef.current.scale.set(scale, scale, scale);
    }
  });

  // Calculate platform coordinates in a 3D spherical shell
  const nodes = useMemo(() => {
    return platforms.map((p, idx) => {
      const phi = Math.acos(-1 + (2 * idx) / Math.max(1, platforms.length));
      const theta = Math.sqrt(platforms.length * Math.PI) * phi;

      const R = 4.8;
      const x = R * Math.cos(theta) * Math.sin(phi);
      const y = R * Math.sin(theta) * Math.sin(phi);
      const z = R * Math.cos(phi);

      const color =
        p.status === "healthy"
          ? "#06b6d4"
          : p.status === "degraded" || p.status === "syncing"
          ? "#f59e0b"
          : "#ef4444";

      return { p, x, y, z, color };
    });
  }, [platforms]);

  // Orbiting starfield coordinates
  const starPositions = useMemo(() => {
    const list = new Float32Array(900);
    for (let i = 0; i < 300; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const R = 6.0 + Math.random() * 4.0;
      list[i * 3] = R * Math.cos(theta) * Math.sin(phi);
      list[i * 3 + 1] = R * Math.sin(theta) * Math.sin(phi);
      list[i * 3 + 2] = R * Math.cos(phi);
    }
    return list;
  }, []);

  const starsRef = useRef<any>(null);
  useFrame(({ clock }) => {
    if (starsRef.current) {
      starsRef.current.rotation.y = clock.getElapsedTime() * 0.05;
      starsRef.current.rotation.x = clock.getElapsedTime() * 0.02;
    }
  });

  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} intensity={1.5} />

      {/* Swirling particle starfield */}
      <Points ref={starsRef} positions={starPositions} stride={3}>
        <PointMaterial transparent color="#06b6d4" size={0.07} sizeAttenuation depthWrite={false} opacity={0.4} />
      </Points>

      {/* Central pulsating core */}
      <mesh ref={hubRef} position={[0, 0, 0]}>
        <sphereGeometry args={[1.3, 16, 16]} />
        <meshStandardMaterial
          wireframe
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={1.8}
        />
      </mesh>

      {/* Active connections and platforms */}
      {nodes.map(({ p, x, y, z, color }) => {
        const active = hoverId === p.id;
        const linePoints = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(x, y, z)];
        const lineGeom = new THREE.BufferGeometry().setFromPoints(linePoints);
        const lineMaterial = new THREE.LineBasicMaterial({
          color: active ? color : accentColor,
          opacity: active ? 0.8 : 0.2,
          transparent: true,
        });
        const lineObject = new THREE.Line(lineGeom, lineMaterial);

        return (
          <group key={p.id}>
            {/* Light trails (Edges) */}
            <primitive object={lineObject} />

            {/* Platform Sphere */}
            <mesh
              position={[x, y, z]}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoverId(p.id);
              }}
              onPointerOut={() => setHoverId(null)}
              onClick={() => nav(`/platforms/${encodeURIComponent(p.id)}`)}
            >
              <sphereGeometry args={[0.32, 16, 16]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={active ? 3.0 : 1.2}
              />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

function NeuralLattice3D({ platforms, hub, healthState = "healthy" }: Props) {
  const nav = useNavigate();
  const accentColor = HEALTH_ACCENT[healthState];
  const agentActive = useSelector(systemHealth$.agentActive);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const activePlatform = useMemo(() => {
    return platforms.find((p) => p.id === hoverId);
  }, [hoverId, platforms]);

  return (
    <motion.div
      className="lattice"
      animate={{ opacity: agentActive ? 0.35 : 1 }}
      transition={{ duration: 0.6 }}
      style={{ position: "relative", width: "100%", height: "360px", background: "transparent" }}
    >
      {/* Three.js interactive viewport */}
      <Canvas camera={{ position: [0, 0, 8.5], fov: 60 }} style={{ background: "transparent" }}>
        <OrbitControls enableZoom={true} maxDistance={15} minDistance={4} autoRotate autoRotateSpeed={0.3} />
        <ThreeScene
          platforms={platforms}
          accentColor={accentColor}
          nav={nav}
          hoverId={hoverId}
          setHoverId={setHoverId}
        />
      </Canvas>

      {/* Floating dynamic status tooltip overlay */}
      {activePlatform && (
        <div
          style={{
            position: "absolute",
            bottom: "16px",
            left: "16px",
            background: "rgba(10, 10, 12, 0.85)",
            backdropFilter: "blur(8px)",
            border: "1px solid var(--border-focus, #333)",
            padding: "12px",
            borderRadius: "8px",
            fontSize: "11px",
            color: "var(--text-primary, #fff)",
            pointerEvents: "none",
            zIndex: 10,
          }}
        >
          <div style={{ fontWeight: "bold", marginBottom: "6px" }}>
            Platform · {activePlatform.name}
          </div>
          <div>Region: {activePlatform.region}</div>
          <div>Status: {activePlatform.status}</div>
          <div>Latency: {Math.round(activePlatform.latencyMs)} ms</div>
          <div>Signal Strength: {Math.round(activePlatform.signalStrength ?? 0)}%</div>
          <div>Node Count: {activePlatform.nodeCount}</div>
        </div>
      )}

      {/* Static status display cards */}
      <div className="lattice-hub-card">
        <span className="lattice-hub-chip ok">
          <span /> {hub.healthy} healthy
        </span>
        <span className="lattice-hub-chip warn">
          <span /> {hub.degraded} degraded
        </span>
        <span className="lattice-hub-chip err">
          <span /> {hub.down} down
        </span>
      </div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2D SVG constellation Fallback Implementation (Zero Uptime Gaps)
// ─────────────────────────────────────────────────────────────────────────────

function NeuralLattice2D({ platforms, hub, healthState = "healthy" }: Props) {
  const nav = useNavigate();
  const accentColor = HEALTH_ACCENT[healthState];
  const agentActive = useSelector(systemHealth$.agentActive);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const uid = useId().replace(/[^a-z0-9]/gi, "");

  const W = 520;
  const H = 360;
  const CX = W / 2;
  const CY = H / 2;
  const R = Math.min(W, H) * 0.34;

  const stars = useMemo(() => {
    const list: Array<{ x: number; y: number; r: number; delay: number; dur: number }> = [];
    let seed = 7;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < 90; i++) {
      list.push({
        x: rng() * W,
        y: rng() * H,
        r: 0.4 + rng() * 1.4,
        delay: rng() * 3,
        dur: 1.8 + rng() * 3,
      });
    }
    return list;
  }, []);

  const ordered = useMemo(() => {
    const rank = (s: string) =>
      s === "unreachable" ? 0 : s === "degraded" ? 1 : s === "syncing" ? 2 : 3;
    return [...platforms].sort((a, b) => rank(a.status) - rank(b.status));
  }, [platforms]);

  const nodes = useMemo(
    () =>
      ordered.slice(0, 14).map((p, i, arr) => {
        const angle = -Math.PI / 2 + (i / Math.max(1, arr.length)) * Math.PI * 2;
        return {
          p,
          x: CX + Math.cos(angle) * R,
          y: CY + Math.sin(angle) * R,
          angle,
          tone:
            p.status === "healthy"
              ? "ok"
              : p.status === "degraded" || p.status === "syncing"
              ? "warn"
              : "err",
        };
      }),
    [ordered, CX, CY, R]
  );

  const orbitRadii = [0.35, 0.55, 0.78, 1.0, 1.18];
  const comets = orbitRadii.slice(0, 3);

  return (
    <motion.div
      className="lattice"
      animate={{ opacity: agentActive ? 0.3 : 1 }}
      transition={{ duration: 0.6 }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="lattice-svg"
        preserveAspectRatio="xMidYMid meet"
        style={{ "--accent-primary": accentColor } as React.CSSProperties}
      >
        <defs>
          <pattern
            id={`lattice-hex-${uid}`}
            width="32"
            height="28"
            patternUnits="userSpaceOnUse"
            patternTransform="translate(0 0)"
          >
            <path
              d="M 16 0 L 32 8 L 32 20 L 16 28 L 0 20 L 0 8 Z"
              fill="none"
              stroke="var(--accent-primary)"
              strokeOpacity="0.10"
              strokeWidth="0.5"
            />
          </pattern>
          <radialGradient id={`lattice-hex-mask-${uid}`} cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="#000" stopOpacity="1" />
            <stop offset="60%" stopColor="#000" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#000" stopOpacity="0" />
          </radialGradient>
          <mask id={`lattice-hex-fade-${uid}`}>
            <rect width={W} height={H} fill={`url(#lattice-hex-mask-${uid})`} />
          </mask>

          <radialGradient id={`lattice-radar-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.35" />
            <stop offset="60%" stopColor="var(--accent-primary)" stopOpacity="0" />
          </radialGradient>

          <radialGradient id={`lattice-hub-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.6" />
            <stop offset="60%" stopColor="var(--status-purple)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--status-purple)" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`lattice-edge-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.06" />
            <stop offset="50%" stopColor="var(--accent-primary)" stopOpacity="0.6" />
            <stop offset="100%" stopColor="var(--status-purple)" stopOpacity="0.06" />
          </linearGradient>

          <filter id={`lattice-glow-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" />
          </filter>

          <linearGradient id={`lattice-sweep-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0" />
            <stop offset="80%" stopColor="var(--accent-primary)" stopOpacity="0.30" />
            <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g mask={`url(#lattice-hex-fade-${uid})`}>
          <rect width={W} height={H} fill={`url(#lattice-hex-${uid})`} />
        </g>

        <g className="lattice-stars">
          {stars.map((s, i) => (
            <motion.circle
              key={i}
              cx={s.x}
              cy={s.y}
              r={s.r}
              fill="var(--text-secondary)"
              animate={{ opacity: [0.05, 0.6, 0.05] }}
              transition={{
                duration: s.dur,
                repeat: Infinity,
                delay: s.delay,
                ease: "easeInOut",
              }}
            />
          ))}
        </g>

        <g transform={`translate(${CX} ${CY})`}>
          {orbitRadii.map((k, i) => (
            <motion.circle
              key={`orbit-${i}`}
              cx={0}
              cy={0}
              r={R * k}
              fill="none"
              stroke="var(--border-default)"
              strokeOpacity={0.25 - i * 0.03}
              strokeDasharray={i % 2 === 0 ? "1 5" : "2 8"}
              strokeWidth={0.7}
              animate={i % 2 === 0 ? { rotate: 360 } : { rotate: -360 }}
              transition={{ duration: 30 + i * 8, repeat: Infinity, ease: "linear" }}
              style={{ transformOrigin: "center" }}
            />
          ))}
          {comets.map((k, i) => (
            <motion.g
              key={`comet-${i}`}
              animate={{ rotate: 360 }}
              transition={{ duration: 14 + i * 6, repeat: Infinity, ease: "linear" }}
              style={{ transformOrigin: "center" }}
            >
              <circle
                cx={R * k}
                cy={0}
                r={2.5}
                fill="var(--accent-primary)"
                style={{ filter: "drop-shadow(0 0 6px var(--accent-primary))" }}
              />
              <path
                d={`M ${R * k * Math.cos(-0.6)} ${R * k * Math.sin(-0.6)} A ${R * k} ${
                  R * k
                } 0 0 1 ${R * k} 0`}
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 6px var(--accent-glow))" }}
              />
            </motion.g>
          ))}
        </g>

        <motion.g
          animate={{ rotate: 360 }}
          transition={{ duration: 9, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: `${CX}px ${CY}px` }}
        >
          <rect
            x={CX}
            y={CY - 1}
            width={R * 1.25}
            height={2}
            fill={`url(#lattice-sweep-${uid})`}
            opacity="0.85"
          />
        </motion.g>

        <motion.circle
          cx={CX}
          cy={CY}
          r={R * 1.18}
          fill={`url(#lattice-radar-${uid})`}
          animate={{ opacity: [0.15, 0.35, 0.15] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
        />

        <motion.circle
          cx={CX}
          cy={CY}
          r={50}
          fill={`url(#lattice-hub-${uid})`}
          animate={{ r: [50, 58, 50] }}
          transition={{ duration: 3.8, repeat: Infinity, ease: "easeInOut" }}
        />

        {nodes.map(({ p, x, y, tone }, idx) => {
          const active = hoverId === p.id;
          const colorVar = tone === "err" ? "error" : tone === "warn" ? "warning" : "success";
          const strokeColor = `var(--status-${colorVar})`;
          return (
            <g key={p.id}>
              <line
                x1={CX}
                y1={CY}
                x2={x}
                y2={y}
                stroke={active ? strokeColor : `url(#lattice-edge-${uid})`}
                strokeWidth={active ? 1.6 : 0.9}
                strokeLinecap="round"
                style={{ transition: "stroke 220ms, stroke-width 220ms" }}
              />
              <motion.circle
                cx={CX}
                cy={CY}
                r={2.4}
                fill={strokeColor}
                style={{ filter: `drop-shadow(0 0 6px ${strokeColor})` }}
                animate={{ cx: [CX, x], cy: [CY, y], opacity: [0, 1, 0] }}
                transition={{
                  duration: 2.2 + (idx % 4) * 0.3,
                  repeat: Infinity,
                  ease: "linear",
                  delay: idx * 0.18,
                }}
              />
              <motion.circle
                cx={x}
                cy={y}
                r={1.5}
                fill="var(--accent-primary)"
                style={{ filter: "drop-shadow(0 0 4px var(--accent-primary))" }}
                animate={{ cx: [x, CX], cy: [y, CY], opacity: [0, 0.7, 0] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: "easeIn", delay: idx * 0.25 + 1.1 }}
              />
            </g>
          );
        })}

        <circle cx={CX} cy={CY} r={30} fill="var(--bg-base)" stroke="var(--border-focus)" />
        <circle
          cx={CX}
          cy={CY}
          r={30}
          fill="none"
          stroke="var(--accent-primary)"
          strokeOpacity="0.55"
          strokeWidth="0.8"
          filter={`url(#lattice-glow-${uid})`}
        />
        <motion.circle
          cx={CX}
          cy={CY}
          r={22}
          fill="none"
          stroke="var(--accent-primary)"
          strokeOpacity="0.6"
          strokeWidth="0.8"
          strokeDasharray="2 4"
          animate={{ rotate: 360 }}
          transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: `${CX}px ${CY}px` }}
        />
        <text x={CX} y={CY - 2} textAnchor="middle" className="lattice-hub-num">
          {fmtInt(hub.total)}
        </text>
        <text x={CX} y={CY + 12} textAnchor="middle" className="lattice-hub-label">
          nodes
        </text>

        {nodes.map(({ p, x, y, tone }) => {
          const colorVar = tone === "err" ? "error" : tone === "warn" ? "warning" : "success";
          const color = `var(--status-${colorVar})`;
          const glow = `var(--glow-${colorVar})`;
          const active = hoverId === p.id;
          return (
            <HoverTip
              key={p.id}
              title={`Platform · ${p.name}`}
              rows={[
                ["Type", `${p.type} · ${p.region}`],
                ["Status", p.status],
                ["Latency", `${Math.round(p.latencyMs)} ms`],
                ["Signal", `${Math.round(p.signalStrength ?? 0)}%`],
                ["Nodes", fmtInt(p.nodeCount ?? 0)],
                ["Workloads", fmtInt(p.workloadCount ?? 0)],
                ["Last sync", fmtRelative(p.lastSyncAt ?? p.updatedAt)],
              ]}
              hint="Click to open this platform."
            >
              <g
                className="lattice-node"
                onMouseEnter={() => setHoverId(p.id)}
                onMouseLeave={() => setHoverId(null)}
                onClick={() => nav(`/platforms/${encodeURIComponent(p.id)}`)}
                style={{ cursor: "pointer" }}
              >
                <motion.circle
                  cx={x}
                  cy={y}
                  r={active ? 24 : 20}
                  fill={glow}
                  animate={
                    tone === "err"
                      ? { r: [20, 26, 20], opacity: [0.6, 1, 0.6] }
                      : tone === "warn"
                      ? { r: [20, 23, 20], opacity: [0.6, 0.9, 0.6] }
                      : { opacity: [0.6, 0.8, 0.6] }
                  }
                  transition={{ duration: tone === "err" ? 1.2 : 2.2, repeat: Infinity, ease: "easeInOut" }}
                />
                <motion.circle
                  cx={x}
                  cy={y}
                  r={active ? 14 : 11}
                  fill="none"
                  stroke={color}
                  strokeWidth="1.2"
                  strokeOpacity={active ? 1 : 0.7}
                  animate={{ strokeDasharray: ["0 999", "12 12", "0 999"] }}
                  transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                />
                <circle
                  cx={x}
                  cy={y}
                  r={5.5}
                  fill={color}
                  style={{ filter: `drop-shadow(0 0 10px ${color})` }}
                />
                <circle cx={x} cy={y} r={2.2} fill="var(--bg-base)" />
                <text x={x} y={y + 32} textAnchor="middle" className="lattice-node-label">
                  {truncate(p.name, 14)}
                </text>
              </g>
            </HoverTip>
          );
        })}
      </svg>

      <div className="lattice-hub-card">
        <span className="lattice-hub-chip ok">
          <span /> {hub.healthy} healthy
        </span>
        <span className="lattice-hub-chip warn">
          <span /> {hub.degraded} degraded
        </span>
        <span className="lattice-hub-chip err">
          <span /> {hub.down} down
        </span>
      </div>
    </motion.div>
  );
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}
