import { AetherErrorPage } from "@/components/aether/error-page";

export default function NotFoundPage() {
  return (
    <AetherErrorPage
      code="404"
      title="This path is uncharted"
      description="The page you're looking for has drifted out of the Aether. Try one of the routes below."
      secondaryHref="/cards"
      secondaryLabel="Open Cards"
    />
  );
}
