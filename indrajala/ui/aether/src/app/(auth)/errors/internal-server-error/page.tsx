import { AetherErrorPage } from "@/components/aether/error-page";

export default function InternalServerErrorPage() {
  return (
    <AetherErrorPage
      code="500"
      title="The swarm hit a snag"
      description="Something on the backend tipped over. Try again, or check the API status pill in the header."
      accent="var(--destructive)"
    />
  );
}
