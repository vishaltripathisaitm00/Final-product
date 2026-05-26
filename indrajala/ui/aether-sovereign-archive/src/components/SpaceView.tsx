// AETHER — generic Space shell.
//
// Renders a Space's sub-tab bar (a token-driven segmented control) and routes
// each tab to a working view. A single-tab Space (Overview) renders without
// the tab strip.

import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { cn } from "@/components/ui";
import type { SpaceDef } from "@/lib/spaces";

export function SpaceView({ space }: { space: SpaceDef }) {
  const first = space.tabs[0]!;
  const multiTab = space.tabs.length > 1;

  return (
    <div className="flex flex-col gap-5">
      {multiTab && (
        <nav
          className="flex flex-wrap items-center gap-1 self-start rounded-2xl border border-line bg-bg-raised/60 p-1 backdrop-blur-xl"
          aria-label={`${space.label} sections`}
        >
          {space.tabs.map((tab) => (
            <NavLink
              key={tab.key}
              to={`${space.path}/${tab.key}`}
              className={({ isActive }) =>
                cn(
                  "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro",
                  isActive
                    ? "bg-accent-sky/15 text-accent-sky"
                    : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi",
                )
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
      )}
      <Routes>
        <Route index element={<Navigate to={first.key} replace />} />
        {space.tabs.map((tab) => (
          <Route
            key={tab.key}
            path={tab.splat ? `${tab.key}/*` : tab.key}
            element={tab.element}
          />
        ))}
        <Route path="*" element={<Navigate to={first.key} replace />} />
      </Routes>
    </div>
  );
}
