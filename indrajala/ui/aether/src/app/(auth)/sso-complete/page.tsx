"use client";

/**
 * SSO token handoff page.
 *
 * The BFF OIDC callback redirects here with ?token=<session_token>.
 * We store it in localStorage (same key as the password-login flow),
 * remove it from the URL so it doesn't appear in history/logs,
 * then navigate to the dashboard.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function SsoCompletePage() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const token = params.get("token");
    const err = params.get("error");

    if (err) {
      setError(decodeURIComponent(err));
      return;
    }

    if (!token) {
      setError("No session token received from SSO provider.");
      return;
    }

    // Store token — identical key used by password login
    try {
      window.localStorage.setItem("aether.token", token);
    } catch {
      setError("Could not store the session token. Check your browser privacy settings.");
      return;
    }

    // Remove token from URL before navigating so it doesn't sit in browser history
    window.history.replaceState({}, "", "/sso-complete");

    // Small delay so replaceState takes effect before navigation
    const t = setTimeout(() => router.replace("/dashboard"), 100);
    return () => clearTimeout(t);
  }, [params, router]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-sm text-center space-y-4">
          <p className="text-destructive font-semibold">SSO login failed</p>
          <p className="text-sm text-muted-foreground">{error}</p>
          <a href="/sign-in" className="text-primary text-sm underline underline-offset-4">
            Back to sign-in
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
        <p className="text-sm">Completing SSO sign-in…</p>
      </div>
    </div>
  );
}
