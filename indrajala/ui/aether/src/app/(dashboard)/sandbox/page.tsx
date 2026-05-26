"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Beaker, Play, Terminal, Cpu, Zap } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCreateSandboxSession,
  useCreateSandboxJob,
  useSandboxJob,
} from "@/lib/api";

export default function SandboxPage() {
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [command, setCommand] = React.useState("kubectl get pods -A");

  const createSession = useCreateSandboxSession();
  const createJob = useCreateSandboxJob();
  const job = useSandboxJob(jobId ?? undefined);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sandbox"
        description="Ephemeral, gVisor-isolated environments. Test before you touch production."
        icon={Beaker}
      />

      <div className="px-4 lg:px-6 grid gap-4 lg:grid-cols-2">
        {/* Session creator */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Cpu className="size-4" />
              Ephemeral Session
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {sessionId ? (
              <div className="rounded-lg border bg-success/5 border-success/30 p-3">
                <p className="text-[10px] uppercase tracking-wider font-mono text-success">
                  Session active
                </p>
                <p className="mt-1 font-mono text-xs break-all">{sessionId}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Spawn an isolated Kubernetes-job sandbox to run commands safely.
              </p>
            )}
            <Button
              onClick={async () => {
                try {
                  const res = await createSession.mutateAsync(undefined);
                  setSessionId(res.session_id);
                  toast.success("Sandbox session created");
                } catch {
                  toast.error("Failed to create session");
                }
              }}
              disabled={createSession.isPending}
              variant={sessionId ? "outline" : "default"}
              size="sm"
            >
              <Zap className="size-3.5" />
              <span className="ml-1.5">
                {createSession.isPending
                  ? "Spawning…"
                  : sessionId
                  ? "Spawn new session"
                  : "Spawn session"}
              </span>
            </Button>
          </CardContent>
        </Card>

        {/* Job runner */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Terminal className="size-4" />
              Execute Job
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Command</Label>
              <Input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="kubectl get pods -A"
                className="font-mono text-xs"
              />
            </div>
            <Button
              size="sm"
              disabled={!sessionId || createJob.isPending || !command.trim()}
              onClick={async () => {
                if (!sessionId) return;
                try {
                  const res = await createJob.mutateAsync({
                    sessionId,
                    command: command.trim(),
                  });
                  if (res && typeof res === "object" && "job_id" in res) {
                    setJobId((res as { job_id: string }).job_id);
                    toast.success("Job queued");
                  }
                } catch {
                  toast.error("Failed to queue job");
                }
              }}
            >
              <Play className="size-3.5" />
              <span className="ml-1.5">Run</span>
            </Button>
            {!sessionId && (
              <p className="text-[11px] text-muted-foreground">
                Spawn a session first.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Job status */}
        {jobId && (
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Terminal className="size-4" /> Job Output
                </span>
                {job.data && (
                  <Badge
                    variant="outline"
                    className="font-mono"
                    style={{
                      borderColor:
                        job.data.status === "completed"
                          ? "var(--success)"
                          : job.data.status === "running"
                          ? "var(--info)"
                          : job.data.status === "failed"
                          ? "var(--destructive)"
                          : "var(--border)",
                      color:
                        job.data.status === "completed"
                          ? "var(--success)"
                          : job.data.status === "running"
                          ? "var(--info)"
                          : job.data.status === "failed"
                          ? "var(--destructive)"
                          : undefined,
                    }}
                  >
                    {job.data.status}
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {job.isLoading ? (
                <Skeleton className="h-32" />
              ) : job.data ? (
                <div className="space-y-2 font-mono text-xs">
                  <div>
                    <span className="text-muted-foreground">job_id: </span>
                    {job.data.job_id}
                  </div>
                  <div>
                    <span className="text-muted-foreground">command: </span>
                    {job.data.command}
                  </div>
                  {job.data.exit_code !== null && (
                    <div>
                      <span className="text-muted-foreground">exit_code: </span>
                      <span
                        className={
                          job.data.exit_code === 0
                            ? "text-success"
                            : "text-destructive"
                        }
                      >
                        {job.data.exit_code}
                      </span>
                    </div>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
