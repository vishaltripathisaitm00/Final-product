// AETHER v4 — HoverTip (enterprise-grade)
//
// Cursor-anchored tooltip with sectioned content + legend pills.
// Designed to feel like Datadog/Grafana hover popovers: anchored to the
// cursor (not floating in some random corner), structured into named
// sections so the operator can scan it like a report, and portal-
// rendered so it never gets clipped.
//
// Public shape supports BOTH legacy flat rows AND new sections:
//   • Legacy:   <HoverTip title rows={[[k, v], ...]} hint=... />
//   • Sections: <HoverTip title sections={[{ title, rows }, ...]} ...
//   • Legend:   <HoverTip legend={[{ color, label, value, unit? }, ...]}
//
// Anchoring: by default the tooltip clings to the cursor's position
// when first shown, then stays put until the cursor leaves. Pass
// `anchor="element"` to revert to the element-center heuristic.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { springs } from "@/lib/springs";

export interface TipLegendItem {
  color: string;
  label: string;
  value: string;
  unit?: string;
}

export interface TipSection {
  title?: string;
  rows: Array<[string, string]>;
}

interface Props {
  title: string;
  /** Legacy flat key/value rows — auto-wrapped into a single section. */
  rows?: Array<[string, string]>;
  /** Preferred sectioned format (Datadog-style "Now / Window / Source"). */
  sections?: TipSection[];
  /** Color-coded series readout pinned at the top. */
  legend?: TipLegendItem[];
  /** Footer hint or call-to-action sentence. */
  hint?: string;
  /** Anchor strategy. `"cursor"` (default) pins to the mouse position;
   *  `"element"` falls back to the trigger's bounding box centre. */
  anchor?: "cursor" | "element";
  /** Source tag (e.g. "/metrics · 5s pulse"). Rendered in the foot. */
  source?: string;
  children: React.ReactNode;
  /** Show delay (ms). Default 180 — quick enough to feel responsive. */
  delay?: number;
}

interface Pos {
  x: number;
  y: number;
  placement: "top" | "bottom" | "left" | "right";
}

const OFFSET = 14;
const TIP_W = 300;
const TIP_H_FALLBACK = 160;

export function HoverTip({
  title, rows, sections, legend, hint, anchor = "cursor", source, children, delay = 180,
}: Props) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cursorPos = useRef<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);

  // Normalise content: prefer `sections`, otherwise wrap `rows` in one.
  const allSections: TipSection[] = useMemo(() => {
    if (sections && sections.length > 0) return sections;
    if (rows && rows.length > 0)         return [{ rows }];
    return [];
  }, [sections, rows]);

  const compute = (): Pos | null => {
    const el = triggerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const tipH = tipRef.current?.offsetHeight ?? TIP_H_FALLBACK;
    const tipW = tipRef.current?.offsetWidth  ?? TIP_W;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Anchor pivot point
    const pivot = anchor === "cursor" && cursorPos.current
      ? cursorPos.current
      : { x: r.left + r.width / 2, y: r.top + r.height / 2 };

    // Prefer top of cursor; flip to bottom if not enough room above.
    let placement: Pos["placement"] = "top";
    if (pivot.y - OFFSET - tipH < 8) placement = "bottom";
    // If both top/bottom hit edges horizontally, slide left or right.
    if (placement === "top" && pivot.x + tipW / 2 > vw - 8 && pivot.x - tipW > 8) placement = "left";
    if (placement === "bottom" && pivot.y + OFFSET + tipH > vh - 8 && pivot.x + tipW + 8 < vw) placement = "right";

    let x = pivot.x - tipW / 2;
    let y = pivot.y - OFFSET - tipH;
    if (placement === "bottom") y = pivot.y + OFFSET;
    if (placement === "left")   { x = pivot.x - OFFSET - tipW; y = pivot.y - tipH / 2; }
    if (placement === "right")  { x = pivot.x + OFFSET;        y = pivot.y - tipH / 2; }

    // Clamp to viewport with 8px padding.
    x = Math.max(8, Math.min(x, vw - tipW - 8));
    y = Math.max(8, Math.min(y, vh - tipH - 8));
    return { x, y, placement };
  };

  const handleMouseEnter = (e: React.MouseEvent) => {
    cursorPos.current = { x: e.clientX, y: e.clientY };
    if (showTimer.current) clearTimeout(showTimer.current);
    showTimer.current = setTimeout(() => {
      setPos(compute());
      setOpen(true);
    }, delay);
  };
  const handleMouseMove = (e: React.MouseEvent) => {
    // Track cursor while CLOSED so the show-position is fresh; once
    // open, keep the tip stationary so it's actually readable.
    if (!open) cursorPos.current = { x: e.clientX, y: e.clientY };
  };
  const handleMouseLeave = () => {
    if (showTimer.current) clearTimeout(showTimer.current);
    showTimer.current = null;
    cursorPos.current = null;
    setOpen(false);
  };
  const handleFocus = () => {
    if (showTimer.current) clearTimeout(showTimer.current);
    showTimer.current = setTimeout(() => {
      setPos(compute());
      setOpen(true);
    }, delay);
  };

  useEffect(() => {
    if (!open) return;
    const onScroll = () => setPos(compute());
    const onResize = () => setPos(compute());
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    const id = requestAnimationFrame(() => setPos(compute()));
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(id);
    };
  }, [open]);

  const portal = useMemo(() => (typeof document !== "undefined" ? document.body : null), []);

  return (
    <>
      <div
        ref={triggerRef}
        className="hover-tip-trigger"
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleMouseLeave}
      >
        {children}
      </div>
      {portal && createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div
              ref={tipRef}
              role="tooltip"
              className="hover-tip"
              data-placement={pos.placement}
              style={{ left: pos.x, top: pos.y, width: TIP_W }}
              initial={{
                opacity: 0,
                scale: 0.94,
                y: pos.placement === "top"    ?  6 : pos.placement === "bottom" ? -6 : 0,
                x: pos.placement === "left"   ?  6 : pos.placement === "right"  ? -6 : 0,
              }}
              animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={springs.snappy}
            >
              {/* Title bar */}
              <div className="hover-tip-title">{title}</div>

              {/* Optional series legend (color pill + label + value) */}
              {legend && legend.length > 0 && (
                <ul className="hover-tip-legend">
                  {legend.map((l) => (
                    <li key={l.label} className="hover-tip-legend-item">
                      <span className="hover-tip-legend-dot" style={{ background: l.color, boxShadow: `0 0 6px ${l.color}` }} />
                      <span className="hover-tip-legend-label">{l.label}</span>
                      <span className="hover-tip-legend-value">
                        {l.value}{l.unit ? <span className="hover-tip-legend-unit"> {l.unit}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Sectioned key/value rows */}
              {allSections.map((sec, si) => (
                <div key={si} className="hover-tip-section">
                  {sec.title && <div className="hover-tip-section-title">{sec.title}</div>}
                  <dl className="hover-tip-rows">
                    {sec.rows.map(([k, v]) => (
                      <div key={k} className="hover-tip-row">
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}

              {/* Footer */}
              {(hint || source) && (
                <div className="hover-tip-foot">
                  {hint && <div className="hover-tip-hint">{hint}</div>}
                  {source && <div className="hover-tip-source">{source}</div>}
                </div>
              )}

              <div className={`hover-tip-arrow hover-tip-arrow-${pos.placement}`} aria-hidden />
            </motion.div>
          )}
        </AnimatePresence>,
        portal,
      )}
    </>
  );
}
