
interface TimelineEvent {
  id: string;
  timestamp: string;
  status: string;
  message: string;
  actor: string;
}

interface IncidentTimelineProps {
  incidentId: string;
  events?: TimelineEvent[];
}

/**
 * IncidentTimeline displays step-by-step resolution steps taken by operators or Narada healing agent.
 */
export function IncidentTimeline({ incidentId: _incidentId, events = [] }: IncidentTimelineProps) {
  const data = events.length > 0 ? events : [
    {
      id: "ev1",
      timestamp: "18:42:01",
      status: "Healed",
      message: "Narada autonomous scheduler successfully redeployed replica pod sets.",
      actor: "Narada Engine",
    },
    {
      id: "ev2",
      timestamp: "18:41:24",
      status: "Investigating",
      message: "Operator triggered memory profiling on database node-03.",
      actor: "Operator",
    },
    {
      id: "ev3",
      timestamp: "18:35:10",
      status: "Identified",
      message: "Out of Memory warning detected on database container replication.",
      actor: "System Monitor",
    },
  ];

  return (
    <div className="panel panel-fx panel-fx-particles flex flex-col p-4 bg-bg-glass border rounded-2xl">
      <div className="panel-kicker">INCIDENT RESOLUTION PATH</div>
      <h3 className="text-sm font-semibold text-ink-hi mb-4">Event Stream Logs</h3>

      <div className="flex flex-col gap-4">
        {data.map((event, idx) => (
          <div key={event.id} className="relative flex gap-3 text-xs">
            {idx !== data.length - 1 && (
              <div className="absolute left-[7px] top-[18px] bottom-[-22px] w-[2px] bg-border" style={{ opacity: 0.3 }} />
            )}

            <span className="w-3.5 h-3.5 rounded-full border-2 bg-black border-accent-sky flex-shrink-0 z-10" />

            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink-hi uppercase tracking-wider text-[10px]">
                  {event.status}
                </span>
                <span className="text-[10px] font-mono text-ink-muted">{event.timestamp}</span>
              </div>
              <p className="mt-1 text-ink-muted leading-relaxed">{event.message}</p>
              <div className="mt-1 text-[9px] font-mono text-ink-muted">
                Actor: <span className="text-ink-hi">{event.actor}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
