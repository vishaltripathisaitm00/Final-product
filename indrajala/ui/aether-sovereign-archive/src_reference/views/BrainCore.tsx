import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { AIControlPanel } from "@/views/AIControlPanel";
import { AITrainingPanel } from "@/views/AITrainingPanel";
import { AIMultimodalPanel } from "@/views/AIMultimodalPanel";
import { AIOpsOperations } from "@/views/AIOpsOperations";

const tabs = [
  { path: "/ai/control", label: "AI Control" },
  { path: "/ai/training", label: "Training & Knowledge" },
  { path: "/ai/ops", label: "AIOps Ops" },
  { path: "/ai/multimodal", label: "Multimodal" },
] as const;

export function BrainCore() {
  return (
    <div className="flex flex-col gap-4">
      <nav className="tabs self-start" aria-label="BrainCore sections">
        {tabs.map((tab) => (
          <NavLink key={tab.path} to={tab.path} className={({ isActive }) => `tab ${isActive ? "bg-bg-glassHi text-ink-hi" : ""}`}>
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route path="/" element={<Navigate to="/ai/control" replace />} />
        <Route path="/control" element={<AIControlPanel />} />
        <Route path="/training" element={<AITrainingPanel />} />
        <Route path="/ops" element={<AIOpsOperations />} />
        <Route path="/multimodal" element={<AIMultimodalPanel />} />
      </Routes>
    </div>
  );
}
