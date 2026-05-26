"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Sparkles, Mail, ArrowLeft, ArrowRight } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/aether/input-otp";

type Step = "email" | "otp" | "reset" | "done";

export default function ForgotPasswordPage() {
  const [step, setStep] = React.useState<Step>("email");
  const [email, setEmail] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [pwd, setPwd] = React.useState("");

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10 relative">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-sm space-y-6"
      >
        <Link href="/sign-in" className="flex items-center gap-2 self-center justify-center text-sm text-muted-foreground hover:text-foreground transition-colors">
          <div className="size-9 rounded-xl bg-gradient-to-br from-primary to-info flex items-center justify-center shadow-lg shadow-primary/20">
            <Sparkles className="size-4 text-primary-foreground" />
          </div>
          <span className="font-semibold tracking-tight">INDRAJĀLA Aether</span>
        </Link>

        <Card className="z-3 border-border/40">
          {step === "email" && (
            <>
              <CardHeader className="text-center">
                <CardTitle className="text-xl">Reset access</CardTitle>
                <CardDescription>
                  We&apos;ll send a one-time code to verify it&apos;s you.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!email.includes("@")) {
                      toast.error("Valid email required");
                      return;
                    }
                    toast.success("Code sent");
                    setStep("otp");
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="operator@indrajala.dev"
                        className="pl-9"
                        required
                      />
                    </div>
                  </div>
                  <Button className="w-full" type="submit">
                    Send code <ArrowRight className="size-3.5 ml-1.5" />
                  </Button>
                </form>
              </CardContent>
            </>
          )}

          {step === "otp" && (
            <>
              <CardHeader className="text-center">
                <CardTitle className="text-xl">Verify code</CardTitle>
                <CardDescription>
                  Enter the 6-digit code sent to <span className="font-medium text-foreground">{email}</span>.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-5">
                  <div className="flex justify-center">
                    <InputOTP value={otp} onChange={setOtp} maxLength={6}>
                      <InputOTPGroup>
                        {Array.from({ length: 6 }).map((_, i) => (
                          <InputOTPSlot key={i} index={i} />
                        ))}
                      </InputOTPGroup>
                    </InputOTP>
                  </div>
                  <Button
                    className="w-full"
                    disabled={otp.length !== 6}
                    onClick={() => {
                      toast.success("Code verified");
                      setStep("reset");
                    }}
                  >
                    Verify <ArrowRight className="size-3.5 ml-1.5" />
                  </Button>
                  <button
                    type="button"
                    onClick={() => setStep("email")}
                    className="flex items-center gap-1.5 mx-auto text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ArrowLeft className="size-3" /> Use a different email
                  </button>
                </div>
              </CardContent>
            </>
          )}

          {step === "reset" && (
            <>
              <CardHeader className="text-center">
                <CardTitle className="text-xl">New password</CardTitle>
                <CardDescription>Choose something memorable.</CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (pwd.length < 8) {
                      toast.error("At least 8 characters");
                      return;
                    }
                    toast.success("Password updated");
                    setStep("done");
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="pwd">New password</Label>
                    <Input
                      id="pwd"
                      type="password"
                      value={pwd}
                      onChange={(e) => setPwd(e.target.value)}
                      autoComplete="new-password"
                    />
                  </div>
                  <Button className="w-full" type="submit">
                    Set password
                  </Button>
                </form>
              </CardContent>
            </>
          )}

          {step === "done" && (
            <CardContent className="py-10 text-center space-y-4">
              <div className="mx-auto size-12 rounded-full bg-success/15 flex items-center justify-center">
                <Sparkles className="size-5 text-success" />
              </div>
              <div>
                <p className="text-base font-semibold">Access restored</p>
                <p className="text-xs text-muted-foreground mt-1">You can sign in with your new password.</p>
              </div>
              <Button asChild className="w-full">
                <Link href="/sign-in">Return to sign in</Link>
              </Button>
            </CardContent>
          )}
        </Card>
      </motion.div>
    </div>
  );
}
