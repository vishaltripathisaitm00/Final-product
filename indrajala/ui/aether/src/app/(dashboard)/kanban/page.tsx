"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { KanbanSquare, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { KanbanBoard } from "@/components/aether/kanban-board";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCards, useCreateCard } from "@/lib/api";
import type { CardSeverity } from "@/lib/api";

export default function KanbanPage() {
  const cards = useCards();
  const createCard = useCreateCard();
  const [open, setOpen] = React.useState(false);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kanban Board"
        description="Drag-to-move workflow board. Every card lives at exactly one swim-lane; the swarm marches them rightward."
        icon={KanbanSquare}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => cards.refetch()}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="size-3.5" />
                  <span className="ml-1.5">New card</span>
                </Button>
              </DialogTrigger>
              <NewCardDialog
                pending={createCard.isPending}
                onSubmit={async (p) => {
                  try {
                    await createCard.mutateAsync(p);
                    toast.success("Card added to Intake");
                    setOpen(false);
                  } catch {
                    toast.error("Failed to create card");
                  }
                }}
              />
            </Dialog>
          </>
        }
      />

      <div className="px-4 lg:px-6">
        <KanbanBoard />
      </div>
    </div>
  );
}

function NewCardDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (p: { title: string; description?: string; severity: CardSeverity; card_type: string }) => void;
}) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [severity, setSeverity] = React.useState<CardSeverity>("medium");
  const [cardType, setCardType] = React.useState("incident");

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Create card</DialogTitle>
        <DialogDescription>
          Lands in <strong>Intake</strong> — the swarm will triage and march it forward.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="title">Title</Label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="desc">Description</Label>
          <Textarea id="desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Severity</Label>
            <Select value={severity} onValueChange={(v) => setSeverity(v as CardSeverity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={cardType} onValueChange={setCardType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="incident">Incident</SelectItem>
                <SelectItem value="drift">Drift</SelectItem>
                <SelectItem value="optimization">Optimization</SelectItem>
                <SelectItem value="compliance">Compliance</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button
          disabled={pending || title.length < 3}
          onClick={() => onSubmit({ title, description: description || undefined, severity, card_type: cardType })}
        >
          {pending ? "Creating…" : "Create card"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
