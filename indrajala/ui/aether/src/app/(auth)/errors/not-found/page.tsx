import { AetherErrorPage } from "@/components/aether/error-page";

export default function NotFoundPage() {
  return (
    <AetherErrorPage
      code="404"
      title="This path is uncharted"
      description="The page you're looking for is not in INDRAJĀLA. Try one of the routes below."
      secondaryHref="/cards"
      secondaryLabel="Open Cards"
    />
  );
}
