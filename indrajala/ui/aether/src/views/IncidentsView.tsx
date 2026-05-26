import { useState } from "react";
import { Incidents as IncidentsList } from "@/views/DomainWorkspace";
import { IncidentKanban } from "@/components/incidents/IncidentKanban";
import { IncidentTimeline } from "@/components/incidents/IncidentTimeline";
import { StatusPage } from "@/components/incidents/StatusPage";
import { cn } from "@/components/ui";

/**
 * IncidentsView integrates multiple Incident Management tools in a tabbed panel.
 * Switched tabs: Incident list, Kanban board, Timeline logs, and Status page.
 */
export function IncidentsView() {
  const [tab, setTab] = useState<"list" | "kanban" | "timeline" | "status">("list");

  return (
    <div className="flex flex-col gap-4">
      <nav
        className="flex flex-wrap items-center gap-1 self-start rounded-2xl border border-line bg-bg-raised/60 p-1 backdrop-blur-xl animate-view-in"
        aria-label="Incident views"
      >
        <button
          type="button"
          onClick={() => setTab("list")}
          aria-current={tab === "list" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "list"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Incident List
        </button>
        <button
          type="button"
          onClick={() => setTab("kanban")}
          aria-current={tab === "kanban" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "kanban"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Kanban Board
        </button>
        <button
          type="button"
          onClick={() => setTab("timeline")}
          aria-current={tab === "timeline" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "timeline"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Timeline Logs
        </button>
        <button
          type="button"
          onClick={() => setTab("status")}
          aria-current={tab === "status" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "status"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Status Page
        </button>
      </nav>

      <div className="mt-2">
        {tab === "list" && <IncidentsList />}
        {tab === "kanban" && <IncidentKanban />}
        {tab === "timeline" && <IncidentTimeline incidentId="global" />}
        {tab === "status" && <StatusPage />}
      </div>
    </div>
  );
}
