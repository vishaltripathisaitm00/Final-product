"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";

interface LogoProps {
  size?: number;
  className?: string;
  showText?: boolean;
}

export function Logo({ size = 28, className, showText = false }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Image
        src="/indra-logo.png"
        alt="INDRAJĀLA"
        width={size}
        height={size}
        priority
        className="object-contain drop-shadow-[0_0_12px_color-mix(in_oklch,var(--primary)_35%,transparent)]"
      />
      {showText && (
        <span className="font-semibold tracking-[0.18em] text-sm optical">
          INDRAJ<span className="font-normal">Ā</span>LA
        </span>
      )}
    </span>
  );
}
