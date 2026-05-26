import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

/**
 * PlatformSwitcher Dropdown Selector Component.
 * Allows quick selection of connected cloud/on-prem environments.
 */
export function PlatformSwitcher() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const { data: platforms = [], isLoading } = useQuery({
    queryKey: ["platforms"],
    queryFn: () => api.platforms(),
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const activePlatform = platforms[0]; // Default to first platform if none selected

  return (
    <div className="relative" ref={dropdownRef}>
      <motion.button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-pill border bg-bg-glass text-xs font-mono text-ink-muted hover:border-line-strong hover:bg-bg-glassHi transition-colors"
        style={{ borderColor: "var(--border)" }}
        whileTap={{ scale: 0.98 }}
      >
        <I.net width={14} height={14} className="text-ink" />
        <span>{isLoading ? "Loading Platforms..." : activePlatform?.name ?? "No Platforms"}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted ml-1">
          <circle cx="12" cy="12" r="1" />
          <circle cx="19" cy="12" r="1" />
          <circle cx="5" cy="12" r="1" />
        </svg>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="absolute left-0 mt-2 w-56 rounded-2xl border glass-hi shadow-2xl z-50 overflow-hidden"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="p-2 flex flex-col gap-1 max-h-60 overflow-y-auto">
              <div className="px-3 py-1.5 text-[0.65rem] uppercase tracking-widest text-ink-muted font-mono">
                Switch Environment
              </div>
              {platforms.length === 0 ? (
                <div className="px-3 py-2 text-xs text-ink-muted">No platforms configured</div>
              ) : (
                platforms.map((platform) => (
                  <button
                    key={platform.id}
                    onClick={() => {
                      setOpen(false);
                      navigate(`/platforms/${platform.id}`);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-left text-ink hover:bg-[rgba(77,196,255,0.15)] transition-colors"
                  >
                    <span>{platform.name}</span>
                    <span className="text-[0.65rem] text-ink-muted opacity-80 uppercase font-mono">
                      {platform.type}
                    </span>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
