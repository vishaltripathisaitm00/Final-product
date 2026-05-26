import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useUI } from "@/lib/store";
import * as THREE from "three";

function detectWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

function Lattice({ count = 220, light = false }: { count?: number; light?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const lineRef = useRef<THREE.LineSegments>(null);
  const { mouse } = useThree();
  const palette = light
    ? {
        node: "#0b3f75",
        emissive: "#1a7ec8",
        line: "#3357c8",
        lineOpacity: 0.62,
        ambient: 0.72,
        pointA: 1.1,
        pointB: 1.0,
      }
    : {
        node: "#cfe6ff",
        emissive: "#4dc4ff",
        line: "#7e9bff",
        lineOpacity: 0.32,
        ambient: 0.4,
        pointA: 1.2,
        pointB: 1.0,
      };

  const positions = useMemo(() => {
    const arr: [number, number, number][] = [];
    const phi = Math.PI * (Math.sqrt(5) - 1);
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const theta = phi * i;
      arr.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
    }
    return arr;
  }, [count]);

  const linePositions = useMemo(() => {
    const segs: number[] = [];
    for (let i = 0; i < positions.length; i++) {
      const a = positions[i]!;
      let nearest: number[] = [];
      let nearestD: number[] = [];
      for (let j = 0; j < positions.length; j++) {
        if (i === j) continue;
        const b = positions[j]!;
        const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
        if (nearestD.length < 3 || d < Math.max(...nearestD)) {
          if (nearestD.length >= 3) {
            const idx = nearestD.indexOf(Math.max(...nearestD));
            nearestD.splice(idx, 1);
            nearest.splice(idx, 1);
          }
          nearestD.push(d);
          nearest.push(j);
        }
      }
      for (const j of nearest) {
        if (j > i) {
          const b = positions[j]!;
          segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
        }
      }
    }
    return new Float32Array(segs);
  }, [positions]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (ref.current) {
      const dummy = new THREE.Object3D();
      for (let i = 0; i < positions.length; i++) {
        const [x, y, z] = positions[i]!;
        const pulse = 0.06 * Math.sin(t * 1.6 + i * 0.31);
        dummy.position.set(x * (1.6 + pulse), y * (1.6 + pulse), z * (1.6 + pulse));
        dummy.scale.setScalar(0.018 + 0.01 * Math.sin(t * 1.2 + i));
        dummy.updateMatrix();
        ref.current.setMatrixAt(i, dummy.matrix);
      }
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.rotation.y = t * 0.08 + mouse.x * 0.4;
      ref.current.rotation.x = mouse.y * 0.25 - 0.05;
    }
    if (lineRef.current) {
      lineRef.current.rotation.y = t * 0.08 + mouse.x * 0.4;
      lineRef.current.rotation.x = mouse.y * 0.25 - 0.05;
    }
    if (matRef.current) {
      matRef.current.emissiveIntensity = 1.4 + 0.4 * Math.sin(t * 1.4);
    }
  });

  return (
    <>
      <ambientLight intensity={palette.ambient} />
      <pointLight position={[3, 3, 3]} intensity={palette.pointA} color="#8c6fff" />
      <pointLight position={[-3, -2, 2]} intensity={palette.pointB} color="#4dc4ff" />
      <instancedMesh ref={ref} args={[undefined, undefined, positions.length]}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial ref={matRef} color={palette.node} emissive={palette.emissive} emissiveIntensity={light ? 0.95 : 1.6} metalness={light ? 0.32 : 0.6} roughness={light ? 0.18 : 0.25} />
      </instancedMesh>
      <lineSegments ref={lineRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" array={linePositions} count={linePositions.length / 3} itemSize={3} args={[linePositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={palette.line} transparent opacity={palette.lineOpacity} />
      </lineSegments>
    </>
  );
}

function Fallback2D({ animated = true, light = false }: { animated?: boolean; light?: boolean }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = c.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    let raf = 0;
    const dots: { x: number; y: number; vx: number; vy: number; r: number }[] = [];
    const dpr = Math.min(window.devicePixelRatio ?? 1, 2);
    const resize = () => {
      const r = cv.getBoundingClientRect();
      cv.width = r.width * dpr; cv.height = r.height * dpr;
    };
    resize();
    window.addEventListener("resize", resize);
    for (let i = 0; i < 80; i++) {
      dots.push({
        x: Math.random() * cv.width, y: Math.random() * cv.height,
        vx: (Math.random() - 0.5) * 0.4 * dpr, vy: (Math.random() - 0.5) * 0.4 * dpr,
        r: (Math.random() * 1.6 + 0.6) * dpr,
      });
    }
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = light ? "rgba(11,63,117,.76)" : "rgba(95,200,255,.55)";
      for (const d of dots) {
        if (animated) {
          d.x += d.vx; d.y += d.vy;
          if (d.x < 0 || d.x > cv.width) d.vx *= -1;
          if (d.y < 0 || d.y > cv.height) d.vy *= -1;
        }
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = light ? "rgba(51,87,200,.28)" : "rgba(139,109,255,.16)"; ctx.lineWidth = dpr;
      for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i]!, b = dots[j]!;
        const dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy;
        if (d2 < (90 * dpr) ** 2) {
          ctx.globalAlpha = 1 - Math.sqrt(d2) / (90 * dpr);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };
    const tick = () => {
      draw();
      raf = requestAnimationFrame(tick);
    };
    if (animated) tick();
    else draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [animated, light]);
  return <canvas ref={c} style={{ width: "100%", height: "100%", display: "block" }} />;
}

export function HeroNet() {
  const motionMode = useUI((s) => s.motion);
  const theme = useUI((s) => s.theme);
  const light = theme === "light";
  const [supported] = useState(() => typeof window !== "undefined" && detectWebGL());
  if (!supported || motionMode === "reduced") return <Fallback2D animated={motionMode !== "reduced"} light={light} />;
  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 0, 3.6], fov: 50 }}>
      <Suspense fallback={null}>
        <Lattice light={light} />
      </Suspense>
    </Canvas>
  );
}
