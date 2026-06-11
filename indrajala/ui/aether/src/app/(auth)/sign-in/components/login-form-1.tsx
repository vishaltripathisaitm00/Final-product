"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Sparkles, ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function LoginForm1({ className, ...props }: React.ComponentProps<"div">) {
  const router = useRouter();
  const [username, setUsername] = React.useState("admin@indrajala.dev");
  const [password, setPassword] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [ssoConfig, setSsoConfig] = React.useState<{ enabled: boolean; label: string | null } | null>(null);

  React.useEffect(() => {
    fetch("/api/v1/auth/sso/config")
      .then((r) => r.json())
      .then((d) => setSsoConfig(d as { enabled: boolean; label: string | null }))
      .catch(() => {});
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || password.length < 4) {
      toast.error("Username and password required");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Record<string, unknown>;
        toast.error(String(body.message ?? body.error ?? "Invalid credentials"));
        return;
      }
      const data = await res.json() as { token?: string };
      if (data.token && typeof window !== "undefined") {
        window.localStorage.setItem("aether.token", data.token);
      }
      toast.success("Welcome back");
      router.push("/dashboard");
    } catch {
      toast.error("Could not reach the server — is the BFF running?");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <Card className="glass border-border/40">
          <CardHeader className="text-center pb-6">
            <div className="mx-auto size-14 rounded-2xl bg-gradient-to-br from-primary to-info flex items-center justify-center shadow-lg shadow-primary/20 mb-3">
              <Sparkles className="size-6 text-primary-foreground" />
            </div>
            <CardTitle className="text-2xl tracking-tight">Welcome back</CardTitle>
            <CardDescription>Enter the command center</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="superadmin"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <a href="/forgot-password" className="text-xs text-muted-foreground hover:text-primary transition-colors">
                    Forgot?
                  </a>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? "Authenticating…" : (
                  <>
                    Enter INDRAJĀLA
                    <ArrowRight className="size-3.5 ml-1.5" />
                  </>
                )}
              </Button>
              <Button type="button" variant="outline" className="w-full">
                <KeyRound className="size-3.5 mr-1.5" />
                Hardware key
              </Button>
              {ssoConfig?.enabled && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full border-primary/30 hover:bg-primary/5"
                  onClick={() => { window.location.href = "/api/v1/auth/sso/redirect"; }}
                >
                  <ShieldCheck className="size-3.5 mr-1.5 text-primary" />
                  Sign in with {ssoConfig.label ?? "SSO"}
                </Button>
              )}
              <div className="text-center text-sm text-muted-foreground">
                No account?{" "}
                <a href="/sign-up" className="text-primary underline underline-offset-4">
                  Request access
                </a>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>
      <p className="text-muted-foreground text-center text-[11px] *:[a]:underline *:[a]:underline-offset-4 *:[a]:hover:text-primary">
        By continuing, you agree to our{" "}
        <a href="/legal/terms" target="_blank" rel="noreferrer">Terms</a>{" "}
        and{" "}
        <a href="/legal/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.
      </p>
    </div>
  );
}
