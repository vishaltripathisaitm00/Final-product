import { useState } from "react";
import { AIControlPanel } from "@/views/AIControlPanel";
import { AITrainingPanel } from "@/views/AITrainingPanel";
import { AIMultimodalPanel } from "@/views/AIMultimodalPanel";
import { AIOpsOperations } from "@/views/AIOpsOperations";
import { cn } from "@/components/ui";

// State-driven tabs — no nested <Routes>. BrainCore is itself the "Local AI"
// tab of the Intelligence Space, so a third level of routing was both fragile
// and unnecessary; local state makes panel switching bulletproof.
const tabs = [
  { key: "control", label: "AI Control", render: () => <AIControlPanel /> },
  { key: "training", label: "Training & Knowledge", render: () => <AITrainingPanel /> },
  { key: "ops", label: "AIOps Ops", render: () => <AIOpsOperations /> },
  { key: "multimodal", label: "Multimodal", render: () => <AIMultimodalPanel /> },
] as const;

export function BrainCore() {
  const [active, setActive] = useState<string>("control");
  const current = tabs.find((t) => t.key === active) ?? tabs[0]!;

  return (
    <div className="flex flex-col gap-4">
      <nav
        className="flex flex-wrap items-center gap-1 self-start rounded-2xl border border-line bg-bg-raised/60 p-1 backdrop-blur-xl"
        aria-label="BrainCore sections"
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActive(tab.key)}
            aria-current={active === tab.key ? "page" : undefined}
            className={cn(
              "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro",
              active === tab.key
                ? "bg-accent-sky/15 text-accent-sky"
                : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi",
            )}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      {current.render()}
    </div>
  );
}
