import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { I } from "@/lib/icons";

interface Agent {
  id: string;
  name: string;
  role: string;
  orbitalRadius: number;
  speed: number; // seconds per spin
  color: string;
  status: "idle" | "active" | "error" | "offline";
  description: string;
  taskCount: number;
}

const FLEET: Agent[] = [
  {
    id: "orchestrator",
    name: "Nārada Core",
    role: "Orchestration & Planning",
    orbitalRadius: 0,
    speed: 0,
    color: "var(--oracle-cyan)",
    status: "active",
    description: "Multi-agent consensus planner & router",
    taskCount: 142,
  },
  {
    id: "discovery",
    name: "Vāyu Agent",
    role: "Topology & Discovery",
    orbitalRadius: 55,
    speed: 12,
    color: "var(--oracle-green)",
    status: "active",
    description: "Scan cluster network, topology, configuration drifts",
    taskCount: 98,
  },
  {
    id: "diagnose",
    name: "Agni Agent",
    role: "Deep Diagnostics",
    orbitalRadius: 85,
    speed: 20,
    color: "var(--oracle-amber)",
    status: "idle",
    description: "Audit containers, trace anomalies, inspect Silent Errors",
    taskCount: 64,
  },
  {
    id: "remediate",
    name: "Varuṇa Agent",
    role: "Remediation & Healing",
    orbitalRadius: 115,
    speed: 28,
    color: "var(--oracle-red)",
    status: "idle",
    description: "Execute structural healing, restarts, and resource locks",
    taskCount: 37,
  },
];

export function AgentFleetView() {
  const [selectedAgent, setSelectedAgent] = useState<Agent>(FLEET[0] as Agent);
  const [vitals, setVitals] = useState({
    cpu: 18.4,
    memory: 42.1,
    activeTasks: 4,
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setVitals((v) => ({
        cpu: +(v.cpu + (Math.random() - 0.5) * 1.5).toFixed(1),
        memory: +(v.memory + (Math.random() - 0.5) * 0.2).toFixed(1),
        activeTasks: Math.floor(Math.random() * 3) + 3,
      }));
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col h-full bg-transparent p-4 text-xs select-none font-sans">
      {/* Topology Header */}
      <div className="flex items-center justify-between border-b border-[var(--oracle-border)] pb-3 mb-4">
        <div className="flex items-center gap-2">
          <I.net width={15} height={15} className="text-[var(--oracle-cyan)]" />
          <span className="text-[13px] font-bold uppercase tracking-wider text-[var(--oracle-cyan)]">
            Agent Fleet Topology
          </span>
        </div>
        <span className="text-[8px] font-bold uppercase tracking-widest bg-[var(--oracle-surface-alt)] border border-[var(--oracle-border)] text-[var(--oracle-text-dim)] rounded-full px-2.5 py-0.5">
          Orbits Active
        </span>
      </div>

      {/* Interactive Orbital Arena */}
      <div className="relative flex items-center justify-center h-[260px] bg-[var(--oracle-surface-alt)] border border-[var(--oracle-border)] rounded-2xl overflow-hidden mb-4 shadow-inner">
        {/* Orbital grid coordinates */}
        <div className="absolute inset-0 bg-[radial-gradient(rgba(124,172,248,0.04)_1px,transparent_1px)] bg-[size:16px_16px] pointer-events-none" />

        {/* Orbit Rings & spinning bodies */}
        <div className="relative w-[240px] h-[240px] flex items-center justify-center">
          {FLEET.map((agent) => {
            if (agent.orbitalRadius === 0) {
              // Central Orchestrator core
              return (
                <div
                  key={agent.id}
                  onClick={() => setSelectedAgent(agent)}
                  className="absolute z-20 cursor-pointer group"
                >
                  <motion.div
                    animate={{
                      scale: [1, 1.05, 1],
                    }}
                    transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                    className="w-12 h-12 rounded-full border-2 border-[var(--oracle-cyan)] bg-[var(--oracle-surface)] text-[var(--oracle-text)] flex items-center justify-center font-bold text-center text-[10px] shadow-lg hover:shadow-xl transition-shadow"
                  >
                    CORE
                  </motion.div>
                  <div className="absolute top-14 left-1/2 -translate-x-1/2 bg-[var(--oracle-surface)] text-[var(--oracle-text)] px-2 py-0.5 rounded text-[8px] whitespace-nowrap border border-[var(--oracle-border)] shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-30">
                    {agent.name}
                  </div>
                </div>
              );
            }

            // Orbital rings & spinner containers
            return (
              <div key={agent.id} className="absolute inset-0 pointer-events-none">
                {/* Orbit Path Ring */}
                <div
                  className="absolute rounded-full border border-dashed border-[var(--oracle-border)] pointer-events-none"
                  style={{
                    width: agent.orbitalRadius * 2,
                    height: agent.orbitalRadius * 2,
                    left: "50%",
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                  }}
                />

                {/* Spin Container */}
                <motion.div
                  className="absolute pointer-events-none"
                  style={{
                    width: agent.orbitalRadius * 2,
                    height: agent.orbitalRadius * 2,
                    left: "50%",
                    top: "50%",
                    marginLeft: -agent.orbitalRadius,
                    marginTop: -agent.orbitalRadius,
                  }}
                  animate={{ rotate: 360 }}
                  transition={{
                    duration: agent.speed,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                >
                  {/* Floating Agent Node */}
                  <div
                    onClick={() => setSelectedAgent(agent)}
                    className="absolute cursor-pointer pointer-events-auto"
                    style={{
                      left: "50%",
                      top: 0,
                      transform: "translate(-50%, -50%)",
                    }}
                  >
                    <motion.div
                      whileHover={{ scale: 1.2 }}
                      className="w-7 h-7 rounded-full border border-[var(--oracle-border)] flex items-center justify-center bg-[var(--oracle-surface)] shadow-md hover:shadow-lg transition-shadow"
                    >
                      <span className="text-[10px] font-bold" style={{ color: agent.color }}>
                        {agent.name.charAt(0)}
                      </span>
                    </motion.div>
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Agent Vitals */}
      <div className="flex-1 rounded-2xl border border-[var(--oracle-border)] bg-[var(--oracle-surface)] p-4 space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h4
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: selectedAgent.color }}
            >
              {selectedAgent.name}
            </h4>
            <p className="text-[10px] text-[var(--oracle-text-dim)] font-medium mt-0.5">
              {selectedAgent.role}
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[8px] uppercase font-bold tracking-widest ${
              selectedAgent.status === "active"
                ? "bg-[rgba(19,115,51,0.1)] text-[var(--oracle-green)]"
                : "bg-[rgba(224,96,0,0.1)] text-[var(--oracle-amber)]"
            }`}
          >
            {selectedAgent.status}
          </span>
        </div>

        <p className="text-[11px] text-[var(--oracle-text-dim)] leading-relaxed font-normal">
          {selectedAgent.description}
        </p>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--oracle-border)] text-center">
          <div className="bg-[var(--oracle-surface-alt)] rounded-xl p-2 border border-[var(--oracle-border)]">
            <div className="text-[var(--oracle-text-dim)] text-[8px] uppercase tracking-wider mb-0.5">CPU Alloc</div>
            <div className="text-[var(--oracle-cyan)] font-bold text-xs">{vitals.cpu}%</div>
          </div>
          <div className="bg-[var(--oracle-surface-alt)] rounded-xl p-2 border border-[var(--oracle-border)]">
            <div className="text-[var(--oracle-text-dim)] text-[8px] uppercase tracking-wider mb-0.5">Mem Alloc</div>
            <div className="text-[var(--oracle-amber)] font-bold text-xs">{vitals.memory}%</div>
          </div>
          <div className="bg-[var(--oracle-surface-alt)] rounded-xl p-2 border border-[var(--oracle-border)]">
            <div className="text-[var(--oracle-text-dim)] text-[8px] uppercase tracking-wider mb-0.5">Tasks Ran</div>
            <div className="text-[var(--oracle-green)] font-bold text-xs">{selectedAgent.taskCount}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
