import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
};

const EFFECTIVE = "2026-01-01";

export default function TermsPage() {
  return (
    <article className="prose prose-sm dark:prose-invert max-w-none">
      <p
        className="text-[10px] uppercase tracking-[0.22em] font-mono"
        style={{ color: "var(--tertiary-label)" }}
      >
        Legal
      </p>
      <h1 className="type-headline optical mt-1" style={{ color: "var(--label)" }}>
        Terms of Service
      </h1>
      <p style={{ color: "var(--secondary-label)" }}>
        Effective <strong>{EFFECTIVE}</strong>. By accessing INDRAJĀLA (the &ldquo;Service&rdquo;) you agree to these terms.
        If you&apos;re entering into them on behalf of an organisation, you confirm you have the authority to bind it.
      </p>

      <Section title="1. The Service">
        INDRAJĀLA is an operator console for autonomous infrastructure operations: signal ingestion, agentic
        investigation, sandbox-validated remediation, human-in-the-loop approval, and verifiable healing across the
        platforms you connect.
      </Section>

      <Section title="2. Account & access">
        <Bullets items={[
          "You&apos;re responsible for safeguarding the credentials issued to you and for everything that happens under your account.",
          "Owners may add, suspend, or remove members at any time from Settings → Access Control.",
          "We support two-factor authentication; for any role above Viewer, enabling it is strongly recommended.",
        ]} />
      </Section>

      <Section title="3. Acceptable use">
        <p>You agree not to:</p>
        <Bullets items={[
          "Attempt to bypass the Service&apos;s authorisation, sandboxing, or audit controls.",
          "Use the Service to scan, attack, or harm systems you don&apos;t have written authorisation to operate.",
          "Reverse-engineer, decompile, or extract source code beyond the components we open-source on our public repository.",
          "Use the Service to violate any law in your jurisdiction or to process content prohibited by your organisation&apos;s policies.",
        ]} />
      </Section>

      <Section title="4. Customer data & ownership">
        Your data is yours. You retain all rights to the cards, signals, runbooks, and operator activity that flow through
        the Service. You grant Indrajāla a limited, revocable licence to process that data solely to operate, secure, and
        improve the Service for you. Aggregated, fully-anonymised metrics may be used to improve quality across customers.
      </Section>

      <Section title="5. AI providers">
        When you connect a third-party AI provider (OpenAI, Anthropic, Google, Cerebras, SambaNova, Groq, Ollama, etc.) via
        the AI Vault in Settings, your prompts and the context the agent fetches are transmitted to that provider under
        the terms of your contract with them. Indrajāla acts only as the transport. You may revoke any provider at any
        time, after which we delete the stored key from your workspace.
      </Section>

      <Section title="6. Autonomous actions">
        The Service can execute changes against your connected platforms when you raise the autonomy tier or approve a
        specific action. <strong>You configure those thresholds.</strong> Indrajāla recommends a Human-in-the-Loop gate
        for any non-reversible operation. We provide rollback plans and snapshot points for every change executed under
        autonomous tiers, but you remain ultimately responsible for the state of your infrastructure.
      </Section>

      <Section title="7. Service availability">
        We target 99.9% monthly availability for the managed offering, measured outside of scheduled-maintenance windows.
        Self-hosted deployments inherit the availability characteristics of your own infrastructure.
      </Section>

      <Section title="8. Fees & billing">
        Paid plans are billed in advance on a monthly or annual cycle as agreed in your order form. Workspace usage
        beyond plan limits is billed in arrears at the published per-unit rate. All fees are exclusive of taxes.
      </Section>

      <Section title="9. Suspension & termination">
        We may suspend access if we reasonably believe the account is being used to harm the Service or third parties.
        Either party may terminate for material breach not cured within 30 days of notice. On termination, you remain
        liable for fees accrued through that date; we&apos;ll provide a 30-day export window for your data.
      </Section>

      <Section title="10. Warranties & disclaimers">
        Beyond the obligations expressly stated here, the Service is provided <strong>as is</strong>. To the maximum
        extent permitted by law, Indrajāla disclaims all implied warranties, including merchantability and fitness for a
        particular purpose.
      </Section>

      <Section title="11. Limitation of liability">
        Except for indemnification, breach of confidentiality, or wilful misconduct, each party&apos;s aggregate
        liability is capped at the fees you paid in the 12 months preceding the claim. Neither party is liable for
        consequential, indirect, or punitive damages.
      </Section>

      <Section title="12. Confidentiality">
        Each party will protect the other&apos;s confidential information with at least the same care it uses for its own
        — never less than reasonable care — and will use it only to perform under these terms.
      </Section>

      <Section title="13. Governing law">
        These terms are governed by the laws of the jurisdiction stated in your order form (or, if absent, the operator&apos;s
        principal place of business). The parties consent to the exclusive jurisdiction of the courts there.
      </Section>

      <Section title="14. Changes">
        We&apos;ll post material updates here at least 30 days before they take effect. Continued use of the Service after
        an effective date is deemed acceptance.
      </Section>

      <Section title="15. Contact">
        <p style={{ color: "var(--secondary-label)" }}>
          Legal:{" "}
          <a href="mailto:legal@indrajala.dev" className="link-premium">legal@indrajala.dev</a>{" "}
          · Privacy:{" "}
          <a href="mailto:privacy@indrajala.dev" className="link-premium">privacy@indrajala.dev</a>{" "}
          · Security:{" "}
          <a href="mailto:security@indrajala.dev" className="link-premium">security@indrajala.dev</a>.
        </p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="type-title-1 optical mb-2" style={{ color: "var(--label)" }}>
        {title}
      </h2>
      <div className="type-body" style={{ color: "var(--secondary-label)" }}>
        {children}
      </div>
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2 pl-5 list-disc marker:text-[color:var(--tertiary-label)]">
      {items.map((item, i) => (
        <li key={i} dangerouslySetInnerHTML={{ __html: item }} />
      ))}
    </ul>
  );
}
