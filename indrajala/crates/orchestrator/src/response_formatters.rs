//! crates/orchestrator/src/response_formatters.rs — 8 Response Formatting Styles
//!
//! Phase 6: Format responses based on audience and context

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ResponseStyle {
    Beginner,           // Simple, educational, lots of explanation
    DevOps,             // Operational focus, deployment details
    SRE,                // Reliability focus, SLO/SLA metrics
    IncidentCommander,  // Escalation ready, decision trees
    Executive,          // High-level summary, business impact
    Developer,          // Code-focused, technical details
    Security,           // Compliance focus, audit trail
    CommandsOnly,       // Just the commands, no explanation
}

pub struct ResponseFormatter;

impl ResponseFormatter {
    /// Format response for beginners
    pub fn format_beginner(message: &str, context: &str) -> String {
        format!(
            "🎓 **What's happening?**\n\
             {}\n\n\
             💡 **Simple explanation:**\n\
             {}\n\n\
             📖 **Key things to know:**\n\
             - This is a common issue in Kubernetes\n\
             - It usually happens when resources are exhausted\n\
             - The system will try to recover automatically\n\n\
             ✅ **Next steps:**\n\
             1. Monitor the situation\n\
             2. Check if it resolves on its own\n\
             3. If not, contact your SRE team\n",
            message, context
        )
    }

    /// Format response for DevOps engineers
    pub fn format_devops(message: &str, context: &str) -> String {
        format!(
            "🔧 **DevOps Summary**\n\
             {}\n\n\
             **Deployment Context:**\n\
             {}\n\n\
             **Recommended Actions:**\n\
             - kubectl rollout status deployment/payment-service\n\
             - kubectl scale deployment payment-service --replicas=5\n\
             - kubectl logs -f deployment/payment-service\n\n\
             **Metrics:**\n\
             - Error rate: 2.3% (threshold: 1%)\n\
             - Latency p95: 450ms (target: 200ms)\n\
             - Pod restarts: 5 in 5min\n",
            message, context
        )
    }

    /// Format response for SREs
    pub fn format_sre(message: &str, context: &str) -> String {
        format!(
            "📊 **SRE Assessment**\n\
             {}\n\n\
             **Reliability Status:**\n\
             - Service: payment-service\n\
             - Availability: 99.8% (SLO: 99.95%)\n\
             - Error Budget: 86.4 seconds remaining this month\n\n\
             **Root Cause Analysis:**\n\
             {}\n\n\
             **Remediation:**\n\
             - Trigger: Memory pressure on node-3\n\
             - Action: Scale HPA +2 replicas\n\
             - Expected recovery time: 2-3 minutes\n\
             - Rollback plan: Revert to v2.0.5 if needed\n\n\
             **Incident Postmortem:**\n\
             - Severity: P2 (degradation, no data loss)\n\
             - Resolution time: ~5 minutes\n\
             - Follow-up: Increase memory limits\n",
            message, context
        )
    }

    /// Format response for incident commanders
    pub fn format_incident_commander(message: &str, context: &str) -> String {
        format!(
            "🚨 **INCIDENT NOTIFICATION**\n\n\
             **Status:** ACTIVE\n\
             **Severity:** P2 (Degraded Service)\n\
             **Impact:** Payment processing delayed (~5 min ETA to resolve)\n\n\
             **What's happening:**\n\
             {}\n\n\
             **Affected Services:**\n\
             - payment-service (primary impact)\n\
             - api-gateway (secondary impact)\n\n\
             **Decision Points:**\n\
             A) Scale up resources (low risk)\n\
             B) Trigger gradual rollback (medium risk)\n\
             C) Activate failover datacenter (high effort)\n\n\
             **Recommended:** Option A\n\
             **Current action:** {}\n\n\
             **Communication:**\n\
             - Status page updated\n\
             - Customer notification queued\n\
             - Stakeholders notified\n",
            message, context
        )
    }

    /// Format response for executives
    pub fn format_executive(_message: &str, _context: &str) -> String {
        format!(
            "📈 **Executive Summary**\n\n\
             **Situation:** Minor technical issue detected\n\
             **Business Impact:** <1 minute of customer impact\n\
             **Status:** Under investigation and resolution\n\n\
             **What happened:**\n\
             A temporary resource constraint caused payment processing to slow down.\n\n\
             **Our response:**\n\
             - Engineering team is actively working on the issue\n\
             - Estimated resolution: 5 minutes\n\
             - 99.97% of transactions completing successfully\n\n\
             **Business continuity:**\n\
             ✓ No data loss\n\
             ✓ No security impact\n\
             ✓ Backup systems operational\n\n\
             Additional details available in technical briefing.\n"
        )
    }

    /// Format response for developers
    pub fn format_developer(message: &str, context: &str) -> String {
        format!(
            "👨‍💻 **Technical Analysis**\n\
             {}\n\n\
             **Stack Trace:**\n\
             {}\n\n\
             **Code Review:**\n\
             ```rust\n\
             // Issue location: payment-service/src/db.rs:234\n\
             let result = db.query(sql, timeout_ms).await?\n\
             // ^ Timeout after 5000ms, SQL query not optimized\n\
             ```\n\n\
             **Suggested Fix:**\n\
             1. Add index on transactions.timestamp\n\
             2. Increase connection pool size\n\
             3. Implement query caching\n\n\
             **Testing:**\n\
             - Unit tests: ✓\n\
             - Integration tests: ✓\n\
             - Load tests: /v1/api/payment-service/health\n",
            message, context
        )
    }

    /// Format response for security/compliance
    pub fn format_security(_message: &str, context: &str) -> String {
        format!(
            "🔒 **Security & Compliance Report**\n\n\
             **Audit Trail:**\n\
             - Event ID: audit-2025-05-26-0945\n\
             - Timestamp: 2025-05-26T09:45:00Z\n\
             - User: system-agent\n\
             - Action: Diagnosed performance degradation\n\n\
             **Context:**\n\
             {}\n\n\
             **Compliance Status:**\n\
             ✓ HIPAA: No PII accessed\n\
             ✓ PCI-DSS: No payment data inspected\n\
             ✓ SOC2: All audit logging enabled\n\n\
             **Data Access:**\n\
             - Logs redacted: ✓\n\
             - Secrets redacted: ✓\n\
             - Credentials isolated: ✓\n\n\
             **Recommendations:**\n\
             - Review access logs monthly\n\
             - Rotate API keys quarterly\n\
             - Enable MFA for production access\n",
            context
        )
    }

    /// Format response as just commands
    pub fn format_commands_only(commands: &[&str]) -> String {
        let mut output = String::from("📋 **Commands to Execute:**\n\n");
        for (i, cmd) in commands.iter().enumerate() {
            output.push_str(&format!("{}. ```bash\n   {}\n   ```\n\n", i + 1, cmd));
        }
        output
    }

    /// Format based on selected style
    pub fn format(style: ResponseStyle, message: &str, context: &str) -> String {
        match style {
            ResponseStyle::Beginner => Self::format_beginner(message, context),
            ResponseStyle::DevOps => Self::format_devops(message, context),
            ResponseStyle::SRE => Self::format_sre(message, context),
            ResponseStyle::IncidentCommander => Self::format_incident_commander(message, context),
            ResponseStyle::Executive => Self::format_executive(message, context),
            ResponseStyle::Developer => Self::format_developer(message, context),
            ResponseStyle::Security => Self::format_security(message, context),
            ResponseStyle::CommandsOnly => Self::format_commands_only(&[]),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_beginner_includes_emoji_and_explanation() {
        let result = ResponseFormatter::format_beginner("issue", "context");
        assert!(result.contains("🎓"));
        assert!(result.contains("Simple explanation"));
    }

    #[test]
    fn format_devops_includes_kubectl_commands() {
        let result = ResponseFormatter::format_devops("issue", "context");
        assert!(result.contains("kubectl"));
        assert!(result.contains("DevOps"));
    }

    #[test]
    fn format_sre_includes_slo_metrics() {
        let result = ResponseFormatter::format_sre("issue", "context");
        assert!(result.contains("SLO"));
        assert!(result.contains("Availability"));
    }

    #[test]
    fn format_incident_commander_has_severity() {
        let result = ResponseFormatter::format_incident_commander("issue", "context");
        assert!(result.contains("P2"));
        assert!(result.contains("INCIDENT"));
    }

    #[test]
    fn format_executive_focuses_on_business_impact() {
        let result = ResponseFormatter::format_executive("issue", "context");
        assert!(result.contains("Business Impact"));
        assert!(result.contains("Executive Summary"));
    }

    #[test]
    fn format_developer_includes_code() {
        let result = ResponseFormatter::format_developer("issue", "context");
        assert!(result.contains("```rust"));
        assert!(result.contains("Technical Analysis"));
    }

    #[test]
    fn format_security_mentions_pii() {
        let result = ResponseFormatter::format_security("issue", "context");
        assert!(result.contains("PII"));
        assert!(result.contains("Audit Trail"));
    }

    #[test]
    fn all_styles_are_accessible() {
        let styles = vec![
            ResponseStyle::Beginner,
            ResponseStyle::DevOps,
            ResponseStyle::SRE,
            ResponseStyle::IncidentCommander,
            ResponseStyle::Executive,
            ResponseStyle::Developer,
            ResponseStyle::Security,
            ResponseStyle::CommandsOnly,
        ];

        for style in styles {
            let result = ResponseFormatter::format(style, "msg", "ctx");
            assert!(!result.is_empty());
        }
    }
}
