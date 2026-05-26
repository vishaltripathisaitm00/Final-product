use indrajala_core::{IndrajalaError, IndrajalaResult};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum KanbanColumn {
    SignalInbox,
    Triaged,
    Investigating,
    RcaFound,
    FixPlanning,
    SandboxTesting,
    ApprovalNeeded,
    Approved,
    ApplyingFix,
    RecoveryWatch,
    Resolved,
    Postmortem,
    Learning,
}

impl KanbanColumn {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::SignalInbox => "Signal Inbox",
            Self::Triaged => "Triaged",
            Self::Investigating => "Investigating",
            Self::RcaFound => "RCA Found",
            Self::FixPlanning => "Fix Planning",
            Self::SandboxTesting => "Sandbox Testing",
            Self::ApprovalNeeded => "Approval Needed",
            Self::Approved => "Approved",
            Self::ApplyingFix => "Applying Fix",
            Self::RecoveryWatch => "Recovery Watch",
            Self::Resolved => "Resolved",
            Self::Postmortem => "Postmortem",
            Self::Learning => "Learning",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KanbanCard {
    pub id: Uuid,
    pub title: String,
    pub description: String,
    pub column: KanbanColumn,
    pub severity: String,
    pub priority: String,
    pub autonomy_level: String,
    pub risk_score: u8,
    pub affected_cluster: String,
    pub affected_namespace: String,
    pub affected_service: String,
    pub suggested_fix: Option<String>,
    pub sandbox_status: String,
    pub approval_status: String,
    pub workflow_id: Option<String>,
    pub correlation_id: String,
}

#[derive(Debug, Clone)]
pub struct KanbanAdapter {
    pub base_url: String,
    pub api_token: String,
    pub workspace_slug: String,
    pub project_slug: String,
}

impl KanbanAdapter {
    pub fn new(
        base_url: impl Into<String>,
        api_token: impl Into<String>,
        workspace_slug: impl Into<String>,
        project_slug: impl Into<String>,
    ) -> Self {
        Self {
            base_url: base_url.into(),
            api_token: api_token.into(),
            workspace_slug: workspace_slug.into(),
            project_slug: project_slug.into(),
        }
    }

    /// Creates an autonomous operations story/incident card on the Plane Kanban board
    pub async fn create_card(&self, card: &KanbanCard) -> IndrajalaResult<Uuid> {
        let url = format!(
            "{}/api/v1/workspaces/{}/projects/{}/issues/",
            self.base_url, self.workspace_slug, self.project_slug
        );

        let payload = json!({
            "name": card.title,
            "description_html": format!("<p>{}</p>", card.description),
            "state": card.column.as_str(),
            "priority": card.priority.to_ascii_lowercase(),
            "custom_fields": {
                "severity": card.severity,
                "autonomy_level": card.autonomy_level,
                "risk_score": card.risk_score,
                "affected_cluster": card.affected_cluster,
                "affected_namespace": card.affected_namespace,
                "affected_service": card.affected_service,
                "suggested_fix": card.suggested_fix,
                "sandbox_status": card.sandbox_status,
                "approval_status": card.approval_status,
                "workflow_id": card.workflow_id,
                "correlation_id": card.correlation_id,
            }
        });

        // Simulate API call or perform actual HTTP POST
        if self.api_token == "simulated-token" {
            return Ok(card.id);
        }

        let client = reqwest::Client::new();
        let response = client
            .post(&url)
            .header("Authorization", format!("Bearer {}", self.api_token))
            .json(&payload)
            .send()
            .await
            .map_err(|err| IndrajalaError::Http(err.to_string()))?;

        if !response.status().is_success() {
            return Err(IndrajalaError::Http(format!(
                "Failed to create Plane card: Status {}",
                response.status()
            )));
        }

        #[derive(Deserialize)]
        struct CreateResult {
            id: Uuid,
        }
        let result: CreateResult = response
            .json()
            .await
            .map_err(|err| IndrajalaError::Serialization(err.to_string()))?;
        Ok(result.id)
    }

    /// Updates the column state of the Kanban card (e.g. Inbox -> Investigating)
    pub async fn update_card_status(&self, card_id: Uuid, column: KanbanColumn) -> IndrajalaResult<()> {
        let url = format!(
            "{}/api/v1/workspaces/{}/projects/{}/issues/{}/",
            self.base_url, self.workspace_slug, self.project_slug, card_id
        );

        let payload = json!({
            "state": column.as_str()
        });

        if self.api_token == "simulated-token" {
            return Ok(());
        }

        let client = reqwest::Client::new();
        let response = client
            .patch(&url)
            .header("Authorization", format!("Bearer {}", self.api_token))
            .json(&payload)
            .send()
            .await
            .map_err(|err| IndrajalaError::Http(err.to_string()))?;

        if !response.status().is_success() {
            return Err(IndrajalaError::Http(format!(
                "Failed to update Plane card status: Status {}",
                response.status()
            )));
        }
        Ok(())
    }

    /// Appends telemetry logs, metrics, or diagnostic evidence directly to the card
    pub async fn add_evidence(&self, card_id: Uuid, title: &str, content: &str) -> IndrajalaResult<()> {
        let url = format!(
            "{}/api/v1/workspaces/{}/projects/{}/issues/{}/comments/",
            self.base_url, self.workspace_slug, self.project_slug, card_id
        );

        let payload = json!({
            "comment_html": format!("<strong>Evidence: {}</strong><pre>{}</pre>", title, content)
        });

        if self.api_token == "simulated-token" {
            return Ok(());
        }

        let client = reqwest::Client::new();
        let response = client
            .post(&url)
            .header("Authorization", format!("Bearer {}", self.api_token))
            .json(&payload)
            .send()
            .await
            .map_err(|err| IndrajalaError::Http(err.to_string()))?;

        if !response.status().is_success() {
            return Err(IndrajalaError::Http(format!(
                "Failed to add comment evidence: Status {}",
                response.status()
            )));
        }
        Ok(())
    }

    /// Appends live agent timelines to the middle panel trace of the card
    pub async fn add_agent_event(&self, card_id: Uuid, agent_name: &str, message: &str) -> IndrajalaResult<()> {
        let url = format!(
            "{}/api/v1/workspaces/{}/projects/{}/issues/{}/comments/",
            self.base_url, self.workspace_slug, self.project_slug, card_id
        );

        let payload = json!({
            "comment_html": format!("🤖 <strong>Agent [{}]:</strong> {}", agent_name, message)
        });

        if self.api_token == "simulated-token" {
            return Ok(());
        }

        let client = reqwest::Client::new();
        let response = client
            .post(&url)
            .header("Authorization", format!("Bearer {}", self.api_token))
            .json(&payload)
            .send()
            .await
            .map_err(|err| IndrajalaError::Http(err.to_string()))?;

        if !response.status().is_success() {
            return Err(IndrajalaError::Http(format!(
                "Failed to add agent timeline event: Status {}",
                response.status()
            )));
        }
        Ok(())
    }

    /// Attaches sandbox verification and security reports to the card's right panel
    pub async fn attach_artifact(&self, card_id: Uuid, name: &str, file_url: &str) -> IndrajalaResult<()> {
        let url = format!(
            "{}/api/v1/workspaces/{}/projects/{}/issues/{}/attachments/",
            self.base_url, self.workspace_slug, self.project_slug, card_id
        );

        let payload = json!({
            "attributes": {
                "name": name,
                "url": file_url
            }
        });

        if self.api_token == "simulated-token" {
            return Ok(());
        }

        let client = reqwest::Client::new();
        let response = client
            .post(&url)
            .header("Authorization", format!("Bearer {}", self.api_token))
            .json(&payload)
            .send()
            .await
            .map_err(|err| IndrajalaError::Http(err.to_string()))?;

        if !response.status().is_success() {
            return Err(IndrajalaError::Http(format!(
                "Failed to attach artifact link: Status {}",
                response.status()
            )));
        }
        Ok(())
    }

    /// Links the card to another incident or related root-cause card
    pub async fn link_cards(&self, card_id: Uuid, target_card_id: Uuid, relation_type: &str) -> IndrajalaResult<()> {
        let url = format!(
            "{}/api/v1/workspaces/{}/projects/{}/issues/{}/relations/",
            self.base_url, self.workspace_slug, self.project_slug, card_id
        );

        let payload = json!({
            "relation_type": relation_type,
            "related_issue": target_card_id
        });

        if self.api_token == "simulated-token" {
            return Ok(());
        }

        let client = reqwest::Client::new();
        let response = client
            .post(&url)
            .header("Authorization", format!("Bearer {}", self.api_token))
            .json(&payload)
            .send()
            .await
            .map_err(|err| IndrajalaError::Http(err.to_string()))?;

        if !response.status().is_success() {
            return Err(IndrajalaError::Http(format!(
                "Failed to link related cards: Status {}",
                response.status()
            )));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_adapter() -> KanbanAdapter {
        KanbanAdapter::new(
            "https://plane.indrajala.local",
            "simulated-token",
            "indrajala-workspace",
            "ops-center",
        )
    }

    #[test]
    fn kanban_column_as_str_returns_matching_plane_state() {
        assert_eq!(KanbanColumn::SignalInbox.as_str(), "Signal Inbox");
        assert_eq!(KanbanColumn::Investigating.as_str(), "Investigating");
        assert_eq!(KanbanColumn::SandboxTesting.as_str(), "Sandbox Testing");
        assert_eq!(KanbanColumn::Resolved.as_str(), "Resolved");
    }

    #[tokio::test]
    async fn kanban_adapter_simulated_create_returns_card_id() {
        let adapter = mock_adapter();
        let card = KanbanCard {
            id: Uuid::new_v4(),
            title: "payment-api crashloop".to_string(),
            description: "payment-api pods are CrashLoopBackOff after CM rollout".to_string(),
            column: KanbanColumn::SignalInbox,
            severity: "Critical".to_string(),
            priority: "High".to_string(),
            autonomy_level: "Level 4".to_string(),
            risk_score: 80,
            affected_cluster: "prod-eks-1".to_string(),
            affected_namespace: "finance".to_string(),
            affected_service: "payment-api".to_string(),
            suggested_fix: Some("Roll back payment-configmap to revision 4".to_string()),
            sandbox_status: "Pending".to_string(),
            approval_status: "Required".to_string(),
            workflow_id: Some("incident-99".to_string()),
            correlation_id: "correl-xyz-123".to_string(),
        };

        let result = adapter.create_card(&card).await.unwrap();
        assert_eq!(result, card.id);
    }

    #[tokio::test]
    async fn kanban_adapter_simulated_updates_and_comments() {
        let adapter = mock_adapter();
        let card_id = Uuid::new_v4();

        assert!(adapter.update_card_status(card_id, KanbanColumn::Investigating).await.is_ok());
        assert!(adapter.add_evidence(card_id, "Logs excerpt", "NullPointerException at checkout").await.is_ok());
        assert!(adapter.add_agent_event(card_id, "SRE Agent", "Correlating AlertManager signal").await.is_ok());
        assert!(adapter.attach_artifact(card_id, "Sandbox Log", "https://s3/sandbox-99.log").await.is_ok());
        assert!(adapter.link_cards(card_id, Uuid::new_v4(), "relates_to").await.is_ok());
    }
}
