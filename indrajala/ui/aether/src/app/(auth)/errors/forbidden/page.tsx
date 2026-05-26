import { AetherErrorPage } from "@/components/aether/error-page";

export default function ForbiddenPage() {
  return (
    <AetherErrorPage
      code="403"
      title="Access denied"
      description="Your role doesn't have permission to enter this domain. Contact your administrator if this is a mistake."
      accent="var(--destructive)"
    />
  );
}
