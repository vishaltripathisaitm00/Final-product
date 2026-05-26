import React, { useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
}

export function GlassCard({ children, className = "" }: GlassCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  // Mouse tilt parameters driven by Framer Motion springs
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springX = useSpring(mouseX, { stiffness: 90, damping: 25 });
  const springY = useSpring(mouseY, { stiffness: 90, damping: 25 });

  // Transform coordinates into degrees of rotation
  const rotateX = useTransform(springY, [-200, 200], [6, -6]);
  const rotateY = useTransform(springX, [-200, 200], [-6, 6]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!cardRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = cardRef.current.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    
    // Normalized coordinates from card center point [-width/2, width/2]
    const relativeX = e.clientX - rect.left - width / 2;
    const relativeY = e.clientY - rect.top - height / 2;

    mouseX.set(relativeX);
    mouseY.set(relativeY);
  };

  const handleMouseEnter = () => setHovered(true);

  const handleMouseLeave = () => {
    setHovered(false);
    // Reset spring rotations back to center
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <motion.div
      ref={cardRef}
      className={`auth-glass-card relative overflow-hidden transition-all duration-300 ${className}`}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        rotateX,
        rotateY,
        transformStyle: "preserve-3d",
        background: "var(--glass-bg)",
        backdropFilter: "var(--glass-blur)",
        WebkitBackdropFilter: "var(--glass-blur)",
        border: "1px solid var(--glass-border)",
        borderRadius: "var(--sov-radius-modal, 4px)", // Hyper-angular
        boxShadow: hovered
          ? "var(--glass-shadow), var(--glass-shadow-glow)"
          : "var(--glass-shadow)",
      }}
    >
      {/*spec §2.2 Liquid highlight sheen styling overlay */}
      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-500"
        style={{
          background: "var(--glass-highlight)",
          opacity: hovered ? 1 : 0.6,
        }}
      />

      {/* Internal spec inset box shadow glow */}
      <div
        className="absolute inset-0 pointer-events-none rounded-inherit"
        style={{
          boxShadow: "var(--glass-inner-glow)",
        }}
      />

      {/* Main card content with 3D depth */}
      <div style={{ transform: "translateZ(20px)" }} className="relative z-10 w-full">
        {children}
      </div>

      <style>{`
        .auth-glass-card {
          width: 420px;
          max-width: 90vw;
          padding: 48px 40px;
        }
        @media (max-width: 768px) {
          .auth-glass-card {
            padding: 32px 24px;
          }
        }
      `}</style>
    </motion.div>
  );
}
