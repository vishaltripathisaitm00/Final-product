import { AetherErrorPage } from "@/components/aether/error-page";

export default function UnauthorizedPage() {
  return (
    <AetherErrorPage
      code="401"
      title="Authentication required"
      description="Your session has expired or you haven't signed in yet. Re-establish your link to continue."
      accent="var(--warning)"
      primaryHref="/sign-in"
      primaryLabel="Sign in"
    />
  );
}
