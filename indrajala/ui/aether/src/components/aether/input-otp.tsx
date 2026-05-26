"use client";

/* Tiny OTP input — accepts 6 digits via individual slots,
   with auto-advance, paste support, and arrow-key navigation. */

import * as React from "react";
import { cn } from "@/lib/utils";

interface InputOTPProps {
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
  children: React.ReactNode;
}

interface OTPContextValue {
  value: string;
  setValue: (v: string) => void;
  maxLength: number;
  inputRefs: React.MutableRefObject<(HTMLInputElement | null)[]>;
}

const OTPContext = React.createContext<OTPContextValue | null>(null);

export function InputOTP({ value, onChange, maxLength = 6, children }: InputOTPProps) {
  const inputRefs = React.useRef<(HTMLInputElement | null)[]>([]);

  return (
    <OTPContext.Provider
      value={{ value, setValue: onChange, maxLength, inputRefs }}
    >
      {children}
    </OTPContext.Provider>
  );
}

export function InputOTPGroup({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex items-center gap-1.5", className)}>{children}</div>;
}

export function InputOTPSlot({ index, className }: { index: number; className?: string }) {
  const ctx = React.useContext(OTPContext);
  if (!ctx) throw new Error("InputOTPSlot must be used inside InputOTP");

  const char = ctx.value[index] ?? "";
  const isActive = ctx.value.length === index;

  return (
    <input
      ref={(el) => {
        ctx.inputRefs.current[index] = el;
      }}
      type="text"
      inputMode="numeric"
      pattern="[0-9]"
      maxLength={1}
      value={char}
      onPaste={(e) => {
        const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, ctx.maxLength);
        if (pasted) {
          e.preventDefault();
          ctx.setValue(pasted);
          const focusIdx = Math.min(pasted.length, ctx.maxLength - 1);
          ctx.inputRefs.current[focusIdx]?.focus();
        }
      }}
      onChange={(e) => {
        const v = e.target.value.replace(/\D/g, "").slice(-1);
        if (!v) return;
        const next = (ctx.value.padEnd(index, " ").slice(0, index) + v).trim();
        ctx.setValue(next);
        if (index < ctx.maxLength - 1) {
          ctx.inputRefs.current[index + 1]?.focus();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Backspace") {
          if (char) {
            // Clear current
            const next = ctx.value.slice(0, index) + ctx.value.slice(index + 1);
            ctx.setValue(next);
          } else if (index > 0) {
            ctx.inputRefs.current[index - 1]?.focus();
            const next = ctx.value.slice(0, index - 1);
            ctx.setValue(next);
          }
        } else if (e.key === "ArrowLeft" && index > 0) {
          ctx.inputRefs.current[index - 1]?.focus();
        } else if (e.key === "ArrowRight" && index < ctx.maxLength - 1) {
          ctx.inputRefs.current[index + 1]?.focus();
        }
      }}
      className={cn(
        "size-11 rounded-lg border bg-background text-center text-lg font-semibold tabular-nums tracking-wider transition-all",
        "focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background focus:border-primary",
        isActive && "border-primary ring-2 ring-primary/30",
        className
      )}
      aria-label={`Digit ${index + 1}`}
    />
  );
}
