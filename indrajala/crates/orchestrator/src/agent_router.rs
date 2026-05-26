//! crates/orchestrator/src/agent_router.rs — Agent Selection & Routing
//!
//! Based on Section 8 of `indrajala_master_implementation_prompt.md`.
//! Routes intents to appropriate agents.
//!
//! Supported agents align with the shared `indrajala-core::AgentKind` enum:
//! - MasterOrchestrator: Main coordinator
//! - Sre: Site reliability engineer
//! - Kubernetes: Container orchestration
//! - OpenShift: OpenShift platform
//! - Rca: Root cause analysis
//! - Runbook: Playbook generation
//! - Network: Network troubleshooting
//! - Storage: Storage and persistence issues
//! - Database: Database problems
//! - Cicd: CI/CD related
//! - Security: Security checks
//! - IncidentCommander: Incident management

use indrajala_core::{AgentKind, Intent};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentSelection {
    pub agent: AgentKind,
    pub reason: String,
    pub priority: u32,
}

/// Agent router that selects best agent for intent
#[derive(Debug, Clone)]
pub struct AgentRouter;

impl AgentRouter {
    pub fn new() -> Self {
        Self
    }

    /// Select agent(s) for given intent
    pub fn route(&self, intent: &Intent, context: &AgentContext) -> Vec<AgentSelection> {
        match intent {
            Intent::Remediate => self.route_remediate(context),
            Intent::Debug => self.route_debug(context),
            Intent::Explain => self.route_explain(context),
            Intent::RootCauseAnalysis => self.route_rca(context),
            Intent::GenerateCommand => self.route_command(context),
            Intent::SummarizeIncident => self.route_summarize(context),
            Intent::CreateRunbook => self.route_runbook(context),
            Intent::CompareDeployments => self.route_compare(context),
            Intent::Rollback => self.route_rollback(context),
            Intent::InvestigateAlert => self.route_investigate(context),
            Intent::CreateTicket => self.route_ticket(context),
            Intent::Unknown => self.route_default(context),
        }
    }

    fn route_remediate(&self, context: &AgentContext) -> Vec<AgentSelection> {
        let mut agents = vec![];

        // Prod issues require incident commander
        if context.environment.to_lowercase().contains("prod") {
            agents.push(AgentSelection {
                agent: AgentKind::IncidentCommander,
                reason: "Production remediation requires incident coordination".to_string(),
                priority: 1,
            });
        }

        // Add specific agents based on domain
        if context.has_domain("kubernetes") || context.has_domain("k8s") {
            agents.push(AgentSelection {
                agent: AgentKind::Kubernetes,
                reason: "Kubernetes issue detected".to_string(),
                priority: 2,
            });
        } else if context.has_domain("openshift") {
            agents.push(AgentSelection {
                agent: AgentKind::OpenShift,
                reason: "OpenShift issue detected".to_string(),
                priority: 2,
            });
        } else if context.has_domain("network") {
            agents.push(AgentSelection {
                agent: AgentKind::Network,
                reason: "Network issue detected".to_string(),
                priority: 2,
            });
        } else if context.has_domain("storage") {
            agents.push(AgentSelection {
                agent: AgentKind::Storage,
                reason: "Storage issue detected".to_string(),
                priority: 2,
            });
        } else if context.has_domain("database") {
            agents.push(AgentSelection {
                agent: AgentKind::Database,
                reason: "Database issue detected".to_string(),
                priority: 2,
            });
        } else {
            agents.push(AgentSelection {
                agent: AgentKind::Sre,
                reason: "General remediation - SRE".to_string(),
                priority: 2,
            });
        }

        // Approval-backed remediation still benefits from explicit orchestration.
        if context.has_approval {
            agents.push(AgentSelection {
                agent: AgentKind::MasterOrchestrator,
                reason: "Approved remediation should stay under orchestrated control".to_string(),
                priority: 3,
            });
        }

        agents
    }

    fn route_debug(&self, context: &AgentContext) -> Vec<AgentSelection> {
        let mut agents = vec![];

        // Route based on domain
        if context.has_domain("kubernetes") || context.has_domain("k8s") {
            agents.push(AgentSelection {
                agent: AgentKind::Kubernetes,
                reason: "Kubernetes debugging".to_string(),
                priority: 1,
            });
        } else if context.has_domain("openshift") {
            agents.push(AgentSelection {
                agent: AgentKind::OpenShift,
                reason: "OpenShift debugging".to_string(),
                priority: 1,
            });
        } else if context.has_domain("network") {
            agents.push(AgentSelection {
                agent: AgentKind::Network,
                reason: "Network debugging".to_string(),
                priority: 1,
            });
        } else if context.has_domain("database") {
            agents.push(AgentSelection {
                agent: AgentKind::Database,
                reason: "Database debugging".to_string(),
                priority: 1,
            });
        } else {
            agents.push(AgentSelection {
                agent: AgentKind::Sre,
                reason: "General debugging".to_string(),
                priority: 1,
            });
        }

        agents
    }

    fn route_explain(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::Sre,
            reason: "Explain requires domain expertise".to_string(),
            priority: 1,
        }]
    }

    fn route_rca(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::Rca,
            reason: "Root cause analysis - RCA agent".to_string(),
            priority: 1,
        }]
    }

    fn route_command(&self, context: &AgentContext) -> Vec<AgentSelection> {
        let mut agents = vec![];

        if context.has_domain("kubernetes") || context.has_domain("k8s") {
            agents.push(AgentSelection {
                agent: AgentKind::Kubernetes,
                reason: "kubectl command generation".to_string(),
                priority: 1,
            });
        } else if context.has_domain("openshift") {
            agents.push(AgentSelection {
                agent: AgentKind::OpenShift,
                reason: "oc command generation".to_string(),
                priority: 1,
            });
        } else {
            agents.push(AgentSelection {
                agent: AgentKind::Sre,
                reason: "General command generation".to_string(),
                priority: 1,
            });
        }

        agents
    }

    fn route_summarize(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::IncidentCommander,
            reason: "Incident summarization".to_string(),
            priority: 1,
        }]
    }

    fn route_runbook(&self, context: &AgentContext) -> Vec<AgentSelection> {
        let mut agents = vec![AgentSelection {
            agent: AgentKind::Runbook,
            reason: "Runbook generation".to_string(),
            priority: 1,
        }];

        // Add domain-specific agent for context
        if context.has_domain("kubernetes") {
            agents.push(AgentSelection {
                agent: AgentKind::Kubernetes,
                reason: "Kubernetes context for runbook".to_string(),
                priority: 2,
            });
        }

        agents
    }

    fn route_compare(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::Cicd,
            reason: "Deployment comparison".to_string(),
            priority: 1,
        }]
    }

    fn route_rollback(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::IncidentCommander,
            reason: "Rollback orchestration requires incident commander".to_string(),
            priority: 1,
        }]
    }

    fn route_investigate(&self, context: &AgentContext) -> Vec<AgentSelection> {
        let mut agents = vec![];

        // Alert investigation defaults to SRE plus domain specialists.
        agents.push(AgentSelection {
            agent: AgentKind::Sre,
            reason: "Alert investigation - metrics, logs, traces".to_string(),
            priority: 1,
        });

        // Add domain-specific debugging agent
        if context.has_domain("kubernetes") {
            agents.push(AgentSelection {
                agent: AgentKind::Kubernetes,
                reason: "Kubernetes context for alert".to_string(),
                priority: 2,
            });
        }

        agents
    }

    fn route_ticket(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::IncidentCommander,
            reason: "Ticket creation via incident management".to_string(),
            priority: 1,
        }]
    }

    fn route_default(&self, _context: &AgentContext) -> Vec<AgentSelection> {
        vec![AgentSelection {
            agent: AgentKind::MasterOrchestrator,
            reason: "Unknown intent - default orchestrator".to_string(),
            priority: 1,
        }]
    }
}

impl Default for AgentRouter {
    fn default() -> Self {
        Self::new()
    }
}

/// Context for agent selection
#[derive(Debug, Clone)]
pub struct AgentContext {
    pub environment: String,           // "prod", "staging", "dev"
    pub domain_keywords: Vec<String>,  // ["kubernetes", "network", "database"]
    pub has_approval: bool,
    pub has_custom_tools: bool,
}

impl AgentContext {
    pub fn new(environment: String) -> Self {
        Self {
            environment,
            domain_keywords: vec![],
            has_approval: true,
            has_custom_tools: false,
        }
    }

    pub fn with_domain(mut self, domains: Vec<String>) -> Self {
        self.domain_keywords = domains;
        self
    }

    pub fn with_approval(mut self, has_approval: bool) -> Self {
        self.has_approval = has_approval;
        self
    }

    fn has_domain(&self, needle: &str) -> bool {
        self.domain_keywords
            .iter()
            .any(|keyword| keyword.eq_ignore_ascii_case(needle))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_remediate_to_incident_commander_in_prod() {
        let router = AgentRouter::new();
        let context = AgentContext::new("prod".to_string());
        let selections = router.route(&Intent::Remediate, &context);
        assert!(selections.iter().any(|s| s.agent == AgentKind::IncidentCommander));
    }

    #[test]
    fn routes_remediate_to_kubernetes_for_k8s_domain() {
        let router = AgentRouter::new();
        let context = AgentContext::new("staging".to_string())
            .with_domain(vec!["kubernetes".to_string()]);
        let selections = router.route(&Intent::Remediate, &context);
        assert!(selections.iter().any(|s| s.agent == AgentKind::Kubernetes));
    }

    #[test]
    fn routes_rca_to_rca_agent() {
        let router = AgentRouter::new();
        let context = AgentContext::new("prod".to_string());
        let selections = router.route(&Intent::RootCauseAnalysis, &context);
        assert_eq!(selections[0].agent, AgentKind::Rca);
    }

    #[test]
    fn routes_debug_to_domain_specific_agent() {
        let router = AgentRouter::new();
        let context = AgentContext::new("staging".to_string())
            .with_domain(vec!["network".to_string()]);
        let selections = router.route(&Intent::Debug, &context);
        assert_eq!(selections[0].agent, AgentKind::Network);
    }

    #[test]
    fn routes_investigate_alert_to_sre() {
        let router = AgentRouter::new();
        let context = AgentContext::new("prod".to_string());
        let selections = router.route(&Intent::InvestigateAlert, &context);
        assert_eq!(selections[0].agent, AgentKind::Sre);
    }

    #[test]
    fn routes_runbook_to_runbook_agent() {
        let router = AgentRouter::new();
        let context = AgentContext::new("prod".to_string());
        let selections = router.route(&Intent::CreateRunbook, &context);
        assert_eq!(selections[0].agent, AgentKind::Runbook);
    }

    #[test]
    fn routes_rollback_to_incident_commander() {
        let router = AgentRouter::new();
        let context = AgentContext::new("prod".to_string());
        let selections = router.route(&Intent::Rollback, &context);
        assert_eq!(selections[0].agent, AgentKind::IncidentCommander);
    }

    #[test]
    fn returns_multiple_agents_when_appropriate() {
        let router = AgentRouter::new();
        let context = AgentContext::new("prod".to_string())
            .with_domain(vec!["kubernetes".to_string()])
            .with_approval(true);
        let selections = router.route(&Intent::Remediate, &context);
        assert!(selections.len() >= 2);
    }
}
