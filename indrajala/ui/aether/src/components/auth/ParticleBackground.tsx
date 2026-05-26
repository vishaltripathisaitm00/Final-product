import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

// Check if WebGL is available on this system
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")));
  } catch {
    return false;
  }
}

interface ParticleData {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
}

function R3FParticles() {
  const { pointer } = useThree();

  // Create 150 particles inside an interactive 3D box boundary
  const particleCount = 150;
  const particles = useMemo<ParticleData[]>(() => {
    return Array.from({ length: particleCount }, () => ({
      pos: new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 4
      ),
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.015,
        (Math.random() - 0.5) * 0.015,
        (Math.random() - 0.005) * 0.005
      ),
      size: Math.random() * 0.06 + 0.03,
    }));
  }, []);

  const pointsRef = useRef<THREE.Points>(null);
  const linesRef = useRef<THREE.LineSegments>(null);

  // Position updates and mouse attraction calculations
  useFrame(() => {
    if (!pointsRef.current || !linesRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const pointsGeo = pointsRef.current.geometry;
    const linesGeo = linesRef.current.geometry;

    const posAttribute = pointsGeo.getAttribute("position");
    const lineAttribute = linesGeo.getAttribute("position");

    if (!posAttribute || !lineAttribute) return;

    const pointsArr = posAttribute.array as Float32Array;
    const linesArr = lineAttribute.array as Float32Array;

    // Convert mouse NDC to 3D space targets
    const mouseX = pointer.x * 6;
    const mouseY = pointer.y * 4;

    let lineIdx = 0;

    for (let i = 0; i < particleCount; i++) {
      const p = particles[i];
      if (!p) continue;

      // Shift particle positions
      p.pos.add(p.vel);

      // Bounce limits
      if (Math.abs(p.pos.x) > 7) p.vel.x *= -1;
      if (Math.abs(p.pos.y) > 5) p.vel.y *= -1;
      if (Math.abs(p.pos.z) > 3) p.vel.z *= -1;

      // Mouse wake attraction
      const dx = mouseX - p.pos.x;
      const dy = mouseY - p.pos.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 3.5) {
        const pull = (3.5 - dist) / 3.5;
        p.pos.x += (dx / dist) * pull * 0.024;
        p.pos.y += (dy / dist) * pull * 0.024;
      }

      // Update positions buffer
      pointsArr[i * 3] = p.pos.x;
      pointsArr[i * 3 + 1] = p.pos.y;
      pointsArr[i * 3 + 2] = p.pos.z;

      // Compute dynamic connecting lines
      for (let j = i + 1; j < particleCount; j++) {
        const p2 = particles[j];
        if (!p2) continue;
        const linkDist = p.pos.distanceTo(p2.pos);

        if (linkDist < 1.8 && lineIdx < 1200) {
          linesArr[lineIdx * 3] = p.pos.x;
          linesArr[lineIdx * 3 + 1] = p.pos.y;
          linesArr[lineIdx * 3 + 2] = p.pos.z;

          linesArr[(lineIdx + 1) * 3] = p2.pos.x;
          linesArr[(lineIdx + 1) * 3 + 1] = p2.pos.y;
          linesArr[(lineIdx + 1) * 3 + 2] = p2.pos.z;

          lineIdx += 2;
        }
      }
    }

    // Dynamic line terminations buffer offsets
    for (let k = lineIdx * 3; k < 3600; k++) {
      linesArr[k] = 0; // zero out rest
    }

    posAttribute.needsUpdate = true;
    lineAttribute.needsUpdate = true;
  });

  // Pre-allocated Float32 arrays for point positions
  const [pointsBuffer, linesBuffer] = useMemo(() => {
    const pBuf = new Float32Array(particleCount * 3);
    const lBuf = new Float32Array(1200 * 3); // Pre-alloc maximum lines segment buffer space
    return [pBuf, lBuf];
  }, []);

  return (
    <group>
      {/* ── Vector Connection Lines ────────────────────────────────────────── */}
      <lineSegments ref={linesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[linesBuffer, 3]}
            count={1200}
            array={linesBuffer}
            itemSize={3}
          />
        </bufferGeometry>
        <lineBasicMaterial
          color="#06b6d4"
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* ── 3D Particle Points ────────────────────────────────────────────── */}
      <points ref={pointsRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[pointsBuffer, 3]}
            count={particleCount}
            array={pointsBuffer}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          color="#00f5ff"
          size={0.065}
          transparent
          opacity={0.7}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}

export function ParticleBackground() {
  const [supported, setSupported] = useState<boolean | null>(null);

  useEffect(() => {
    setSupported(isWebGLAvailable());
  }, []);

  if (supported === false) {
    // Return empty fallback placeholder to render native 2D canvas instead
    return null;
  }

  return (
    <div className="absolute inset-0 w-full h-full block pointer-events-none overflow-hidden" style={{ zIndex: 0 }}>
      {supported && (
        <Canvas
          camera={{ position: [0, 0, 5], fov: 60 }}
          style={{ width: "100%", height: "100%", background: "#06090f" }}
          gl={{ antialias: true }}
        >
          <R3FParticles />
        </Canvas>
      )}

      {/* Apple Dribbble visual overlay radial gradient */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: "radial-gradient(ellipse 90% 70% at 50% 50%, rgba(10, 22, 40, 0.65) 0%, rgba(6, 9, 15, 0.95) 75%)",
          mixBlendMode: "multiply",
        }}
      />
    </div>
  );
}
