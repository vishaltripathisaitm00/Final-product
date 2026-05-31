"use client";

import { GovernanceDashboard } from "@/components/aether/governance-dashboard";
import { PageHeader } from "@/components/aether/page-header";
import { Shield } from "lucide-react";

export default function GovernancePage() {
  return (
    <div className="space-y-6 px-4 lg:px-6">
      <PageHeader
        title="Governance"
        description="Agent trust tiers, policy compliance, and autonomous action audit trail."
        icon={Shield}
      />
      <GovernanceDashboard />
    </div>
  );
}
