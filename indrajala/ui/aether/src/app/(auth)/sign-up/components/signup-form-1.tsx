"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Sparkles, ArrowRight } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export function SignupForm1({ className, ...props }: React.ComponentProps<"div">) {
  const [form, setForm] = React.useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    terms: false,
  });
  const [pending, setPending] = React.useState(false);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName || !form.email || form.password.length < 6) {
      toast.error("Please complete the form");
      return;
    }
    if (form.password !== form.confirmPassword) {
      toast.error("Passwords don't match");
      return;
    }
    if (!form.terms) {
      toast.error("You must agree to terms");
      return;
    }
    setPending(true);
    setTimeout(() => {
      toast.success("Access requested — check your email");
      setPending(false);
    }, 800);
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
            <CardTitle className="text-2xl tracking-tight">Request Access</CardTitle>
            <CardDescription>Join the INDRAJĀLA command center</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName">First name</Label>
                  <Input
                    id="firstName"
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName">Last name</Label>
                  <Input
                    id="lastName"
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Work email</Label>
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm">Confirm password</Label>
                <Input
                  id="confirm"
                  type="password"
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                />
              </div>
              <label className="flex items-start gap-2 cursor-pointer pt-1">
                <Checkbox
                  checked={form.terms}
                  onCheckedChange={(v) => setForm({ ...form, terms: !!v })}
                  className="mt-0.5"
                />
                <span className="text-xs text-muted-foreground leading-relaxed">
                  I agree to the <a href="#" className="text-primary underline underline-offset-4">Terms</a> and{" "}
                  <a href="#" className="text-primary underline underline-offset-4">Privacy Policy</a>.
                </span>
              </label>
              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? "Submitting…" : (
                  <>
                    Request access
                    <ArrowRight className="size-3.5 ml-1.5" />
                  </>
                )}
              </Button>
              <div className="text-center text-sm text-muted-foreground">
                Have an account?{" "}
                <a href="/sign-in" className="text-primary underline underline-offset-4">
                  Sign in
                </a>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
