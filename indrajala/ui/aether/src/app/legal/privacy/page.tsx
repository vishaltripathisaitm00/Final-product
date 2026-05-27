import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

const EFFECTIVE = "2026-01-01";

export default function PrivacyPage() {
  return (
    <article className="prose prose-sm dark:prose-invert max-w-none">
      <p
        className="text-[10px] uppercase tracking-[0.22em] font-mono"
        style={{ color: "var(--tertiary-label)" }}
      >
        Legal
      </p>
      <h1 className="type-headline optical mt-1" style={{ color: "var(--label)" }}>
        Privacy Policy
      </h1>
      <p style={{ color: "var(--secondary-label)" }}>
        Effective <strong>{EFFECTIVE}</strong>. INDRAJĀLA is operated by Indrajāla Labs (&ldquo;Indrajāla&rdquo;, &ldquo;we&rdquo;, &ldquo;our&rdquo;).
        This policy describes what we collect, how we use it, and the controls you have.
      </p>

      <Section title="1. Scope">
        This policy covers the INDRAJĀLA software product (the &ldquo;Service&rdquo;), including the operator console, backend
        services, and the platform connectors you choose to register. It does not cover websites or services owned by
        third parties that you may integrate with.
      </Section>

      <Section title="2. What we collect">
        <Bullets items={[
          "Account data: name, work email, role, and authentication factors you configure.",
          "Operator activity: pages visited, actions performed, and audit-grade decisions you make (approvals, rollbacks).",
          "Operational telemetry from connected platforms: cluster names, namespaces, service identifiers, and the signals you ingest. We do not transmit your application payloads off-cluster unless you explicitly enable a remote AI provider.",
          "Diagnostic logs sufficient to operate the Service (request timestamps, response codes, error stacks).",
          "Optional cookies for session continuity and theme preference.",
        ]} />
      </Section>

      <Section title="3. What we do not collect">
        <Bullets items={[
          "Customer-of-customer data: workload contents (database rows, business records, runtime memory) stay inside your perimeter unless you instruct an agent otherwise.",
          "Behavioural tracking for advertising purposes — INDRAJĀLA does not run ad networks or third-party trackers.",
          "Voice or screen recordings of operators.",
        ]} />
      </Section>

      <Section title="4. How we use the data">
        <Bullets items={[
          "Operate, secure, and improve the Service.",
          "Power agentic reasoning, auto-remediation, and learning patterns when you enable those features.",
          "Detect, prevent, and respond to abuse and security events.",
          "Meet legal, audit, and contractual obligations.",
        ]} />
      </Section>

      <Section title="5. Data residency">
        Operator activity and audit logs are stored in the region you select during workspace provisioning. Backups remain
        in the same region. The local-first deployment mode keeps data entirely inside your network — Indrajāla Labs has
        no operational visibility into that data unless you opt into managed support.
      </Section>

      <Section title="6. Sharing">
        <Bullets items={[
          "We do not sell your data. Period.",
          "Sub-processors: limited to infrastructure providers (cloud hosting, error monitoring, deliverable email) operating under data-protection agreements. Your administrators can request the current list at any time.",
          "Legal disclosure: only when compelled by valid legal process, narrowly scoped, and after notifying you where lawful.",
        ]} />
      </Section>

      <Section title="7. Retention">
        Audit events: retained for the duration of your subscription plus 90 days. Diagnostic logs: 30 days. Account data:
        deleted within 30 days after your workspace is closed, except where retention is required by law.
      </Section>

      <Section title="8. Your controls">
        <Bullets items={[
          "Export — Owners can export operator, card, and audit data on demand.",
          "Erasure — Owners can permanently delete a workspace and all associated data.",
          "Access — every operator can download a record of their own activity from Settings → Profile.",
          "Withdraw consent for optional AI provider integrations at any time via Settings → AI Vault.",
        ]} />
      </Section>

      <Section title="9. Security">
        We hold ourselves to a layered model: encrypted-at-rest storage, TLS-everywhere transit, role-scoped API keys with
        rotation, OPA-enforced policy gates on consequential actions, and human-in-the-loop approval for changes above a
        configurable autonomy threshold. Independent security assessments are performed at least annually.
      </Section>

      <Section title="10. Children">
        The Service is built for operators in enterprise environments and is not directed to anyone under the age of 16.
        We do not knowingly collect data from minors.
      </Section>

      <Section title="11. Changes">
        We&apos;ll post material updates to this page at least 30 days before they take effect. The effective date above
        always reflects the live version.
      </Section>

      <Section title="12. Contact">
        <p style={{ color: "var(--secondary-label)" }}>
          Privacy questions or requests:{" "}
          <a href="mailto:privacy@indrajala.dev" className="link-premium">privacy@indrajala.dev</a>.
          Security disclosures:{" "}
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
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
