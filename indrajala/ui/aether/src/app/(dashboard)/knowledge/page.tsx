"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { BookOpen, Plus, FileText, GitBranch, Upload } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  useAddKnowledgeSource,
  useUploadDocument,
} from "@/lib/api";
import type { KnowledgeSourceType } from "@/lib/api";

export default function KnowledgePage() {
  const addSource = useAddKnowledgeSource();
  const upload = useUploadDocument();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge"
        description="Runbooks, manifests, code, docs — the institutional memory that powers every fix."
        icon={BookOpen}
      />

      <div className="px-4 lg:px-6 grid gap-4 lg:grid-cols-2">
        {/* Add source */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <GitBranch className="size-4" /> Knowledge Sources
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Connect git repos, URLs, or knowledge bases that the swarm should ingest.
            </p>
          </CardHeader>
          <CardContent>
            <AddSourceDialog
              onSubmit={async (payload) => {
                try {
                  await addSource.mutateAsync(payload);
                  toast.success("Source registered");
                } catch {
                  toast.error("Failed to add source");
                }
              }}
              pending={addSource.isPending}
            />
          </CardContent>
        </Card>

        {/* Upload document */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Upload className="size-4" /> Upload Document
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Paste in a runbook, postmortem, or note. It will be chunked and indexed.
            </p>
          </CardHeader>
          <CardContent>
            <UploadDocumentForm
              onSubmit={async (payload) => {
                try {
                  await upload.mutateAsync(payload);
                  toast.success("Document uploaded");
                } catch {
                  toast.error("Failed to upload");
                }
              }}
              pending={upload.isPending}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AddSourceDialog({
  onSubmit,
  pending,
}: {
  onSubmit: (payload: { name: string; source_type: KnowledgeSourceType; url?: string }) => void;
  pending: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<KnowledgeSourceType>("git");
  const [url, setUrl] = React.useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-3.5" />
          <span className="ml-1.5">Add source</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add knowledge source</DialogTitle>
          <DialogDescription>
            Register a new source the swarm can ingest from.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ops-runbooks" />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as KnowledgeSourceType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="git">Git Repository</SelectItem>
                <SelectItem value="url">URL / Webpage</SelectItem>
                <SelectItem value="confluence">Confluence</SelectItem>
                <SelectItem value="notion">Notion</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {type !== "manual" && (
            <div className="space-y-1.5">
              <Label>URL</Label>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/org/runbooks" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            onClick={() => {
              onSubmit({ name, source_type: type, url: url || undefined });
              setOpen(false);
            }}
            disabled={pending || name.length < 3}
          >
            {pending ? "Adding…" : "Register source"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UploadDocumentForm({
  onSubmit,
  pending,
}: {
  onSubmit: (payload: { title: string; content?: string }) => void;
  pending: boolean;
}) {
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>Title</Label>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Postmortem: prod-cluster outage 2026-05-27"
        />
      </div>
      <div className="space-y-1.5">
        <Label>Content (markdown)</Label>
        <Textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={6}
          className="font-mono text-xs"
          placeholder="# Summary&#10;&#10;What happened, when, root cause, resolution…"
        />
      </div>
      <Button
        onClick={() => onSubmit({ title, content: content || undefined })}
        disabled={pending || title.length < 3}
      >
        <FileText className="size-3.5" />
        <span className="ml-1.5">{pending ? "Uploading…" : "Upload"}</span>
      </Button>
    </div>
  );
}
