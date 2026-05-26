"use client";

/* INDRAJALA KANBAN — backend-coupled drag-drop board over /cards.
   Drop a card on a new column → PATCH /cards/:id with new status. */

import * as React from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { GripVertical } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { useCards, useUpdateCard } from "@/lib/api";
import type { Card as CardT, CardStatus } from "@/lib/api";

const COLUMNS: { id: CardStatus; label: string; accent: string }[] = [
  { id: "intake",            label: "Intake",         accent: "var(--muted-foreground)" },
  { id: "triage",            label: "Triage",         accent: "var(--info)" },
  { id: "investigating",     label: "Investigating",  accent: "var(--info)" },
  { id: "fix_design",        label: "Fix Design",     accent: "var(--primary)" },
  { id: "sandbox_validation",label: "Sandbox",        accent: "var(--warning)" },
  { id: "awaiting_approval", label: "Awaiting Approval", accent: "var(--warning)" },
  { id: "rollout",           label: "Rollout",        accent: "var(--primary)" },
  { id: "closed",            label: "Closed",         accent: "var(--success)" },
];

export function KanbanBoard() {
  const cards = useCards();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );
  const [activeId, setActiveId] = React.useState<string | null>(null);

  // Optimistic local state to feel instant before backend confirms
  const [localCards, setLocalCards] = React.useState<CardT[]>([]);
  React.useEffect(() => {
    if (cards.data?.cards) setLocalCards(cards.data.cards);
  }, [cards.data]);

  // Wrap all moves through a single updater hook
  const updateCardMutation = useUpdateCard("");

  const grouped = React.useMemo(() => {
    const map: Record<string, CardT[]> = {};
    for (const col of COLUMNS) map[col.id] = [];
    for (const c of localCards) {
      (map[c.status] ?? (map[c.status] = [])).push(c);
    }
    return map;
  }, [localCards]);

  const findContainer = (id: string): CardStatus | null => {
    if (COLUMNS.some((c) => c.id === id)) return id as CardStatus;
    const card = localCards.find((c) => c.id === id);
    return (card?.status as CardStatus) ?? null;
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));

  const onDragEnd = async (e: DragEndEvent) => {
    setActiveId(null);
    const activeId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    if (!overId) return;
    const fromCol = findContainer(activeId);
    const toCol = findContainer(overId);
    if (!fromCol || !toCol) return;

    if (fromCol === toCol) {
      // Reorder within column
      const colItems = grouped[fromCol];
      const from = colItems.findIndex((c) => c.id === activeId);
      const to = colItems.findIndex((c) => c.id === overId);
      if (from < 0 || to < 0 || from === to) return;
      const reordered = arrayMove(colItems, from, to);
      // Rebuild
      const others = localCards.filter((c) => c.status !== fromCol);
      setLocalCards([...others, ...reordered]);
      return;
    }

    // Optimistic move across columns
    const moved = localCards.map((c) =>
      c.id === activeId ? { ...c, status: toCol } : c
    );
    setLocalCards(moved);

    try {
      // Custom mutation since hook is bound to "" id
      const { api } = await import("@/lib/api");
      await api.updateCard(activeId, { status: toCol });
      toast.success(`Moved to ${COLUMNS.find((c) => c.id === toCol)?.label}`);
      cards.refetch();
    } catch {
      toast.error("Failed to move — reverting");
      setLocalCards(cards.data?.cards ?? []);
    }
  };

  const activeCard = activeId ? localCards.find((c) => c.id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-3 min-w-min">
          {COLUMNS.map((col) => (
            <Column
              key={col.id}
              column={col}
              cards={grouped[col.id] ?? []}
              loading={cards.isLoading}
            />
          ))}
        </div>
      </div>

      <DragOverlay>
        {activeCard ? (
          <div className="opacity-90 rotate-1">
            <KanbanCard card={activeCard} dragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  column,
  cards,
  loading,
}: {
  column: typeof COLUMNS[number];
  cards: CardT[];
  loading: boolean;
}) {
  const { setNodeRef, isOver } = useSortable({
    id: column.id,
    data: { type: "column" },
  });

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col gap-2 w-72 shrink-0 rounded-2xl p-3 z-1 ${
        isOver ? "ring-2 ring-primary/40" : ""
      }`}
      style={{
        background: "color-mix(in oklch, var(--muted) 36%, transparent)",
      }}
    >
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span
            className="size-1.5 rounded-full"
            style={{ background: column.accent }}
          />
          <p className="text-[11px] uppercase tracking-[0.18em] font-semibold text-foreground/85">
            {column.label}
          </p>
        </div>
        <Badge variant="secondary" className="font-mono h-5 px-1.5 text-[10px]">
          {cards.length}
        </Badge>
      </div>

      <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2 min-h-[80px]">
          {loading ? (
            <div className="h-20 shimmer rounded-lg" />
          ) : (
            cards.map((c) => <SortableCard key={c.id} card={c} />)
          )}
        </div>
      </SortableContext>
    </div>
  );
}

function SortableCard({ card }: { card: CardT }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <KanbanCard card={card} />
    </div>
  );
}

function KanbanCard({ card, dragging }: { card: CardT; dragging?: boolean }) {
  const sevColor =
    card.severity === "critical" ? "var(--destructive)" :
    card.severity === "high"     ? "var(--warning)" :
    card.severity === "medium"   ? "var(--info)" :
                                   "var(--muted-foreground)";

  return (
    <motion.div
      layout
      whileHover={dragging ? undefined : { y: -1 }}
      className="relative rounded-xl z-2 p-3 cursor-grab active:cursor-grabbing"
    >
      <div
        className="absolute top-0 left-0 bottom-0 w-0.5 rounded-l-xl"
        style={{ background: sevColor }}
      />
      <div className="flex items-start justify-between gap-2">
        <Badge
          variant="outline"
          className="text-[9px] font-mono uppercase h-4 px-1.5"
          style={{ borderColor: sevColor, color: sevColor }}
        >
          {card.severity}
        </Badge>
        <GripVertical className="size-3 text-muted-foreground/40 shrink-0" />
      </div>
      <Link
        href={`/cards/${card.id}`}
        onClick={(e) => e.stopPropagation()}
        className="block text-[13px] font-medium leading-snug mt-1.5 line-clamp-2 hover:text-primary transition-colors"
      >
        {card.title}
      </Link>
      {card.affected_service && (
        <p className="text-[10px] text-muted-foreground/80 mt-1 font-mono truncate">
          {card.affected_service}
        </p>
      )}
      <div className="flex items-center justify-between mt-2">
        <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-mono">
          risk · {card.risk_score}
        </span>
        <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-mono">
          {card.card_type}
        </span>
      </div>
    </motion.div>
  );
}
