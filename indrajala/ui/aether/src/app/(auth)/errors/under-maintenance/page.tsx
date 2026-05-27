import { AetherErrorPage } from "@/components/aether/error-page";

export default function UnderMaintenancePage() {
  return (
    <AetherErrorPage
      code="503"
      title="INDRAJĀLA is recalibrating"
      description="Scheduled maintenance is in progress. The command center will return shortly."
      accent="var(--warning)"
    />
  );
}
